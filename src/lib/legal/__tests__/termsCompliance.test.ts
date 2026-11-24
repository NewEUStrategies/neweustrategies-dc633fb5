// Strażnik obowiązkowej treści regulaminu (u.ś.u.d.e. art. 5, 6 i 8 ust. 3;
// u.p.k. art. 7a; KC art. 385³ pkt 2 i 10). Regulamin rozjechał się już raz
// z resztą pakietu: identyfikował usługodawcę samą nazwą handlową, kierował
// zgłoszenia na nieistniejący w stałych adres i dwa razy, sprzecznie, opisywał
// wymóg wieku. Ten test zamyka każdą z tych klas, a nie tylko konkretne zdanie.
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { TERMS_CONTENT } from "@/lib/legal/content/terms";
import { LEGAL_DOC_INDEX } from "@/lib/legal/documentIndex";
import { LEGAL_CONTACT_EMAIL, LEGAL_ENTITY_FULL } from "@/lib/legal/entity";
import {
  LEGAL_ENTITY_ADDRESS,
  LEGAL_ENTITY_KRS,
  LEGAL_ENTITY_NIP,
  PRIVACY_HUB_PATH,
} from "@/lib/legal/registration";
import { VITE7_BROWSER_BASELINE } from "../../../../scripts/lib/browserBaseline";

const LANGS = ["pl", "en"] as const;
type Lang = (typeof LANGS)[number];

const section = (lang: Lang, id: string) => {
  const found = TERMS_CONTENT[lang].sections.find((s) => s.id === id);
  if (!found) throw new Error(`Brak sekcji ${id} (${lang})`);
  return found;
};
const sectionText = (lang: Lang, id: string) => {
  const s = section(lang, id);
  return [...(s.paragraphs ?? []), ...(s.bullets ?? [])].join("\n");
};
const docText = (lang: Lang) => {
  const copy = TERMS_CONTENT[lang];
  return [
    copy.footnote ?? "",
    ...copy.sections.flatMap((s) => [s.heading, ...(s.paragraphs ?? []), ...(s.bullets ?? [])]),
  ].join("\n");
};

describe("terms - statutory content", () => {
  it.each(LANGS)("identifies the provider in full (%s)", (lang) => {
    const text = sectionText(lang, "uslugodawca");
    for (const fragment of [
      LEGAL_ENTITY_FULL,
      LEGAL_ENTITY_ADDRESS,
      LEGAL_ENTITY_KRS,
      LEGAL_ENTITY_NIP,
      LEGAL_CONTACT_EMAIL,
    ]) {
      expect(text).toContain(fragment);
    }
  });

  it.each(LANGS)("carries every section the statute requires (%s)", (lang) => {
    for (const id of [
      "uslugi",
      "wymagania",
      "zakazy",
      "akceptacja",
      "zawieszenie",
      "reklamacje",
      "zmiany",
      "dokumenty",
    ]) {
      expect(() => section(lang, id), id).not.toThrow();
    }
  });

  it("states the ban on unlawful content explicitly", () => {
    expect(sectionText("pl", "zakazy")).toMatch(/dostarczanie treści o charakterze bezprawnym/);
    expect(sectionText("en", "zakazy")).toMatch(/Providing unlawful content is prohibited/);
  });

  it("answers complaints within the statutory 14 days and names the silence rule", () => {
    expect(sectionText("pl", "reklamacje")).toMatch(/14 dni[\s\S]*art\. 7a/);
    expect(sectionText("en", "reklamacje")).toMatch(/14 days[\s\S]*Article 7a/);
    for (const lang of LANGS)
      expect(sectionText(lang, "reklamacje")).toContain(LEGAL_ENTITY_ADDRESS);
  });

  it("lists the browsers the client bundle is actually built for", () => {
    for (const lang of LANGS) {
      const text = sectionText(lang, "wymagania");
      for (const entry of VITE7_BROWSER_BASELINE) {
        const match = /^([a-z]+)(\d+(?:\.\d+)?)$/.exec(entry);
        expect(match, entry).not.toBeNull();
        const [, browser, version] = match!;
        expect(text, `${lang}: ${entry}`).toMatch(
          new RegExp(`${browser}[^,;]*?\\b${version}\\b`, "i"),
        );
      }
    }
  });
});

describe("terms - internal consistency", () => {
  it.each(LANGS)("uses only the canonical contact address (%s)", (lang) => {
    const emails = docText(lang).match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g) ?? [];
    expect(emails.length).toBeGreaterThan(0);
    expect(new Set(emails)).toEqual(new Set([LEGAL_CONTACT_EMAIL]));
  });

  it.each(LANGS)("states one age rule - adults only, no guardian route (%s)", (lang) => {
    const text = docText(lang);
    expect(text).not.toMatch(lang === "pl" ? /opiekun/i : /guardian/i);
    expect(sectionText(lang, "akceptacja")).toMatch(lang === "pl" ? /pełnoletnia/ : /adults/i);
  });

  it.each(LANGS)("points account deletion at the privacy hub (%s)", (lang) => {
    expect(sectionText(lang, "zawieszenie")).toContain(PRIVACY_HUB_PATH);
    expect(sectionText(lang, "akceptacja")).toContain(PRIVACY_HUB_PATH);
  });

  it.each(LANGS)("every in-site path the terms mention resolves (%s)", (lang) => {
    const legalPaths = new Set(LEGAL_DOC_INDEX.map((entry) => entry.path));
    const mentioned = new Set(
      docText(lang).match(/(?<![\w./:])\/[a-z][a-z0-9-]*(?:\/[a-z0-9-]+)*/g),
    );
    expect(mentioned.size).toBeGreaterThan(0);
    for (const path of mentioned) {
      const routeFile = resolve(
        process.cwd(),
        "src/routes",
        `${path.slice(1).replaceAll("/", ".")}.tsx`,
      );
      expect(legalPaths.has(path) || existsSync(routeFile), path).toBe(true);
    }
  });

  it.each(LANGS)("incorporates every contractual companion document by reference (%s)", (lang) => {
    const text = sectionText(lang, "dokumenty");
    for (const key of ["subscriptions", "refunds", "events", "clubs", "moderation"] as const) {
      const entry = LEGAL_DOC_INDEX.find((e) => e.key === key)!;
      expect(text, key).toContain(`(${entry.path})`);
    }
  });
});

describe("terms - consumer protection", () => {
  it("never caps liability towards consumers", () => {
    const pl = section("pl", "odpowiedzialnosc").bullets ?? [];
    const en = section("en", "odpowiedzialnosc").bullets ?? [];
    expect(pl.join("\n")).toMatch(/385⁵[\s\S]*nie wyłącza ani nie ogranicza/);
    expect(en.join("\n")).toMatch(/385\(5\)[\s\S]*excludes or limits that liability/);
    // Limit kwotowy i wyłączenie utraconych korzyści żyją wyłącznie w punkcie
    // o przedsiębiorcach i zawsze z wyjątkiem szkody umyślnej (art. 473 § 2 KC).
    const plCap = pl.filter((b) => /12 miesięcy/.test(b));
    const enCap = en.filter((b) => /12 months/.test(b));
    expect(plCap).toHaveLength(1);
    expect(enCap).toHaveLength(1);
    expect(plCap[0]).toMatch(/przedsiębiorcy[\s\S]*art\. 473 § 2/);
    expect(enCap[0]).toMatch(/businesses[\s\S]*Article 473\(2\)/);
  });

  it("allows changes only for listed reasons, with notice and an exit", () => {
    const pl = sectionText("pl", "zmiany");
    const en = sectionText("en", "zmiany");
    expect(pl).toMatch(/wyłącznie z ważnych przyczyn/);
    expect(pl).toMatch(/co najmniej 14 dni/);
    expect(pl).toMatch(/wypowiedzieć umowę/);
    expect(en).toMatch(/only for valid reasons/);
    expect(en).toMatch(/at least 14 days/);
    expect(en).toMatch(/terminate the agreement/);
  });
});
