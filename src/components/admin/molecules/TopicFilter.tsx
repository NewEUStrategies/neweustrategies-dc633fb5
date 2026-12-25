// Molekuła: filtr tematu na liście stron (`/admin/pages`).
//
// To lista wyboru obok filtrów statusu i języka, a nie osobny rząd pigułek:
// tematów jest siedemnaście, więc pasek łamał się na kilka pięter, a jego
// „Wszystkie" stało tuż pod zakładką „Wszystkie" widoku.
//
// Temat BEZ stron w bieżącym widoku nie jest podpowiadany (poza wybranym -
// inaczej filtra nie dałoby się odczytać). Liczniki liczymy po stronie klienta
// z samych slugów: to jeden odczyt zamiast zapytania na temat. Nieudany odczyt
// nie udaje zera: wszystkie tematy zostają do wyboru, tylko bez liczb.
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { supabase } from "@/integrations/supabase/client";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TOPICS, topicForSlug, topicLabel, type PageTopicKey } from "@/lib/admin/pageTopics";

interface TopicFilterProps {
  tenantId: string | null | undefined;
  view: "active" | "trash";
  value: PageTopicKey;
  onChange: (next: PageTopicKey) => void;
  lang: string;
}

export function TopicFilter({ tenantId, view, value, onChange, lang }: TopicFilterProps) {
  const { t } = useTranslation();
  const { data: slugs, isError } = useQuery({
    enabled: !!tenantId,
    queryKey: ["admin-pages-topic-slugs", tenantId, view] as const,
    staleTime: 30_000,
    queryFn: async (): Promise<string[]> => {
      let q = supabase.from("pages").select("slug").eq("tenant_id", tenantId!);
      q = view === "trash" ? q.not("deleted_at", "is", null) : q.is("deleted_at", null);
      const { data, error } = await q.limit(2000);
      if (error) throw error;
      return (data ?? []).map((r) => r.slug as string);
    },
  });

  const counts = useMemo(() => {
    if (slugs === undefined) return null;
    const map = new Map<PageTopicKey, number>();
    for (const topic of TOPICS) map.set(topic.key, 0);
    map.set("all", slugs.length);
    for (const slug of slugs) {
      const key = topicForSlug(slug);
      map.set(key, (map.get(key) ?? 0) + 1);
    }
    return map;
  }, [slugs]);

  const options = TOPICS.filter(
    (topic) =>
      topic.key === "all" ||
      topic.key === value ||
      (counts === null ? isError : (counts.get(topic.key) ?? 0) > 0),
  );

  return (
    <Select value={value} onValueChange={(next) => onChange(next as PageTopicKey)}>
      <SelectTrigger className="w-[190px]" aria-label={t("admin.pages.topic")}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((topic) => {
          const label =
            topic.key === "all" ? t("admin.pages.topicAll") : topicLabel(topic.key, lang);
          return (
            <SelectItem key={topic.key} value={topic.key}>
              {counts === null ? label : `${label} (${counts.get(topic.key) ?? 0})`}
            </SelectItem>
          );
        })}
      </SelectContent>
    </Select>
  );
}
