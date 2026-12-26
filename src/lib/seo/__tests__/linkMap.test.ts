import { describe, expect, it } from "vitest";
import {
  buildLinkMap,
  internalPath,
  resolveLink,
  type ContentLink,
  type LinkSite,
} from "@/lib/seo/linkMap";
import { buildRedirectIndex, type RedirectRule } from "@/lib/seo/redirects";

const HOSTS = ["example.com"];

describe("internalPath", () => {
  it.each([
    ["/analizy/nato", "/analizy/nato"],
    ["/analizy/nato/?utm=x#wstep", "/analizy/nato"],
    ["https://www.example.com/en/analizy/nato", "/analizy/nato"],
    ["//example.com/o-nas", "/o-nas"],
    ["/en", "/"],
    ["https://example.com", "/"],
    ["/analizy/bezpiecze%C5%84stwo", "/analizy/bezpieczeństwo"],
  ])("%s → %s", (href, path) => {
    expect(internalPath(href, HOSTS)).toBe(path);
  });

  it.each(["#wstep", "", "mailto:a@b.pl", "tel:+48", "https://bbc.com/news", "https://"])(
    "%j nie jest linkiem do strony serwisu",
    (href) => {
      expect(internalPath(href, HOSTS)).toBeNull();
    },
  );

  it("adres bez ukośnika liczy się od strony, na której stoi", () => {
    expect(internalPath("kontakt", HOSTS, "/o-nas/zespol")).toBe("/o-nas/kontakt");
  });
});

const rule = (source_path: string, target_path: string, status_code = 301): RedirectRule => ({
  id: source_path,
  source_path,
  target_path,
  status_code,
});
const site: LinkSite = {
  byPath: new Map([
    ["/", "page/home"],
    ["/analizy", "page/blog"],
    ["/analizy/nato", "post/nato"],
  ]),
  movedBySlug: new Map([
    ["nato", "/analizy/nato"],
    ["main", "/"],
  ]),
  redirects: buildRedirectIndex([
    rule("/stary", "/analizy/nato"),
    rule("/donikad", "/usunieta"),
    rule("/skasowana", "/", 410),
    rule("/partner", "https://partner.org/x"),
  ]),
  hosts: HOSTS,
};

describe("resolveLink", () => {
  it.each([
    ["/analizy/nato", "ok", "post/nato", null],
    ["/events", "ok", null, null],
    // Trasa z parametrem: nie wiemy, czy takie wydarzenie istnieje.
    ["/events/szczyt", "unchecked", null, null],
    ["/media/raport.pdf", "unchecked", null, null],
    ["/stary", "redirect", "post/nato", "/analizy/nato"],
    ["/partner", "redirect", null, "https://partner.org/x"],
    // Adresy, które serwis przenosi sam, bez reguły.
    ["/nato", "redirect", "post/nato", "/analizy/nato"],
    ["/dawna-sekcja/nato", "redirect", "post/nato", "/analizy/nato"],
    ["/post/nato", "redirect", "post/nato", "/analizy/nato"],
    ["/main", "redirect", "page/home", "/"],
    ["/nie-ma-takiej", "broken", null, null],
    ["/donikad", "broken", null, null],
    ["/skasowana", "broken", null, null],
  ])("%s: %s", (path, status, key, moved) => {
    expect(resolveLink(path, site)).toEqual({ status, key, moved });
  });
});

describe("buildLinkMap", () => {
  const link = (source: string, path: string, lang: "pl" | "en" = "pl"): ContentLink => ({
    source,
    path,
    lang,
    anchor: "tekst",
  });

  it("liczy treści, które linkują, a nie linki - i pomija link do samej siebie", () => {
    const { inbound } = buildLinkMap(
      [
        link("page/blog", "/analizy/nato"),
        link("page/blog", "/analizy/nato", "en"),
        link("page/home", "/stary"),
        link("post/nato", "/analizy/nato"),
      ],
      site,
    );
    expect(inbound.get("post/nato")).toEqual(new Set(["page/blog", "page/home"]));
  });

  it("zgłasza zepsute przed przekierowanymi, a pewnych i nieznanych nie", () => {
    const { issues } = buildLinkMap(
      [
        link("page/home", "/stary"),
        link("page/home", "/events/szczyt"),
        link("page/home", "/analizy"),
        link("page/home", "/nie-ma-takiej"),
      ],
      site,
    );
    expect(issues.map(({ path, status, moved }) => ({ path, status, moved }))).toEqual([
      { path: "/nie-ma-takiej", status: "broken", moved: null },
      { path: "/stary", status: "redirect", moved: "/analizy/nato" },
    ]);
  });
});
