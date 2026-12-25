// Panel trackera legislacyjnego: CRUD dossier + dodawanie aktualizacji do osi
// czasu. Aktualizacja z ustawionym etapem przestawia etap dossier (trigger DB)
// i wysyła alert obserwującym - stąd wyraźny komunikat po zapisie.
import { useEffect, useId, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { ensureI18n as ensureAdminTrackerI18n } from "@/lib/i18n-admin-tracker";
import { pickLocalized } from "@/lib/i18n/pickLocalized";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { BookOpen, Plus, RefreshCw, Save } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { runTrackerTickNow } from "@/lib/tracker-admin.functions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { POLICY_AREAS, STAGE_LABELS, stageLabel } from "@/lib/tracker/stages";
import { StatusBadge } from "@/components/admin/atoms/StatusBadge";
import { AdminPageHeader } from "@/components/admin/shell/AdminPageHeader";
import { AdminLoadError } from "@/components/admin/molecules/AdminLoadError";
import { ContentAccessNotice } from "@/components/admin/content/ContentAccessNotice";
import { adminPageHead } from "@/lib/adminPageHead";
import { assertWritten } from "@/lib/content/confirmedWrite";
import { useCanSaveSettings } from "@/lib/admin/settingsAccess";
import { usePlatformAdmin } from "@/lib/admin/platformAdmin";
import { AdminDatePicker } from "@/components/admin/blocks/AdminDatePicker";
import { EU_COUNTRIES, STANCE_META } from "@/lib/tracker/euCountries";
import { POLICY_RELATIONS, fetchPositions, type PolicyItem } from "@/lib/tracker/queries";

export const Route = createFileRoute("/admin/tracker")({
  head: () =>
    adminPageHead(
      "Tracker UE",
      "Dossier legislacyjne UE: etapy, stanowiska państw, powiązane akty i oś czasu.",
    ),
  component: AdminTrackerPage,
});

const EMPTY_ITEM = {
  slug: "",
  title_pl: "",
  title_en: "",
  summary_pl: "",
  summary_en: "",
  policy_area: "general",
  stage: "proposal",
  importance: 2,
  reference: "",
  source_url: "",
  rapporteur: "",
  committee: "",
  lead_dg: "",
  next_milestone_pl: "",
  next_milestone_en: "",
  next_milestone_at: "",
  status: "draft",
};
type ItemDraft = typeof EMPTY_ITEM;
/** Pola szkicu niosące TEKST - wszystkie poza `importance`. */
type StringField = {
  [K in keyof ItemDraft]: ItemDraft[K] extends string ? K : never;
}[keyof ItemDraft];

/** Kopia z jednym polem podmienionym; typ wartości jest związany z kluczem (bez rzutowań). */
function withField<T, K extends keyof T>(target: T, key: K, value: T[K]): T {
  const next = { ...target };
  next[key] = value;
  return next;
}

function itemToDraft(it: PolicyItem): ItemDraft {
  return {
    slug: it.slug,
    title_pl: it.title_pl,
    title_en: it.title_en,
    summary_pl: it.summary_pl ?? "",
    summary_en: it.summary_en ?? "",
    policy_area: it.policy_area,
    stage: it.stage,
    importance: it.importance,
    reference: it.reference ?? "",
    source_url: it.source_url ?? "",
    rapporteur: it.rapporteur ?? "",
    committee: it.committee ?? "",
    lead_dg: it.lead_dg ?? "",
    next_milestone_pl: it.next_milestone_pl ?? "",
    next_milestone_en: it.next_milestone_en ?? "",
    next_milestone_at: it.next_milestone_at ?? "",
    status: it.status,
  };
}

function nullifyEmpty(value: string): string | null {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function AdminTrackerPage() {
  // Rejestracja słownika w chunku KOMPONENTU trasy (nie w entry) - patrz
  // komentarz przy ensureI18n w lib/i18n-admin-tracker.ts.
  ensureAdminTrackerI18n();
  const { t, i18n } = useTranslation();
  const lang = i18n.language === "en" ? "en" : "pl";
  const qc = useQueryClient();
  // Zapis dossier ma administrator lub redaktor, a ręczna wysyłka obsługuje
  // kolejki wszystkich najemców, więc zostaje przy administratorze platformy.
  const canEdit = useCanSaveSettings("editor");
  const canRunTick = usePlatformAdmin() === true;

  const itemsQ = useQuery({
    queryKey: ["admin", "tracker-items"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("eu_policy_items")
        .select("*")
        .order("updated_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return data as PolicyItem[];
    },
  });

  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<ItemDraft>(EMPTY_ITEM);
  // „Edytuj" z dołu listy otwiera formularz nad listą - trzeba do niego dojechać.
  const editorRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (editingId) editorRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [editingId]);
  const set = (patch: Partial<ItemDraft>) => setDraft((d) => ({ ...d, ...patch }));
  // JEDEN binder zamiast kilkunastu kopii domknięcia `onChange`: pola różnią
  // się wyłącznie kluczem, a pomyłka w kopii (np. `title_en` wpięty pod pole
  // PL) nie daje żadnego błędu - tylko dossier z tytułem w złym języku.
  const bind = (key: StringField) => ({
    value: draft[key],
    onValueChange: (value: string) => setDraft((d) => withField(d, key, value)),
  });

  const runTick = useServerFn(runTrackerTickNow);
  const runTickMut = useMutation({
    mutationFn: () => runTick(),
    onSuccess: (res) => {
      const pushSent = typeof res.push === "object" && "sent" in res.push ? res.push.sent : 0;
      toast.success(t("adminTracker.tickComplete", { count: pushSent }));
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const startNew = () => {
    setEditingId("new");
    setDraft(EMPTY_ITEM);
  };
  const startEdit = (it: PolicyItem) => {
    setEditingId(it.id);
    setDraft(itemToDraft(it));
  };

  const saveItem = useMutation({
    mutationFn: async () => {
      const payload = {
        slug: draft.slug.trim(),
        title_pl: draft.title_pl.trim(),
        title_en: draft.title_en.trim(),
        summary_pl: nullifyEmpty(draft.summary_pl),
        summary_en: nullifyEmpty(draft.summary_en),
        policy_area: draft.policy_area,
        stage: draft.stage,
        importance: draft.importance,
        reference: nullifyEmpty(draft.reference),
        source_url: nullifyEmpty(draft.source_url),
        rapporteur: nullifyEmpty(draft.rapporteur),
        committee: nullifyEmpty(draft.committee),
        lead_dg: nullifyEmpty(draft.lead_dg),
        next_milestone_pl: nullifyEmpty(draft.next_milestone_pl),
        next_milestone_en: nullifyEmpty(draft.next_milestone_en),
        next_milestone_at: nullifyEmpty(draft.next_milestone_at),
        status: draft.status,
      };
      if (editingId && editingId !== "new") {
        assertWritten(
          await supabase.from("eu_policy_items").update(payload).eq("id", editingId).select("id"),
        );
      } else {
        const { error } = await supabase.from("eu_policy_items").insert(payload);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success(t("adminTracker.dossierSaved"));
      setEditingId(null);
      void qc.invalidateQueries({ queryKey: ["admin", "tracker-items"] });
      void qc.invalidateQueries({ queryKey: ["tracker"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const items = itemsQ.data ?? [];

  return (
    <div className="space-y-4">
      <AdminPageHeader
        className="mb-0"
        title={t("adminTracker.euLegislativeTracker")}
        description={t("adminTracker.dossiersTheirStagesUpdateTimeline")}
        actions={
          <>
            <Button variant="outline" asChild>
              <Link to="/admin/tracker-guide">
                <BookOpen aria-hidden="true" />
                {t("adminTracker.howWorks")}
              </Link>
            </Button>
            {canRunTick ? (
              <Button
                variant="outline"
                onClick={() => runTickMut.mutate()}
                disabled={runTickMut.isPending}
              >
                <RefreshCw
                  className={runTickMut.isPending ? "animate-spin" : undefined}
                  aria-hidden="true"
                />
                {t("adminTracker.runTickNow")}
              </Button>
            ) : null}
            {canEdit ? (
              <Button onClick={startNew}>
                <Plus aria-hidden="true" />
                {t("adminTracker.newDossier")}
              </Button>
            ) : null}
          </>
        }
      />
      {canEdit ? null : <ContentAccessNotice reason="editor" />}

      {editingId && (
        <section ref={editorRef} className="scroll-mt-20 rounded-lg border border-border bg-card">
          <h2 className="mb-3 mt-0">
            {editingId === "new" ? t("adminTracker.newDossier") : t("adminTracker.editDossier")}
          </h2>
          <div className="space-y-3">
            <div className="grid gap-3 md:grid-cols-2">
              <TextField label={t("adminTracker.slug")} placeholder="ai-act" {...bind("slug")} />
              <TextField
                label={t("adminTracker.reference")}
                placeholder="COM(2026) 123"
                {...bind("reference")}
              />
              <TextField label={t("adminTracker.titlePl")} {...bind("title_pl")} />
              <TextField label={t("adminTracker.titleEn")} {...bind("title_en")} />
              <TextField label={t("adminTracker.summaryPl")} multiline {...bind("summary_pl")} />
              <TextField label={t("adminTracker.summaryEn")} multiline {...bind("summary_en")} />
            </div>
            <div className="grid gap-3 md:grid-cols-4">
              <ChoiceField label={t("adminTracker.area")} {...bind("policy_area")}>
                {POLICY_AREAS.map((a) => (
                  <SelectItem key={a.key} value={a.key}>
                    {lang === "pl" ? a.pl : a.en}
                  </SelectItem>
                ))}
              </ChoiceField>
              <ChoiceField label={t("adminTracker.stage")} {...bind("stage")}>
                {STAGE_LABELS.map((s) => (
                  <SelectItem key={s.key} value={s.key}>
                    {lang === "pl" ? s.pl : s.en}
                  </SelectItem>
                ))}
              </ChoiceField>
              <ChoiceField
                label={t("adminTracker.importance")}
                value={String(draft.importance)}
                onValueChange={(v) => set({ importance: Number(v) })}
              >
                <SelectItem value="1">1 - {t("adminTracker.low")}</SelectItem>
                <SelectItem value="2">2 - {t("adminTracker.medium")}</SelectItem>
                <SelectItem value="3">3 - {t("adminTracker.key")}</SelectItem>
              </ChoiceField>
              <ChoiceField label={t("adminTracker.statusLabel")} {...bind("status")}>
                <SelectItem value="draft">{t("adminTracker.status.draft")}</SelectItem>
                <SelectItem value="published">{t("adminTracker.status.published")}</SelectItem>
                <SelectItem value="archived">{t("adminTracker.status.archived")}</SelectItem>
              </ChoiceField>
            </div>
            <div className="grid gap-3 md:grid-cols-3">
              <TextField
                label={t("adminTracker.rapporteur")}
                placeholder="Jan Kowalski (EPP)"
                {...bind("rapporteur")}
              />
              <TextField
                label={t("adminTracker.leadCommittee")}
                placeholder="LIBE"
                {...bind("committee")}
              />
              <TextField
                label={t("adminTracker.commissionDg")}
                placeholder="DG CNECT"
                {...bind("lead_dg")}
              />
            </div>
            <div className="grid gap-3 md:grid-cols-3">
              <TextField label={t("adminTracker.nextMilestonePl")} {...bind("next_milestone_pl")} />
              <TextField label={t("adminTracker.nextMilestoneEn")} {...bind("next_milestone_en")} />
              <Field label={t("adminTracker.milestoneDate")}>
                <AdminDatePicker
                  value={draft.next_milestone_at || null}
                  onChange={(v) => set({ next_milestone_at: v ?? "" })}
                  lang={lang}
                  aria-label={t("adminTracker.milestoneDate")}
                />
              </Field>
            </div>
            <TextField label={t("adminTracker.sourceUrl")} {...bind("source_url")} />
            <div className="flex gap-2">
              <Button disabled={saveItem.isPending} onClick={() => saveItem.mutate()}>
                <Save aria-hidden="true" />
                {t("adminTracker.save")}
              </Button>
              <Button variant="ghost" onClick={() => setEditingId(null)}>
                {t("adminTracker.cancel")}
              </Button>
            </div>
          </div>
        </section>
      )}

      {itemsQ.isError ? (
        <AdminLoadError
          message={t("adminTracker.loadFailed")}
          retrying={itemsQ.isFetching}
          onRetry={() => void itemsQ.refetch()}
        />
      ) : itemsQ.isLoading ? (
        <p className="text-muted-foreground">{t("adminTracker.loading")}</p>
      ) : items.length === 0 ? (
        <p className="py-6 text-muted-foreground">{t("adminTracker.empty")}</p>
      ) : (
        <ul className="m-0 list-none divide-y divide-border rounded-md border border-border bg-card p-0">
          {items.map((it) => (
            <li
              key={it.id}
              className="flex flex-col gap-2 px-3 py-2 md:flex-row md:items-center md:justify-between"
            >
              <div className="min-w-0">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <span className="min-w-0 truncate font-medium">
                    {pickLocalized(it, "title", lang)}
                  </span>
                  <StatusBadge
                    status={it.status}
                    label={t(`adminTracker.status.${it.status}`, { defaultValue: it.status })}
                  />
                </div>
                <div className="truncate text-xs text-muted-foreground">
                  {stageLabel(it.stage, lang)} · /{it.slug}
                </div>
              </div>
              {canEdit ? (
                <div className="flex flex-wrap gap-1 md:shrink-0">
                  <Button variant="outline" onClick={() => startEdit(it)}>
                    {t("adminTracker.edit")}
                  </Button>
                  <PositionsButton itemId={it.id} label={t("adminTracker.positions")} />
                  <LinksButton itemId={it.id} allItems={items} label={t("adminTracker.links")} />
                  <AddUpdateButton itemId={it.id} label={t("adminTracker.update")} />
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Etykieta nad polem. `htmlFor` jest opcjonalne tylko dla pól, które niosą
 * nazwę same (`AdminDatePicker` ma własne `aria-label`) - każde inne pole
 * dostaje identyfikator z `TextField` / `ChoiceField`. Do tej pracy etykiety
 * NIE były powiązane z polami, więc czytnik ekranu czytał edytor dossier jako
 * kilkanaście bezimiennych „pól edycji" i „przycisków".
 */
function Field({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor?: string;
  children: ReactNode;
}) {
  return (
    <div>
      <Label htmlFor={htmlFor} className="text-xs">
        {label}
      </Label>
      <div className="mt-1">{children}</div>
    </div>
  );
}

type TextChange = ChangeEvent<HTMLInputElement | HTMLTextAreaElement>;

/** Pole tekstowe z etykietą powiązaną przez `useId`; `multiline` = dwuwierszowe pole opisu. */
function TextField({
  label,
  value,
  onValueChange,
  placeholder,
  multiline = false,
}: {
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  placeholder?: string;
  multiline?: boolean;
}) {
  const id = useId();
  const onChange = (e: TextChange) => onValueChange(e.target.value);
  return (
    <Field label={label} htmlFor={id}>
      {multiline ? (
        <Textarea id={id} rows={2} value={value} onChange={onChange} />
      ) : (
        <Input id={id} value={value} onChange={onChange} placeholder={placeholder} />
      )}
    </Field>
  );
}

/** Lista wyboru z etykietą powiązaną z wyzwalaczem (`SelectTrigger id`). */
function ChoiceField({
  label,
  value,
  onValueChange,
  children,
}: {
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <Field label={label} htmlFor={id}>
      <Select value={value} onValueChange={onValueChange}>
        <SelectTrigger id={id}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>{children}</SelectContent>
      </Select>
    </Field>
  );
}

// Edytor stanowisk 27 państw członkowskich dla dossier. Wiersz bez wybranego
// stanowiska nie jest zapisywany; wyczyszczenie istniejącego = DELETE.
// tenant_id/updated_by przypina trigger eu_policy_position_pin w bazie.
function PositionsButton({ itemId, label }: { itemId: string; label: string }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language === "en" ? "en" : "pl";
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);

  type RowDraft = { stance: string; note_pl: string; note_en: string };
  const [rows, setRows] = useState<Record<string, RowDraft>>({});

  // Odczyt stanowisk idzie PRZEZ BIBLIOTEKĘ (`fetchPositions`): ta sama tabela,
  // ta sama lista kolumn (`POSITION_FIELDS`) i ten sam filtr po dossier, więc
  // duplikat zapytania w trasie nie miał czego dowodzić - a niósł własne
  // `as unknown as`. Zostaje TUTAJ: klucz cache w przestrzeni `["admin", ...]`
  // (panel czyta stanowiska dossier NIEOPUBLIKOWANYCH, więc jego wynik nie
  // może wpaść do wpisu współdzielonego ze stroną publiczną) oraz
  // `enabled: open` (draft budowany z bazy przy każdym otwarciu okna).
  const existingQ = useQuery({
    queryKey: ["admin", "tracker-positions", itemId],
    queryFn: () => fetchPositions(itemId),
    enabled: open,
  });

  // Draft budowany z bazy przy każdym otwarciu (dane mogły się zmienić).
  const openDialog = () => {
    setRows({});
    setOpen(true);
  };
  const existing = existingQ.data;
  const rowFor = (code: string): RowDraft => {
    if (rows[code]) return rows[code];
    const fromDb = existing?.find((p) => p.country_code === code);
    return {
      stance: fromDb?.stance ?? "none",
      note_pl: fromDb?.note_pl ?? "",
      note_en: fromDb?.note_en ?? "",
    };
  };
  const setRow = (code: string, patch: Partial<RowDraft>) =>
    setRows((r) => ({ ...r, [code]: { ...rowFor(code), ...patch } }));

  const save = useMutation({
    mutationFn: async () => {
      // tenant_id jest pinowany serwerowo przez trigger tg_eu_policy_position_pin;
      // wartość podana z klienta jest ignorowana. Typ wymaga stringa, więc
      // przekazujemy placeholder - trigger nadpisze go tenantem właściciela dossier.
      const upserts: {
        item_id: string;
        country_code: string;
        stance: string;
        note_pl: string | null;
        note_en: string | null;
        tenant_id: string;
      }[] = [];
      const deletes: string[] = [];
      const TENANT_PLACEHOLDER = "00000000-0000-0000-0000-000000000000";
      for (const c of EU_COUNTRIES) {
        const row = rowFor(c.code);
        const had = existing?.some((p) => p.country_code === c.code) ?? false;
        if (row.stance === "none") {
          if (had) deletes.push(c.code);
          continue;
        }
        upserts.push({
          item_id: itemId,
          country_code: c.code,
          stance: row.stance,
          note_pl: nullifyEmpty(row.note_pl),
          note_en: nullifyEmpty(row.note_en),
          tenant_id: TENANT_PLACEHOLDER,
        });
      }
      if (upserts.length > 0) {
        const { error } = await supabase
          .from("eu_policy_positions")
          .upsert(upserts, { onConflict: "item_id,country_code" });
        if (error) throw error;
      }
      if (deletes.length > 0) {
        const { error } = await supabase
          .from("eu_policy_positions")
          .delete()
          .eq("item_id", itemId)
          .in("country_code", deletes);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success(t("adminTracker.positionsSaved"));
      setOpen(false);
      void qc.invalidateQueries({ queryKey: ["admin", "tracker-positions", itemId] });
      void qc.invalidateQueries({ queryKey: ["tracker", "positions", itemId] });
      // Macierz explorera (`/tracker/explorer`) czyta te same wiersze pod
      // WŁASNYM kluczem (`positions-bulk` z posortowanych id), którego prefiks
      // `["tracker", "positions"]` nie łapie - bez tego wiersza macierz w tej
      // samej sesji pokazywała stanowisko sprzed zapisu.
      void qc.invalidateQueries({ queryKey: ["tracker", "positions-bulk"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  if (!open) {
    return (
      <Button variant="ghost" onClick={openDialog}>
        {label}
      </Button>
    );
  }

  return (
    <Dialog open onOpenChange={setOpen}>
      <DialogContent className="flex max-h-[85dvh] max-w-3xl flex-col">
        <DialogHeader>
          <DialogTitle>{t("adminTracker.memberStatePositions")}</DialogTitle>
          <DialogDescription>{t("adminTracker.rowWithoutStancePublishedNote")}</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto">
          {existingQ.isLoading ? (
            <p className="text-muted-foreground">{t("adminTracker.loading")}</p>
          ) : existingQ.isError ? (
            // Pusty formularz po nieudanym odczycie zapisałby się jako „brak stanowisk".
            <AdminLoadError
              message={t("adminTracker.positionsLoadFailed")}
              retrying={existingQ.isFetching}
              onRetry={() => void existingQ.refetch()}
            />
          ) : (
            EU_COUNTRIES.map((c) => {
              const row = rowFor(c.code);
              return (
                <div
                  key={c.code}
                  className="grid items-center gap-2 md:grid-cols-[9rem_10rem_1fr_1fr]"
                >
                  <span className="font-medium">{lang === "en" ? c.en : c.pl}</span>
                  <Select value={row.stance} onValueChange={(v) => setRow(c.code, { stance: v })}>
                    <SelectTrigger aria-label={`${c.code} - ${t("adminTracker.stance")}`}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">{t("adminTracker.none")}</SelectItem>
                      {STANCE_META.map((s) => (
                        <SelectItem key={s.key} value={s.key}>
                          {lang === "en" ? s.en : s.pl}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Input
                    value={row.note_pl}
                    maxLength={500}
                    placeholder={t("adminTracker.notePl")}
                    aria-label={`${c.code} - ${t("adminTracker.notePl")}`}
                    onChange={(e) => setRow(c.code, { note_pl: e.target.value })}
                  />
                  <Input
                    value={row.note_en}
                    maxLength={500}
                    placeholder={t("adminTracker.noteEn")}
                    aria-label={`${c.code} - ${t("adminTracker.noteEn")}`}
                    onChange={(e) => setRow(c.code, { note_en: e.target.value })}
                  />
                </div>
              );
            })
          )}
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => setOpen(false)}>
            {t("adminTracker.cancel")}
          </Button>
          <Button disabled={save.isPending || !existingQ.isSuccess} onClick={() => save.mutate()}>
            <Save aria-hidden="true" />
            {t("adminTracker.savePositions")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// Edytor powiązanych aktów: dodaj/usuń skierowaną krawędź do innego dossier
// z typem relacji. Oba dossier muszą należeć do tego samego najemcy (guard DB).
function LinksButton({
  itemId,
  allItems,
  label,
}: {
  itemId: string;
  allItems: PolicyItem[];
  label: string;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language === "en" ? "en" : "pl";
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [targetId, setTargetId] = useState("");
  const [relation, setRelation] = useState<string>("related");

  const linksQ = useQuery({
    queryKey: ["admin", "tracker-links", itemId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("eu_policy_links")
        .select("related_item_id, relation")
        .eq("item_id", itemId);
      if (error) throw error;
      return (data ?? []) as { related_item_id: string; relation: string }[];
    },
    enabled: open,
  });

  const titleOf = (id: string) => {
    const it = allItems.find((i) => i.id === id);
    if (!it) return id;
    return pickLocalized(it, "title", lang);
  };

  const addLink = useMutation({
    mutationFn: async () => {
      if (!targetId) return;
      const { error } = await supabase.from("eu_policy_links").upsert(
        // tenant_id nadpisuje trigger tg_eu_policy_link_pin (BEFORE INSERT/UPDATE)
        // - typ wygenerowany wymaga stringa, więc podajemy placeholder zerowy.
        {
          item_id: itemId,
          related_item_id: targetId,
          relation,
          tenant_id: "00000000-0000-0000-0000-000000000000",
        },
        { onConflict: "item_id,related_item_id" },
      );
      if (error) throw error;
    },
    onSuccess: () => {
      setTargetId("");
      void qc.invalidateQueries({ queryKey: ["admin", "tracker-links", itemId] });
      void qc.invalidateQueries({ queryKey: ["tracker", "links", itemId] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const removeLink = useMutation({
    mutationFn: async (relatedId: string) => {
      const { error } = await supabase
        .from("eu_policy_links")
        .delete()
        .eq("item_id", itemId)
        .eq("related_item_id", relatedId);
      if (error) throw error;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["admin", "tracker-links", itemId] });
      void qc.invalidateQueries({ queryKey: ["tracker", "links", itemId] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  if (!open) {
    return (
      <Button variant="ghost" onClick={() => setOpen(true)}>
        {label}
      </Button>
    );
  }

  const candidates = allItems.filter(
    (i) => i.id !== itemId && !(linksQ.data ?? []).some((l) => l.related_item_id === i.id),
  );

  return (
    <Dialog open onOpenChange={setOpen}>
      <DialogContent className="flex max-h-[85dvh] flex-col">
        <DialogHeader>
          <DialogTitle>{t("adminTracker.relatedFiles")}</DialogTitle>
          <DialogDescription>{t("adminTracker.relatedFilesHint")}</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto">
          {linksQ.isError ? (
            <AdminLoadError
              message={t("adminTracker.linksLoadFailed")}
              retrying={linksQ.isFetching}
              onRetry={() => void linksQ.refetch()}
            />
          ) : null}
          {(linksQ.data ?? []).length > 0 ? (
            <ul className="m-0 list-none divide-y divide-border rounded-md border border-border p-0">
              {(linksQ.data ?? []).map((l) => (
                <li key={l.related_item_id} className="flex items-center gap-2 px-3 py-1.5">
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {t(`adminTracker.relations.${l.relation}`, { defaultValue: l.relation })}
                  </span>
                  <span className="min-w-0 truncate">{titleOf(l.related_item_id)}</span>
                  <Button
                    variant="ghost"
                    className="ml-auto shrink-0 text-destructive"
                    disabled={removeLink.isPending}
                    onClick={() => removeLink.mutate(l.related_item_id)}
                  >
                    {t("adminTracker.remove")}
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
          {linksQ.isSuccess && linksQ.data.length === 0 && (
            <p className="text-muted-foreground">{t("adminTracker.linksYet")}</p>
          )}
          <div className="grid gap-2 border-t border-border/60 pt-3 md:grid-cols-[1fr_10rem]">
            <Select value={targetId} onValueChange={setTargetId}>
              <SelectTrigger aria-label={t("adminTracker.dossier")}>
                <SelectValue placeholder={t("adminTracker.chooseDossier")} />
              </SelectTrigger>
              <SelectContent>
                {candidates.map((i) => (
                  <SelectItem key={i.id} value={i.id}>
                    {pickLocalized(i, "title", lang)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={relation} onValueChange={setRelation}>
              <SelectTrigger aria-label={t("adminTracker.relation")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {POLICY_RELATIONS.map((r) => (
                  <SelectItem key={r} value={r}>
                    {t(`adminTracker.relations.${r}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => setOpen(false)}>
            {t("adminTracker.close")}
          </Button>
          <Button disabled={!targetId || addLink.isPending} onClick={() => addLink.mutate()}>
            <Plus aria-hidden="true" />
            {t("adminTracker.addLink")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// Rozwijany formularz dodania wpisu do osi czasu dossier.
function AddUpdateButton({ itemId, label }: { itemId: string; label: string }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language === "en" ? "en" : "pl";
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [notePl, setNotePl] = useState("");
  const [noteEn, setNoteEn] = useState("");
  const [stageTo, setStageTo] = useState("none");
  const [sourceUrl, setSourceUrl] = useState("");

  const save = useMutation({
    mutationFn: async () => {
      // tenant_id jest ustawiany przez trigger tg_eu_policy_update_applied
      // z dossier - pusty UUID to placeholder, DB nadpisuje w BEFORE INSERT.
      const { error } = await supabase.from("eu_policy_updates").insert({
        tenant_id: "00000000-0000-0000-0000-000000000000",
        item_id: itemId,
        note_pl: notePl.trim(),
        note_en: noteEn.trim(),
        stage_to: stageTo === "none" ? null : stageTo,
        source_url: nullifyEmpty(sourceUrl),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(t("adminTracker.updatePublishedFollowersWereNotified"));
      setNotePl("");
      setNoteEn("");
      setStageTo("none");
      setSourceUrl("");
      setOpen(false);
      // CAŁY prefiks publiczny, nie tylko oś czasu tego dossier. Wpis z etapem
      // przestawia etap dossier TRIGGEREM w bazie, więc nieaktualne są też
      // strona dossier (`["tracker", "item", slug]`), lista i statystyki etapów,
      // a nowy wpis należy do globalnego feedu zmian (`recent-updates`). Z samym
      // kluczem osi publiczna strona pokazywała w tej samej sesji nowy wpis
      // „Rada -> Trilog" nad paskiem postępu wciąż stojącym na Radzie.
      void qc.invalidateQueries({ queryKey: ["tracker"] });
      void qc.invalidateQueries({ queryKey: ["admin", "tracker-items"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  if (!open) {
    return (
      <Button variant="ghost" onClick={() => setOpen(true)}>
        <Plus aria-hidden="true" />
        {label}
      </Button>
    );
  }

  return (
    <Dialog open onOpenChange={setOpen}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("adminTracker.addUpdate")}</DialogTitle>
          <DialogDescription>{t("adminTracker.addUpdateHint")}</DialogDescription>
        </DialogHeader>
        <TextField
          label={t("adminTracker.updateNotePl")}
          multiline
          value={notePl}
          onValueChange={setNotePl}
        />
        <TextField
          label={t("adminTracker.updateNoteEn")}
          multiline
          value={noteEn}
          onValueChange={setNoteEn}
        />
        <ChoiceField
          label={t("adminTracker.stageChangeOptional")}
          value={stageTo}
          onValueChange={setStageTo}
        >
          <SelectItem value="none">{t("adminTracker.stageChange")}</SelectItem>
          {STAGE_LABELS.map((s) => (
            <SelectItem key={s.key} value={s.key}>
              {lang === "pl" ? s.pl : s.en}
            </SelectItem>
          ))}
        </ChoiceField>
        <TextField
          label={t("adminTracker.sourceUrl")}
          value={sourceUrl}
          onValueChange={setSourceUrl}
        />
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => setOpen(false)}>
            {t("adminTracker.cancel")}
          </Button>
          <Button
            disabled={save.isPending || notePl.trim().length < 3 || noteEn.trim().length < 3}
            onClick={() => save.mutate()}
          >
            {t("adminTracker.publish")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
