// Tytuł i opis, które strona kategorii, programu i autora wyprowadza ze swojej
// treści, gdy redakcja nie wpisała własnych. Jedno źródło dla `head()` tras
// i dla podglądu w panelu, więc panel pokazuje dokładnie to, co dostanie Google.
// (Przegląd wydarzenia ma swój odpowiednik w `buildEventTabHead`.)
import { pickLocalized } from "@/lib/i18n/pickLocalized";
import { SITE_NAME, type Lang } from "@/lib/seo/meta";

type Twin<Base extends string> = { [Key in `${Base}_${Lang}`]?: string | null };

interface PageText {
  name: string;
  title: string;
  description: string;
}

/** Opis meta z tekstu, który bywa HTML-em. */
const plainExcerpt = (text: string): string =>
  text
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 160)
    .trim();

/** `total` = liczba wpisów archiwum (w panelu, bez tej liczby, wielokropek). */
export function categoryPageText(
  category: (Twin<"name"> & Twin<"description">) | null | undefined,
  lang: Lang,
  total: number | "…",
): PageText {
  const en = lang === "en";
  const name = pickLocalized(category, "name", lang, en ? "Category" : "Kategoria");
  return {
    name,
    title: `${name} - ${en ? "category" : "kategoria"}`,
    description:
      plainExcerpt(pickLocalized(category, "description", lang)) ||
      (en ? `Posts in the ${name} category (${total}).` : `Wpisy w kategorii ${name} (${total}).`),
  };
}

export function programPageText(
  program: Twin<"name"> & Twin<"tagline"> & Twin<"scope">,
  lang: Lang,
): PageText {
  const name = pickLocalized(program, "name", lang);
  return {
    name,
    title: `${name} - ${SITE_NAME}`,
    description:
      pickLocalized(program, "tagline", lang) || pickLocalized(program, "scope", lang) || name,
  };
}

export interface AuthorTextSource extends Twin<"full_bio">, Twin<"bio"> {
  display_name?: string | null;
  job_title?: string | null;
  company?: string | null;
}

export function authorPageText(
  author: AuthorTextSource | null | undefined,
  areas: readonly { name_pl: string; name_en: string }[],
  lang: Lang,
): PageText {
  const en = lang === "en";
  // `.trim() ||`, nie `??`: pusty albo biały `display_name` dawał pusty
  // `name` w Person i w ostatnim okruszku (Search Console: brakujące `name`).
  const name = author?.display_name?.trim() || (en ? "Expert" : "Ekspert");
  // Pełny biogram przed krótkim, a oba przed drugim językiem.
  const bio = en
    ? author?.full_bio_en || author?.bio_en || author?.full_bio_pl || author?.bio_pl
    : author?.full_bio_pl || author?.bio_pl || author?.full_bio_en || author?.bio_en;
  const fields = areas
    .slice(0, 4)
    .map((area) => (en ? area.name_en : area.name_pl))
    .join(", ");
  // Bez biogramu opisuje obszar ekspertyzy, a gdy i jego brak - sama nazwa.
  const fallback = fields
    ? en
      ? `${name} — expert in ${fields}. Publications, commentary and appearances.`
      : `Ekspert ${name} — ${fields}. Publikacje, komentarze i wystąpienia.`
    : en
      ? `${name} — expert profile at New European Strategies.`
      : `Profil eksperta ${name} w New European Strategies.`;
  return {
    name,
    title: author?.job_title
      ? `${name} - ${author.job_title}${author.company ? ` · ${author.company}` : ""}`
      : name,
    description: plainExcerpt(bio ?? "") || fallback,
  };
}
