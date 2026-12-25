import { describe, it, expect } from "vitest";
import {
  BlockedUrlError,
  isPrivateOrReservedIp,
  assertPublicHttpUrl,
} from "@/lib/http/egressGuard.server";

describe("isPrivateOrReservedIp", () => {
  it("flags private / loopback / link-local / metadata IPv4", () => {
    for (const ip of [
      "10.0.0.1",
      "127.0.0.1",
      "169.254.169.254", // cloud metadata
      "192.168.1.1",
      "172.16.0.1",
      "172.31.255.255",
      "100.64.0.1", // CGNAT
      "0.0.0.0",
      "224.0.0.1", // multicast
    ]) {
      expect(isPrivateOrReservedIp(ip)).toBe(true);
    }
  });

  it("allows public IPv4", () => {
    for (const ip of ["8.8.8.8", "1.1.1.1", "93.184.216.34"]) {
      expect(isPrivateOrReservedIp(ip)).toBe(false);
    }
  });

  it("flags loopback / link-local / ULA / IPv4-mapped IPv6", () => {
    for (const ip of ["::1", "::", "fe80::1", "fc00::1", "fd12:3456::1", "::ffff:10.0.0.1"]) {
      expect(isPrivateOrReservedIp(ip)).toBe(true);
    }
  });

  // `new URL("https://[::ffff:127.0.0.1]/")` oddaje host `::ffff:7f00:1`, więc
  // wzorzec szukający kropek nie widział adresu wewnętrznego w środku.
  it("flags IPv4 hidden in IPv6, whatever the spelling", () => {
    for (const ip of [
      "::ffff:7f00:1", // 127.0.0.1
      "::ffff:a9fe:a9fe", // 169.254.169.254
      "0:0:0:0:0:FFFF:0A00:0001", // 10.0.0.1
      "::7f00:1", // zgodne z IPv4 (::/96)
      "::ffff:0:7f00:1", // SIIT
      "64:ff9b::a9fe:a9fe", // NAT64
      "64:ff9b::169.254.169.254",
      "64:ff9b:1::a9fe:a9fe",
      "2002:a9fe:a9fe::1", // 6to4
      "2001:0:4136:e378:8000:63bf:3fff:fdd2", // Teredo
    ]) {
      expect(isPrivateOrReservedIp(ip), ip).toBe(true);
    }
  });

  it("flags whole reserved IPv6 ranges, not only their first address", () => {
    for (const ip of ["fe90::1", "febf::1", "fec0::1", "ff02::1", "fe80::1%eth0", "2001:db8::1"]) {
      expect(isPrivateOrReservedIp(ip), ip).toBe(true);
    }
  });

  it("allows public IPv6 and IPv4-mapped public addresses", () => {
    for (const ip of [
      "2606:4700:4700::1111",
      "2001:4860:4860::8888",
      "2a00:1450:4001:82a::200e",
      "::ffff:8.8.8.8",
      "::ffff:808:808",
    ]) {
      expect(isPrivateOrReservedIp(ip), ip).toBe(false);
    }
  });

  it("refuses anything that is not a recognisable IP", () => {
    expect(isPrivateOrReservedIp("not-an-ip")).toBe(true);
  });
});

describe("assertPublicHttpUrl (paths that never touch DNS)", () => {
  it("rejects non-https schemes", async () => {
    await expect(assertPublicHttpUrl("http://example.com/")).rejects.toThrow(/blocked_url:scheme/);
    await expect(assertPublicHttpUrl("ftp://example.com/")).rejects.toThrow(/blocked_url:scheme/);
  });

  it("rejects unparseable input", async () => {
    await expect(assertPublicHttpUrl("not a url")).rejects.toThrow(/blocked_url:unparseable/);
  });

  it("rejects literal private / metadata IP hosts", async () => {
    for (const u of [
      "https://169.254.169.254/latest/meta-data/",
      "https://127.0.0.1/",
      "https://10.0.0.1/",
      "https://[::1]/",
      "https://[::ffff:127.0.0.1]/",
      "https://[::ffff:169.254.169.254]/latest/meta-data/",
      "https://[64:ff9b::a9fe:a9fe]/latest/meta-data/",
    ]) {
      await expect(assertPublicHttpUrl(u)).rejects.toThrow(/blocked_url:ip/);
    }
  });

  it("rejects localhost and internal-only suffixes", async () => {
    for (const u of ["https://localhost/", "https://svc.internal/", "https://db.local/"]) {
      await expect(assertPublicHttpUrl(u)).rejects.toThrow(/blocked_url:host/);
    }
  });

  it("allows a literal public IP host without a DNS lookup", async () => {
    const url = await assertPublicHttpUrl("https://8.8.8.8/hook");
    expect(url.hostname).toBe("8.8.8.8");
  });
});

describe("BlockedUrlError", () => {
  // Wołający, który trwale odcina cel po odmowie (web push oznacza subskrypcję
  // jako martwą), musi odróżnić "wrogi adres" od "nie dało się sprawdzić" bez
  // parsowania komunikatu.
  it("niesie powód odmowy jako pole, obok komunikatu", async () => {
    const refusal = await assertPublicHttpUrl("https://localhost/").catch((err: unknown) => err);

    expect(refusal).toBeInstanceOf(BlockedUrlError);
    expect(refusal).toMatchObject({ reason: "host", message: "blocked_url:host" });
    expect(new BlockedUrlError("dns")).toMatchObject({ reason: "dns", name: "BlockedUrlError" });
  });
});
