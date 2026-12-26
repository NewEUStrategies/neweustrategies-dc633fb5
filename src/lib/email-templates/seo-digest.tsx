// Cotygodniowe podsumowanie SEO dla osób z redakcji, które się na nie zapisały.
// Ramka i style z `nes-layout`, model z `lib/seo/weeklyDigest.ts`.
import * as React from "react";
import { Button, Hr, Link, Section, Text } from "@react-email/components";
import { emailGreeting } from "@/lib/i18n/polishVocative";
import { DIGEST_MIN_DROP } from "@/lib/seo/contentAnalysis/norms";
import { GOOD_SCORE } from "@/lib/seo/contentScores";
import type { DigestNote, DigestRow, DigestSection, DigestSectionId } from "@/lib/seo/weeklyDigest";
import {
  buttonStyle,
  greeting,
  infoBox,
  NesEmailLayout,
  smallPrint,
  text,
  type EmailLang,
} from "./nes-layout";

interface Copy {
  subject: (n: number) => string;
  preview: string;
  eyebrow: string;
  heading: string;
  intro: string;
  sections: Record<DigestSectionId, { title: string; why: string }>;
  note: (note: DigestNote) => string;
  all: (n: number) => string;
  cta: string;
  waiting: (n: number) => string;
  footer: string;
}

const LANG_NAME: Record<EmailLang, Record<EmailLang, string>> = {
  pl: { pl: "wersja polska", en: "wersja angielska" },
  en: { pl: "Polish version", en: "English version" },
};

const COPY: Record<EmailLang, Copy> = {
  pl: {
    subject: (n) => `SEO: rzeczy do poprawy w tym tygodniu - ${n}`,
    preview: "Zepsute linki, spadki oceny i treści, do których nic nie prowadzi.",
    eyebrow: "Redakcja",
    heading: "SEO: co poprawić w tym tygodniu",
    intro:
      "Poniżej są tylko sprawy, które czekają na decyzję. Kolejność: najpierw to, co przeszkadza czytelnikom.",
    sections: {
      broken: {
        title: "Linki, które prowadzą donikąd",
        why: "Popraw adres w tekście albo dodaj przekierowanie.",
      },
      dropped: {
        title: "Ocena spadła",
        why: `O co najmniej ${DIGEST_MIN_DROP} punktów po ostatnich zmianach w treści.`,
      },
      fresh: {
        title: "Opublikowane w ostatnim tygodniu, do dopracowania",
        why: `Ocena poniżej ${GOOD_SCORE}. Panel w edytorze pokaże, co poprawić najpierw.`,
      },
      pillars: {
        title: "Treści filarowe",
        why: "Najważniejsze teksty, które mają mało linków albo dawno nie były sprawdzane.",
      },
      orphans: {
        title: "Treści bez linków",
        why: "Nie prowadzi do nich żaden tekst ani menu, więc Google i czytelnicy trafiają tam rzadko.",
      },
    },
    note: (note) => {
      switch (note.id) {
        case "places":
          return note.n === 1 ? "w jednym miejscu" : `miejsca: ${note.n}`;
        case "score":
          return `z ${note.from} na ${note.to}, ${LANG_NAME.pl[note.lang]}`;
        case "fresh":
          return `ocena ${note.score}, ${LANG_NAME.pl[note.lang]}`;
        case "few":
          return `linki z innych treści: ${note.n}`;
        case "old":
          return "bez zmian od ponad pół roku";
      }
    },
    all: (n) => `Zobacz wszystkie (${n})`,
    cta: "Otwórz panel",
    waiting: (n) =>
      `Panel nie przeczytał jeszcze wszystkich treści (czeka: ${n}), więc lista może być niepełna.`,
    footer:
      "Dostajesz tę wiadomość, bo włączono ją na Twoim koncie. Wyłączysz ją w panelu: SEO, zakładka „Ocena i ruch”. Gdy nie ma nic do poprawy, wiadomość nie przychodzi.",
  },
  en: {
    subject: (n) => `SEO: things to fix this week - ${n}`,
    preview: "Broken links, score drops and content nothing links to.",
    eyebrow: "Editorial team",
    heading: "SEO: what to fix this week",
    intro: "Only items waiting for a decision are listed. What gets in readers' way comes first.",
    sections: {
      broken: {
        title: "Links that lead nowhere",
        why: "Correct the address in the text or add a redirect.",
      },
      dropped: {
        title: "Score went down",
        why: `By at least ${DIGEST_MIN_DROP} points after recent edits.`,
      },
      fresh: {
        title: "Published in the last week, needs work",
        why: `Score below ${GOOD_SCORE}. The editor panel shows what to fix first.`,
      },
      pillars: {
        title: "Pillar content",
        why: "Your most important texts that have few links or have not been checked for a long time.",
      },
      orphans: {
        title: "Content without links",
        why: "No text or menu leads there, so Google and readers rarely find it.",
      },
    },
    note: (note) => {
      switch (note.id) {
        case "places":
          return note.n === 1 ? "in one place" : `places: ${note.n}`;
        case "score":
          return `from ${note.from} to ${note.to}, ${LANG_NAME.en[note.lang]}`;
        case "fresh":
          return `score ${note.score}, ${LANG_NAME.en[note.lang]}`;
        case "few":
          return `links from other content: ${note.n}`;
        case "old":
          return "unchanged for over six months";
      }
    },
    all: (n) => `See all (${n})`,
    cta: "Open the panel",
    waiting: (n) =>
      `The panel has not read all content yet (${n} waiting), so the list may be incomplete.`,
    footer:
      "You receive this message because it was turned on for your account. Turn it off in the panel: SEO, tab “Score and traffic”. When there is nothing to fix, no message is sent.",
  },
};

/** Ekran panelu, na którym jest cała lista danej sekcji. */
const SCREEN: Record<DigestSectionId, string> = {
  broken: "/admin/seo/links",
  dropped: "/admin/seo/results",
  fresh: "/admin/seo/results",
  pillars: "/admin/seo/links",
  orphans: "/admin/seo/links",
};

// Jedna linia między sekcjami: `infoBox` ma dwie, a sekcje stoją jedna pod drugą.
const section: React.CSSProperties = { ...infoBox, borderBottom: "none", margin: 0 };
const title: React.CSSProperties = {
  fontSize: "15px",
  fontWeight: 700,
  color: "#141313",
  margin: "0 0 2px",
};
const why: React.CSSProperties = { ...text, fontSize: "12px", margin: "0 0 10px" };
const row: React.CSSProperties = {
  fontSize: "13px",
  lineHeight: "1.5",
  color: "#141313",
  margin: "0 0 8px",
};
const rowLink: React.CSSProperties = {
  color: "#141313",
  fontWeight: 700,
  textDecoration: "underline",
};
const more: React.CSSProperties = { ...row, margin: "4px 0 0" };

function describe({ target }: DigestRow, lang: EmailLang): { label: string; href: string } {
  if ("path" in target) {
    return {
      label: target.path,
      href: `/admin/redirects?${new URLSearchParams({ from: target.path })}`,
    };
  }
  const { kind, slug, title: titles } = target.item;
  return {
    label: titles[lang] || titles.pl || slug,
    href: `/admin/${kind === "post" ? "posts" : "pages"}/${encodeURIComponent(slug)}`,
  };
}

export interface SeoDigestEmailProps {
  lang: EmailLang;
  siteUrl: string;
  firstName?: string | null;
  sections: readonly DigestSection[];
  waiting: number;
}

export const seoDigestSubject = (sections: readonly DigestSection[], lang: EmailLang): string =>
  COPY[lang].subject(sections.reduce((sum, { total }) => sum + total, 0));

export function SeoDigestEmail({
  lang,
  siteUrl,
  firstName,
  sections,
  waiting,
}: SeoDigestEmailProps) {
  const copy = COPY[lang];
  return (
    <NesEmailLayout
      lang={lang}
      preview={copy.preview}
      siteUrl={siteUrl}
      eyebrow={copy.eyebrow}
      heading={copy.heading}
      icon="hero-check"
    >
      <Text style={greeting}>{emailGreeting(lang, firstName)}</Text>
      <Text style={text}>{copy.intro}</Text>
      {sections.map(({ id, total, rows }) => (
        <Section key={id} style={section}>
          <Text style={title}>
            {copy.sections[id].title}: {total}
          </Text>
          <Text style={why}>{copy.sections[id].why}</Text>
          {rows.map((entry) => {
            const { label, href } = describe(entry, lang);
            const notes = entry.notes.map(copy.note).join(", ");
            return (
              <Text key={`${href}|${notes}`} style={row}>
                <Link href={`${siteUrl}${href}`} style={rowLink}>
                  {label}
                </Link>
                {notes && ` - ${notes}`}
              </Text>
            );
          })}
          {total > rows.length && (
            <Text style={more}>
              <Link href={`${siteUrl}${SCREEN[id]}`} style={rowLink}>
                {copy.all(total)}
              </Link>
            </Text>
          )}
        </Section>
      ))}
      {waiting > 0 && <Text style={text}>{copy.waiting(waiting)}</Text>}
      <Section style={{ margin: "0 0 22px" }}>
        <Button style={buttonStyle} href={`${siteUrl}/admin/seo/results`}>
          {copy.cta}
        </Button>
      </Section>
      <Hr style={{ borderColor: "#eceae7", margin: "18px 0 0" }} />
      <Text style={smallPrint}>{copy.footer}</Text>
    </NesEmailLayout>
  );
}
