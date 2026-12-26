// Tytuły treści wskazanych parą typ + id - do ostrzeżenia, że ta sama fraza
// jest już celem innej strony. Nazwy tabel są literałami: bramka kontraktu
// TS-SQL sprawdza je statycznie.
import { supabase } from "@/integrations/supabase/client";
import { pickLocalized } from "@/lib/i18n/pickLocalized";
import type { TargetEntity } from "@/lib/seo/contentAnalysis/targets";
import type { AnalysisLang } from "@/lib/seo/contentAnalysis/types";

type Rows<Row> = PromiseLike<{ data: Row[] | null; error: unknown }>;

async function rowsOf<Row>(query: Rows<Row>): Promise<Row[]> {
  const { data, error } = await query;
  if (error) throw error;
  return data ?? [];
}

type Titles = (ids: string[], lang: AnalysisLang) => Promise<string[]>;

const titled =
  (query: (ids: string[]) => Rows<{ title_pl: string; title_en: string }>): Titles =>
  async (ids, lang) =>
    (await rowsOf(query(ids))).map((row) => pickLocalized(row, "title", lang));

const named =
  (query: (ids: string[]) => Rows<{ name_pl: string; name_en: string }>): Titles =>
  async (ids, lang) =>
    (await rowsOf(query(ids))).map((row) => pickLocalized(row, "name", lang));

const TITLES: Record<TargetEntity["kind"], Titles> = {
  post: titled((ids) => supabase.from("posts").select("title_pl, title_en").in("id", ids)),
  page: titled((ids) => supabase.from("pages").select("title_pl, title_en").in("id", ids)),
  event: titled((ids) => supabase.from("events").select("title_pl, title_en").in("id", ids)),
  category: named((ids) => supabase.from("categories").select("name_pl, name_en").in("id", ids)),
  program: named((ids) => supabase.from("programs").select("name_pl, name_en").in("id", ids)),
  author: async (ids) => {
    const authors = await rowsOf(supabase.from("author_profiles").select("user_id").in("id", ids));
    const people = await rowsOf(
      supabase
        .from("profiles")
        .select("display_name")
        .in(
          "id",
          authors.map((row) => row.user_id),
        ),
    );
    return people.map((row) => row.display_name ?? "");
  },
};

const KINDS = Object.keys(TITLES) as TargetEntity["kind"][];

export async function entityTitles(
  rows: readonly { entity_type: string; entity_id: string }[],
  lang: AnalysisLang,
): Promise<string[]> {
  const titles = await Promise.all(
    KINDS.map((kind) => {
      const ids = rows.filter((row) => row.entity_type === kind).map((row) => row.entity_id);
      return ids.length > 0 ? TITLES[kind](ids, lang) : [];
    }),
  );
  return titles.flat();
}
