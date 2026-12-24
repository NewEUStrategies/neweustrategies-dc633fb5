// Server-only SSRF egress guard.
//
// Any server-side `fetch()` of a URL that a *user* (even a tenant admin) can
// configure is an SSRF risk: the attacker can point it at the cloud metadata
// endpoint (169.254.169.254), localhost, or an internal service and use the
// response - or timing - to read/probe infrastructure across the customer ->
// infra trust boundary. This guard is the single choke point every such fetch
// must pass through.
//
// Contract: `assertPublicHttpUrl(raw)` resolves to a parsed URL only when the
// target is https AND every DNS answer for its host is a public, routable
// address. It throws (fail-closed) on anything else - private/reserved ranges,
// literal internal IPs, `localhost`, `.internal`/`.local` suffixes, non-https
// schemes, unparseable URLs, or a DNS lookup that fails/returns nothing.
//
// Note on DNS rebinding: this validates the host at check time; a hostile
// resolver could still return a public IP here and a private IP to the
// subsequent fetch. Callers therefore also (a) require https and (b) never echo
// the upstream response body, so even a rebind yields at most a blind request.
// `redirect: "manual"` on the fetch prevents a 30x from bouncing to an internal
// host after the check.
//
// `.server.ts` + Node builtins: import this only from server code, and prefer a
// dynamic `await import()` inside a server-fn body so `node:*` never enters the
// client bundle.
import dnsPromises from "node:dns/promises";
import net from "node:net";

const BLOCKED_HOSTS = new Set(["localhost", "ip6-localhost", "metadata.google.internal"]);

/**
 * Osiem 16-bitowych grup adresu, który przeszedł `net.isIPv6`. Porównywanie
 * napisów nie wystarcza: ten sam adres ma wiele zapisów, a parser URL zamienia
 * `[::ffff:127.0.0.1]` na `::ffff:7f00:1`, więc wzorzec szukający kropek
 * przepuszczał loopback i metadane chmury.
 */
function ipv6Groups(ip: string): number[] {
  const address = ip.split("%")[0]; // zone id (fe80::1%eth0)
  // Końcówka kropkowa (`::ffff:127.0.0.1`) to dwie ostatnie grupy.
  const plain = address.replace(/(\d+)\.(\d+)\.(\d+)\.(\d+)$/, (_all, a, b, c, d) =>
    [Number(a) * 256 + Number(b), Number(c) * 256 + Number(d)]
      .map((group) => group.toString(16))
      .join(":"),
  );
  const [head, tail] = plain.split("::").map((part) => (part ? part.split(":") : []));
  const zeros = tail ? Array<string>(8 - head.length - tail.length).fill("0") : [];
  return [...head, ...zeros, ...(tail ?? [])].map((group) => parseInt(group, 16));
}

function isPrivateOrReservedIpv6(groups: readonly number[]): boolean {
  const [g0, g1, g2, g3, g4, g5, g6, g7] = groups;
  const leadingZeros = (count: number) => groups.slice(0, count).every((group) => group === 0);

  // ::ffff:0:0/96 (IPv4-mapped): system łączy się z tym IPv4 wprost.
  if (leadingZeros(5) && g5 === 0xffff) {
    return isPrivateOrReservedIp([g6 >> 8, g6 & 255, g7 >> 8, g7 & 255].join("."));
  }
  // Pozostałe prefiksy niosące IPv4 prowadzą przez bramę tłumaczącą, której
  // stąd nie znamy, więc odmawiamy bez względu na adres w środku.
  if (leadingZeros(6)) return true; // ::/96 zgodne z IPv4, w tym :: i ::1
  if (leadingZeros(4) && g4 === 0xffff && g5 === 0) return true; // ::ffff:0:0:0/96 (SIIT)
  if (g0 === 0x64 && g1 === 0xff9b) return true; // 64:ff9b::/96 i 64:ff9b:1::/48 (NAT64)
  if (g0 === 0x2002) return true; // 2002::/16 (6to4)
  if (g0 === 0x2001 && g1 === 0) return true; // 2001::/32 (Teredo)

  if (g0 === 0x2001 && g1 === 0xdb8) return true; // dokumentacja
  if (g0 === 0x100 && g1 === 0 && g2 === 0 && g3 === 0) return true; // 100::/64 discard-only
  if ((g0 & 0xffc0) === 0xfe80 || (g0 & 0xffc0) === 0xfec0) return true; // link-local, site-local
  if ((g0 & 0xfe00) === 0xfc00) return true; // unique-local (fc00::/7)
  return g0 >= 0xff00; // multicast
}

/** True for any IPv4/IPv6 address that must never be reachable from a user-configured fetch. */
export function isPrivateOrReservedIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split(".").map(Number);
    const [a, b] = parts;
    if (a === 0) return true; // "this" network
    if (a === 10) return true; // private
    if (a === 127) return true; // loopback
    if (a === 169 && b === 254) return true; // link-local incl. cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // private
    if (a === 192 && b === 168) return true; // private
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT (RFC 6598)
    if (a === 192 && b === 0) return true; // 192.0.0.0/24 + 192.0.2.0/24 (reserved/TEST-NET-1)
    if (a === 198 && (b === 18 || b === 19)) return true; // benchmarking
    if (a >= 224) return true; // multicast + reserved (224.0.0.0/3)
    return false;
  }
  if (net.isIPv6(ip)) return isPrivateOrReservedIpv6(ipv6Groups(ip));
  return true; // not a recognisable IP literal -> refuse
}

export class BlockedUrlError extends Error {
  /**
   * Powód odmowy. `dns` i `dns_empty` znaczą "nie dało się sprawdzić", a nie
   * "adres jest wrogi" - wołający, który trwale odcina cel po odmowie (web
   * push), musi je odróżnić od reszty, żeby chwilowa awaria resolvera nie
   * zachowała się jak wykryty atak.
   */
  readonly reason: string;

  constructor(reason: string) {
    super(`blocked_url:${reason}`);
    this.name = "BlockedUrlError";
    this.reason = reason;
  }
}

export async function assertPublicHttpUrl(raw: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new BlockedUrlError("unparseable");
  }
  if (url.protocol !== "https:") throw new BlockedUrlError("scheme");

  const host = url.hostname
    .toLowerCase()
    .replace(/\.$/, "")
    .replace(/^\[|\]$/g, "");
  if (!host) throw new BlockedUrlError("no_host");
  if (BLOCKED_HOSTS.has(host)) throw new BlockedUrlError("host");
  if (host.endsWith(".internal") || host.endsWith(".local") || host.endsWith(".localhost")) {
    throw new BlockedUrlError("host");
  }

  // Literal IP in the host: check directly, no DNS.
  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) throw new BlockedUrlError("ip");
    return url;
  }

  // Hostname: resolve and require EVERY answer to be public.
  let answers: Array<{ address: string }>;
  try {
    answers = await dnsPromises.lookup(host, { all: true });
  } catch {
    throw new BlockedUrlError("dns"); // cannot verify -> fail closed
  }
  if (!answers.length) throw new BlockedUrlError("dns_empty");
  for (const a of answers) {
    if (isPrivateOrReservedIp(a.address)) throw new BlockedUrlError("ip");
  }
  return url;
}
