// Molekuła: wybór dokumentu cyklu z biblioteki klubu albo dodanie linku.
//
// Klub nie ma osobnego ekranu dodawania dokumentów, więc bez tego pola linku
// do dokumentu końcowego nie dałoby się w ogóle uzupełnić.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ClubCyclePicker } from "@/components/clubs/molecules/ClubCyclePicker";
import {
  buildCycleDocumentUpsert,
  isHttpsAddress,
  withCurrentOption,
  type CycleDocumentRole,
} from "@/lib/clubs/cycleForm";
import type { ClubCycleDocument } from "@/lib/clubs/cycleTypes";
import { useClubDocuments, useUpsertClubDocument } from "@/lib/clubs/useClubWorkspace";
import { uiLang } from "@/lib/i18n/format";
import { pickLocalized } from "@/lib/i18n/pickLocalized";

type Choice = Pick<ClubCycleDocument, "id" | "title_pl" | "title_en" | "status" | "visibility">;

export function ClubCycleDocumentField({
  clubId,
  role,
  current,
  value,
  onChange,
}: {
  clubId: string;
  role: CycleDocumentRole;
  /** Dokument z karty cyklu - lista może go nie zawierać. */
  current: ClubCycleDocument | null;
  value: string;
  onChange: (id: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const documentsQ = useClubDocuments({ clubId, limit: 100 });
  const add = useUpsertClubDocument(clubId);
  // Dodany dokument jest wybrany od razu, zanim lista zdąży się odświeżyć.
  const [added, setAdded] = useState<Choice | null>(null);
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [error, setError] = useState<"title" | "url" | "save" | null>(null);

  const documents: readonly Choice[] = documentsQ.data?.rows ?? [];
  const known = [...documents, current, added].filter((row) => row !== null);
  const chosen = known.find((row) => row.id === value) ?? null;
  const hidden = chosen !== null && (chosen.status !== "published" || chosen.visibility !== "club");
  const label = (row: Choice) => ({ value: row.id, label: pickLocalized(row, "title", lang) });

  const id = `club-cycle-${role}`;

  const submit = (): void => {
    const input = buildCycleDocumentUpsert(title, url, role);
    if (input === null) {
      setError(isHttpsAddress(url) ? "title" : "url");
      return;
    }
    setError(null);
    add.mutate(input, {
      onSuccess: (documentId) => {
        const name = title.trim();
        setAdded({
          id: documentId,
          title_pl: name,
          title_en: name,
          status: "published",
          visibility: "club",
        });
        onChange(documentId);
        setAdding(false);
        setTitle("");
        setUrl("");
        toast.success(t("club.cycle.form.documentSaved"));
      },
      onError: () => setError("save"),
    });
  };

  return (
    <div className="min-w-0 space-y-2">
      <ClubCyclePicker
        id={id}
        label={t(`club.cycle.form.${role}`)}
        value={value}
        options={withCurrentOption(
          withCurrentOption(documents.map(label), current === null ? null : label(current)),
          added === null ? null : label(added),
        )}
        onChange={onChange}
      />
      {hidden ? (
        <p className="text-xs text-muted-foreground">{t("club.cycle.form.documentHidden")}</p>
      ) : null}

      {adding ? (
        <div
          className="space-y-2 rounded-lg border border-border/60 p-3"
          // Enter w tych polach dodaje dokument, a nie zapisuje cały cykl.
          onKeyDown={(event) => {
            if (event.key !== "Enter" || !(event.target instanceof HTMLInputElement)) return;
            event.preventDefault();
            submit();
          }}
        >
          <Label htmlFor={`${id}-title`}>{t("club.cycle.form.documentTitle")}</Label>
          <Input
            id={`${id}-title`}
            maxLength={200}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
          <Label htmlFor={`${id}-url`}>{t("club.cycle.form.documentUrl")}</Label>
          <Input
            id={`${id}-url`}
            type="url"
            inputMode="url"
            placeholder="https://"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
          />
          <p className="text-xs text-muted-foreground">{t("club.cycle.form.documentAudience")}</p>
          {error !== null ? (
            <p role="alert" className="text-xs text-destructive">
              {t(`club.cycle.error.${error}`)}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" disabled={add.isPending} onClick={submit}>
              {t("club.cycle.form.documentAdd")}
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setAdding(false)}>
              {t("club.eventForm.cancel")}
            </Button>
          </div>
        </div>
      ) : (
        <Button type="button" size="sm" variant="ghost" onClick={() => setAdding(true)}>
          <Plus aria-hidden="true" />
          {t("club.cycle.form.documentAdd")}
        </Button>
      )}
    </div>
  );
}
