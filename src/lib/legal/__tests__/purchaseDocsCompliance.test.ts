// Strażnik dokumentów zakupowych (polityka zwrotów, subskrypcje i zakupy):
// pełna identyfikacja sprzedawcy (art. 12 ust. 1 u.p.k.), termin i skutek
// milczenia przy reklamacji (art. 7a u.p.k.), termin zwrotu po odstąpieniu
// (art. 32 u.p.k.) i jeden kanoniczny adres kontaktowy w całym tekście.
import { describe, expect, it } from "vitest";
import { REFUNDS_CONTENT } from "@/lib/legal/content/refunds";
import { SUBSCRIPTIONS_CONTENT } from "@/lib/legal/content/subscriptions";
import { LEGAL_CONTACT_EMAIL, LEGAL_ENTITY_FULL } from "@/lib/legal/entity";
import { LEGAL_ENTITY_ADDRESS, LEGAL_ENTITY_KRS, LEGAL_ENTITY_NIP } from "@/lib/legal/registration";
import type { LegalDocContent } from "@/lib/legal/types";

const DOCS = [
  ["refunds", REFUNDS_CONTENT],
  ["subscriptions", SUBSCRIPTIONS_CONTENT],
] as const;
const LANGS = ["pl", "en"] as const;

const docText = (doc: LegalDocContent, lang: (typeof LANGS)[number]) =>
  [
    doc[lang].footnote ?? "",
    ...doc[lang].sections.flatMap((s) => [
      s.heading,
      ...(s.paragraphs ?? []),
      ...(s.bullets ?? []),
    ]),
  ].join("\n");

describe.each(DOCS)("%s - consumer law content", (_key, doc) => {
  it.each(LANGS)("identifies the seller in full (%s)", (lang) => {
    const text = docText(doc, lang);
    for (const fragment of [
      LEGAL_ENTITY_FULL,
      LEGAL_ENTITY_ADDRESS,
      LEGAL_ENTITY_KRS,
      LEGAL_ENTITY_NIP,
    ]) {
      expect(text).toContain(fragment);
    }
  });

  it.each(LANGS)("names the 14-day complaint rule of Article 7a (%s)", (lang) => {
    expect(docText(doc, lang)).toMatch(lang === "pl" ? /art\. 7a/ : /Article 7a/);
  });

  it.each(LANGS)("uses only the canonical contact address (%s)", (lang) => {
    const emails = docText(doc, lang).match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g) ?? [];
    expect(emails.length).toBeGreaterThan(0);
    expect(new Set(emails)).toEqual(new Set([LEGAL_CONTACT_EMAIL]));
  });
});

describe("refund timing after withdrawal", () => {
  it.each(LANGS)("both documents state the Article 32 refund deadline (%s)", (lang) => {
    for (const [key, doc] of DOCS) {
      expect(docText(doc, lang), key).toMatch(lang === "pl" ? /art\. 32/ : /Article 32/);
    }
  });
});
