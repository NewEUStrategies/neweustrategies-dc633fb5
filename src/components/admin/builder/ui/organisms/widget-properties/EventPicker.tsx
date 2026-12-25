// Wybór wydarzenia z modułu wydarzeń. W panelu widać też szkice, więc redaktor
// może przygotować widget przed publikacją wydarzenia.
import { useTranslation } from "react-i18next";
import { supabase } from "@/integrations/supabase/client";
import { escapeLike } from "@/lib/admin/listFilters";
import { formatEventDateTime } from "@/lib/events/timezone";
import { RecordPicker, type RecordSource } from "./RecordPicker";

interface EventOption {
  id: string;
  slug: string;
  title_pl: string | null;
  title_en: string | null;
  starts_at: string;
  timezone: string | null;
  status: string;
}

const COLUMNS = "id, slug, title_pl, title_en, starts_at, timezone, status";

const EVENTS: RecordSource<EventOption> = {
  key: "builder-event-picker",
  search: async (phrase) => {
    // Fraza trafia do filtra `.or()` PostgREST-a - osłona wspólna dla panelu.
    const q = escapeLike(phrase);
    let query = supabase.from("events").select(COLUMNS);
    if (q) query = query.or(`title_pl.ilike.%${q}%,title_en.ilike.%${q}%,slug.ilike.%${q}%`);
    const { data, error } = await query.order("starts_at", { ascending: false }).limit(20);
    if (error) throw error;
    return (data ?? []) as EventOption[];
  },
  fetchOne: async (id) => {
    const { data, error } = await supabase
      .from("events")
      .select(COLUMNS)
      .eq("id", id)
      .maybeSingle();
    if (error) throw error;
    return data as EventOption | null;
  },
};

interface Props {
  value: string;
  onChange: (eventId: string) => void;
  /** Język treści: tytuły stoją tak, jak na edytowanej wersji strony. */
  lang: "pl" | "en";
}

export function EventPicker({ value, onChange, lang }: Props) {
  const { t } = useTranslation();
  const labelOf = (e: EventOption): string => {
    const title = (lang === "pl" ? e.title_pl || e.title_en : e.title_en || e.title_pl) || e.slug;
    const date = formatEventDateTime(e.starts_at, e.timezone, lang, {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
    const status =
      e.status === "published"
        ? ""
        : ` [${t(`builder.eventPicker.status.${e.status === "cancelled" ? "cancelled" : "draft"}`)}]`;
    return `${title}${date ? ` (${date})` : ""}${status}`;
  };
  return (
    <RecordPicker
      source={EVENTS}
      value={value}
      labelOf={labelOf}
      onPick={(event) => onChange(event.id)}
      onClear={() => onChange("")}
      placeholder={t("builder.eventPicker.search")}
      clearLabel={t("builder.eventPicker.clear")}
    />
  );
}
