// Wybór ankiety utworzonej w Społeczność → Ankiety. Szkic można wskazać
// z wyprzedzeniem: strona pokaże go dopiero po otwarciu ankiety. Ankiet klubowych
// nie ma na liście, bo strona i tak by ich nie pokazała.
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-admin-blocks";
import { ChoiceSelect } from "@/components/admin/editor-panel/fields/ChoiceSelect";
import { PanelField } from "@/components/admin/editor-panel/PanelField";
import { str } from "@/components/blocks/renderer/data";
import { supabase } from "@/integrations/supabase/client";
import { useBlockEditorLang } from "../../BlockEditorContext";
import type { BlockFormProps } from "../blockFields";

const STATUS_KEYS: Readonly<Record<string, string>> = {
  draft: "statusDraft",
  open: "statusOpen",
  closed: "statusClosed",
};

export function PollEditor({ block, onChange }: BlockFormProps) {
  const { t } = useTranslation();
  const text = (key: string) => t(`blocks.editors.poll.${key}`);
  const lang = useBlockEditorLang();
  const pollId = str(block.data, "pollId");
  const polls = useQuery({
    queryKey: ["admin", "blocks", "poll-choices"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("polls")
        .select("id, question_pl, question_en, status")
        .is("club_thread_id", null)
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return data ?? [];
    },
  });

  const selected = polls.data?.find((poll) => poll.id === pollId);
  const status = (name: string) =>
    Object.hasOwn(STATUS_KEYS, name) ? text(STATUS_KEYS[name]) : name;
  const choices = (polls.data ?? []).map((poll) => {
    const question = lang === "en" ? poll.question_en : poll.question_pl;
    return {
      value: poll.id,
      label: `${question || poll.question_pl || poll.question_en || poll.id} (${status(poll.status)})`,
    };
  });
  // Ostrzeżenie o usuniętej ankiecie tylko po UDANYM odczycie listy: przy
  // błędzie zapytania ankieta może istnieć.
  const missing = pollId !== "" && polls.isSuccess && !selected;

  return (
    <PanelField label={text("shellLabel")}>
      <ChoiceSelect
        value={selected ? pollId : ""}
        options={[{ value: "", label: text("choose") }, ...choices]}
        onChange={(next) => onChange({ ...block, data: { ...block.data, pollId: next } })}
      />
      <div role="status" className="mt-1.5 space-y-1 text-[12px] leading-snug">
        {polls.isLoading ? <p className="text-muted-foreground">{text("loading")}</p> : null}
        {polls.data?.length === 0 ? <p className="text-muted-foreground">{text("empty")}</p> : null}
        {selected?.status === "draft" ? <p>{text("draftHint")}</p> : null}
        {polls.isError ? <p className="text-destructive">{text("loadError")}</p> : null}
        {missing ? <p className="text-destructive">{text("missing")}</p> : null}
      </div>
    </PanelField>
  );
}
