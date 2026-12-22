// Molekuła: wybór dokumentu cyklu z biblioteki klubu albo dodanie linku.
//
// Klub nie ma osobnego ekranu dodawania dokumentów, więc bez tego pola linku
// do dokumentu końcowego nie dałoby się w ogóle uzupełnić.
import { useRef, useState } from "react";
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
  type CycleLinkDraft,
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
  link,
  onLinkChange,
  held,
}: {
  clubId: string;
  role: CycleDocumentRole;
  /** Dokument z karty cyklu - lista może go nie zawierać. */
  current: ClubCycleDocument | null;
  value: string;
  onChange: (id: string) => void;
  /** Wpisywany link; stan trzyma formularz, bo zapis cyklu nie może go zgubić. */
  link: CycleLinkDraft | null;
  onLinkChange: (link: CycleLinkDraft | null) => void;
  /** Zapis cyklu zatrzymał się na tym niedodanym linku. */
  held: boolean;
}) {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const documentsQ = useClubDocuments({ clubId, limit: 100 });
  const add = useUpsertClubDocument(clubId);
  // Dodany dokument jest wybrany od razu, zanim lista zdąży się odświeżyć.
  const [added, setAdded] = useState<Choice | null>(null);
  const [error, setError] = useState<"title" | "url" | "save" | null>(null);
  // Ref, nie `isPending`: ten zmienia się dopiero z następnym renderem, a drugi
  // Enter w tej przerwie dodałby do biblioteki drugi taki sam dokument.
  const busyRef = useRef(false);

  const documents: readonly Choice[] = documentsQ.data?.rows ?? [];
  const known = [...documents, current, added].filter((row) => row !== null);
  const chosen = known.find((row) => row.id === value) ?? null;
  const hidden = chosen !== null && (chosen.status !== "published" || chosen.visibility !== "club");
  const label = (row: Choice) => ({ value: row.id, label: pickLocalized(row, "title", lang) });

  const id = `club-cycle-${role}`;
  const shown = error ?? (held ? "linkPending" : null);

  /** Pola znikają, więc fokus wraca na listę, w której dokument już stoi. */
  const closeLink = (): void => {
    setError(null);
    onLinkChange(null);
    document.getElementById(id)?.focus();
  };

  const submit = (): void => {
    if (link === null || busyRef.current) return;
    const input = buildCycleDocumentUpsert(link.title, link.url, role);
    if (input === null) {
      setError(isHttpsAddress(link.url) ? "title" : "url");
      return;
    }
    setError(null);
    busyRef.current = true;
    add.mutate(input, {
      onSettled: () => {
        busyRef.current = false;
      },
      onSuccess: (documentId) => {
        const name = link.title.trim();
        setAdded({
          id: documentId,
          title_pl: name,
          title_en: name,
          status: "published",
          visibility: "club",
        });
        onChange(documentId);
        closeLink();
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

      {link !== null ? (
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
            // Pola pojawiają się po kliknięciu „Dodaj link", więc fokus należy do nich.
            autoFocus
            maxLength={200}
            aria-invalid={error === "title"}
            aria-describedby={shown === null ? undefined : `${id}-error`}
            value={link.title}
            onChange={(event) => onLinkChange({ ...link, title: event.target.value })}
          />
          <Label htmlFor={`${id}-url`}>{t("club.cycle.form.documentUrl")}</Label>
          <Input
            id={`${id}-url`}
            type="url"
            inputMode="url"
            placeholder="https://"
            aria-invalid={error === "url"}
            aria-describedby={shown === null ? undefined : `${id}-error`}
            value={link.url}
            onChange={(event) => onLinkChange({ ...link, url: event.target.value })}
          />
          <p className="text-xs text-muted-foreground">{t("club.cycle.form.documentAudience")}</p>
          {shown !== null ? (
            <p id={`${id}-error`} role="alert" className="text-xs text-destructive">
              {t(`club.cycle.error.${shown}`)}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" disabled={add.isPending} onClick={submit}>
              {t("club.cycle.form.documentAdd")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              // Dokument jest już w drodze do biblioteki - nie ma czego anulować.
              disabled={add.isPending}
              onClick={closeLink}
            >
              {t("club.eventForm.cancel")}
            </Button>
          </div>
        </div>
      ) : (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => onLinkChange({ title: "", url: "" })}
        >
          <Plus aria-hidden="true" />
          {t("club.cycle.form.documentAdd")}
        </Button>
      )}
    </div>
  );
}
