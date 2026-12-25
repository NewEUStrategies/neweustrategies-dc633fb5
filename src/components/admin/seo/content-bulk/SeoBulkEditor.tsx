// Organizm: edycja tytułów i opisów SEO wielu treści naraz (`/admin/seo/content`).
//
// Zmiany trzyma TRASA, nie ten komponent: wyjście z trybu edycji ani zmiana
// filtra nie może skasować niezapisanej pracy. Tu mieszka to, co robi się ze
// zmianami - pisanie, CSV i zapis.
//
// ZAPIS idzie porcjami (`SEO_BULK_BATCH`), a każda pozycja ma własny wynik:
// zapisane znikają ze zmian od razu, odrzucone zostają przy wierszu z powodem.
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { AdminFilterChips } from "@/components/admin/molecules/AdminFilterChips";
import { TermHelp } from "@/components/admin/seo/atoms/TermHelp";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/lib/appDialogs";
import { bulkUpdateSeo } from "@/lib/content.functions";
import { downloadTextFile } from "@/lib/files/downloadBlob";
// `admin.seo.field.*` (ostrzeżenia pól) mieszka w nakładce edytorów.
import { ensureI18n as ensureFieldI18n } from "@/lib/i18n-admin-extras";
import { ensureI18n } from "@/lib/i18n-admin-seo-bulk";
import { Download, Upload, X } from "@/lib/lucide-shim";
import { invalidateSeoCaches } from "@/lib/seo/invalidate";
import type { SeoImport } from "@/lib/seo/seoBulkCsv";
import {
  applySeoResults,
  dropSeoChange,
  editSeoField,
  mergeSavedRows,
  NO_CHANGES,
  rebaseSeoChanges,
  seoBulkBatches,
  seoBulkKey,
  settleSeoChange,
  type SeoBulkChanges,
  type SeoBulkField,
  type SeoBulkItem,
  type SeoBulkLang,
} from "@/lib/seo/seoBulkEdit";
import { seoContentQueryKey, type SeoContentPage } from "@/lib/seo/seoContentQuery";
import type { SeoSettings } from "@/lib/seo/settings";
import { useStaticHomepage } from "@/lib/seo/useStaticHomepage";
import { toastError } from "@/lib/toastError";
import { SeoBulkRow } from "./SeoBulkRow";

const LANGS = [
  { id: "pl", label: "PL" },
  { id: "en", label: "EN" },
] as const;

/** Numery wierszy pliku w jednej linii; przy długiej liście pierwsze dziesięć. */
const lineList = (lines: readonly number[]) =>
  [...new Set(lines)].slice(0, 10).join(", ") + (new Set(lines).size > 10 ? "…" : "");

export interface SeoBulkEditorProps {
  tenantId: string;
  settings: SeoSettings;
  /** Wiersze bieżącej strony listy. */
  items: readonly SeoBulkItem[];
  /** Wszystkie wiersze po filtrach - zakres eksportu. */
  filtered: readonly SeoBulkItem[];
  /** Wszystkie treści - do nich dopasowuje się wczytany plik. */
  all: readonly SeoBulkItem[];
  changes: SeoBulkChanges;
  onChanges: (update: (current: SeoBulkChanges) => SeoBulkChanges) => void;
  /**
   * Trwa zapis albo wczytywanie pliku. Stan trzyma trasa, żeby na ten czas
   * zablokować wyjście z edycji: powrót w trakcie zapisu pozwalałby wysłać te
   * same zmiany drugi raz.
   */
  busy: boolean;
  onBusy: (busy: boolean) => void;
  /** Bieżące filtry: wiersz pisany w tym widoku nie znika z listy. */
  view: string;
  onlyChanged: boolean;
  onOnlyChanged: (next: boolean) => void;
  /** Komunikat pustej listy. */
  empty: ReactNode;
  /** Stronicowanie listy. */
  footer: ReactNode;
}

export default function SeoBulkEditor({
  tenantId,
  settings,
  items,
  filtered,
  all,
  changes,
  onChanges,
  busy,
  onBusy,
  view,
  onlyChanged,
  onOnlyChanged,
  empty,
  footer,
}: SeoBulkEditorProps) {
  ensureFieldI18n();
  ensureI18n();
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const router = useRouter();
  const save = useServerFn(bulkUpdateSeo);
  const { staticHomepage } = useStaticHomepage(tenantId);
  const homepageId = staticHomepage.data?.id ?? null;
  const [lang, setLang] = useState<SeoBulkLang>("pl");
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [imported, setImported] = useState<(SeoImport & { file: string }) | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  // Trasy publiczne odświeżamy przy wyjściu, jak edytory: `router.invalidate()`
  // w trakcie pracy przerysowałoby cały ekran.
  const savedAny = useRef(false);
  useEffect(
    () => () => {
      if (savedAny.current) invalidateSeoCaches(qc, router);
    },
    [qc, router],
  );

  const edit = useCallback(
    (item: SeoBulkItem, field: SeoBulkField, value: string | null) =>
      onChanges((current) => editSeoField(current, item, field, value, view)),
    [onChanges, view],
  );
  const settle = useCallback(
    (item: SeoBulkItem) => onChanges((current) => settleSeoChange(current, item)),
    [onChanges],
  );
  const drop = useCallback(
    (item: SeoBulkItem) => onChanges((current) => dropSeoChange(current, item)),
    [onChanges],
  );
  const useMine = useCallback(
    (item: SeoBulkItem) => onChanges((current) => rebaseSeoChanges(current, [item])),
    [onChanges],
  );

  const exportCsv = async () => {
    const [{ seoBulkToCsv }, { csvFileNameFor }] = await Promise.all([
      import("@/lib/seo/seoBulkCsv"),
      import("@/lib/csv/formatCsv"),
    ]);
    // Polski Excel dzieli kolumny średnikiem, angielski przecinkiem.
    const delimiter = i18n.language.startsWith("en") ? "," : ";";
    downloadTextFile(
      seoBulkToCsv(filtered, all, { homepageId, delimiter }),
      csvFileNameFor("seo", new Date().toISOString()),
      "text/csv;charset=utf-8",
      true,
    );
  };

  const importCsv = async (file: File) => {
    onBusy(true);
    try {
      const [{ readSeoBulkCsv }, { decodeTextBytes }] = await Promise.all([
        import("@/lib/seo/seoBulkCsv"),
        import("@/lib/files/decodeText"),
      ]);
      const { text } = decodeTextBytes(new Uint8Array(await file.arrayBuffer()));
      const result = readSeoBulkCsv(text, all, changes);
      if (!result) {
        toast.error(t("adminSeoBulk.importWrongFile"));
        return;
      }
      onChanges(() => result.changes);
      setImported({ ...result, file: file.name });
      if (result.changed > 0) onOnlyChanged(true);
    } catch (error) {
      toastError(error, "load");
    } finally {
      onBusy(false);
    }
  };

  const batches = seoBulkBatches(changes);
  const total = batches.reduce((sum, batch) => sum + batch.length, 0);

  const saveAll = async () => {
    onBusy(true);
    let done = 0;
    let saved = 0;
    try {
      for (const batch of batches) {
        setProgress({ done, total });
        const { results } = await save({ data: { items: batch } });
        done += batch.length;
        saved += results.filter((result) => result.status === "saved").length;
        savedAny.current ||= saved > 0;
        for (const table of ["posts", "pages"] as const) {
          qc.setQueryData<SeoContentPage>(
            seoContentQueryKey(table, tenantId),
            (old) =>
              old && {
                ...old,
                rows: mergeSavedRows(table === "posts" ? "post" : "page", old.rows, batch, results),
              },
          );
        }
        onChanges((current) => applySeoResults(current, results));
      }
      if (saved === total) toast.success(t("adminSeoBulk.saved", { n: saved }));
      else toast.warning(t("adminSeoBulk.savedPartly", { saved, total }));
    } catch (error) {
      // Porcje przed awarią są zapisane, reszta zostaje w zmianach.
      toastError(error, "save");
    } finally {
      setProgress(null);
      onBusy(false);
      if (done > 0) {
        invalidateSeoCaches(qc);
        // Edytory otworzą się na nowej wersji, a nie z fałszywym konfliktem.
        for (const key of ["admin-posts", "admin-pages", "post-by-slug", "page-by-slug"]) {
          void qc.invalidateQueries({ queryKey: [key] });
        }
      }
    }
  };

  const discardAll = async () => {
    const ok = await confirmDialog({
      title: t("adminSeoBulk.discardTitle"),
      description: t("adminSeoBulk.discardBody", { n: changes.size }),
      confirmLabel: t("adminSeoBulk.discard"),
      destructive: true,
    });
    if (!ok) return;
    onChanges(() => NO_CHANGES);
    setImported(null);
  };

  // Tylko konflikty Z PLIKU, których redaktor jeszcze nie rozstrzygnął: „użyj
  // wersji z pliku" nie może przy okazji przepchnąć konfliktu z ręcznej edycji.
  const staleKeys = new Set(
    imported?.stale.filter((key) => changes.get(key)?.problem === "conflict"),
  );

  return (
    <div className="space-y-4 motion-safe:animate-in motion-safe:fade-in-0 duration-300">
      <div className="flex flex-wrap items-center gap-2">
        <AdminFilterChips
          label={t("adminSeoBulk.language")}
          options={LANGS}
          value={lang}
          onChange={setLang}
        />
        <Button type="button" variant="outline" onClick={() => void exportCsv()}>
          <Download aria-hidden="true" />
          {t("adminSeoBulk.exportCsv")}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => fileInput.current?.click()}
        >
          <Upload aria-hidden="true" />
          {t("adminSeoBulk.importCsv")}
        </Button>
        <input
          ref={fileInput}
          type="file"
          accept=".csv,text/csv"
          className="hidden"
          aria-label={t("adminSeoBulk.importCsv")}
          onChange={(event) => {
            const file = event.target.files?.[0];
            // Ten sam plik po poprawce ma dać się wybrać jeszcze raz.
            event.target.value = "";
            if (file) void importCsv(file);
          }}
        />
        <TermHelp term={t("adminSeoBulk.csvTerm")} text={t("adminSeoBulk.csvHelp")} />
      </div>

      {imported ? (
        <div
          role="status"
          className="flex items-start gap-2 rounded-lg border border-border bg-muted/30 p-3 text-xs motion-safe:animate-in motion-safe:fade-in-0 duration-300"
        >
          <div className="min-w-0 flex-1 space-y-1">
            <p className="break-words font-medium">
              {t("adminSeoBulk.importDone", { file: imported.file })}
            </p>
            <p>
              {t("adminSeoBulk.importChanged", { n: imported.changed })}
              {" · "}
              {t("adminSeoBulk.importUnchanged", { n: imported.unchanged })}
            </p>
            {imported.unknown.length > 0 ? (
              <p>{t("adminSeoBulk.importUnknown", { lines: lineList(imported.unknown) })}</p>
            ) : null}
            {imported.tooLong.length > 0 ? (
              <p>
                {t("adminSeoBulk.importTooLong", {
                  lines: lineList(imported.tooLong.map(({ line }) => line)),
                })}
              </p>
            ) : null}
            {staleKeys.size > 0 ? (
              <>
                <p>{t("adminSeoBulk.importStale", { n: staleKeys.size })}</p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    onChanges((current) =>
                      rebaseSeoChanges(
                        current,
                        all.filter(({ kind, row }) =>
                          staleKeys.has(seoBulkKey({ kind, id: row.id })),
                        ),
                      ),
                    )
                  }
                >
                  {t("adminSeoBulk.importUseFile")}
                </Button>
              </>
            ) : null}
          </div>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label={t("adminSeoBulk.importClose")}
            onClick={() => setImported(null)}
          >
            <X aria-hidden="true" />
          </Button>
        </div>
      ) : null}

      <div className="rounded-md border border-border bg-card">
        <fieldset disabled={busy} className="min-w-0">
          {items.length > 0 ? (
            <ul className="divide-y divide-border">
              {items.map((item) => {
                const key = seoBulkKey({ kind: item.kind, id: item.row.id });
                return (
                  <SeoBulkRow
                    key={key}
                    item={item}
                    change={changes.get(key)}
                    lang={lang}
                    settings={settings}
                    homepage={item.kind === "page" && item.row.id === homepageId}
                    onEdit={edit}
                    onSettle={settle}
                    onDrop={drop}
                    onUseMine={useMine}
                  />
                );
              })}
            </ul>
          ) : (
            <p className="p-6 text-center text-xs text-muted-foreground">{empty}</p>
          )}
        </fieldset>
        {footer}
      </div>

      {changes.size > 0 ? (
        <div className="sticky bottom-0 z-20 flex flex-wrap items-center gap-2 rounded-md border border-border bg-card/95 px-4 py-3 backdrop-blur motion-safe:animate-in motion-safe:fade-in-0 duration-300">
          <p role="status" className="mr-auto text-sm font-medium tabular-nums">
            {progress
              ? t("adminSeoBulk.saving", progress)
              : t("adminSeoBulk.changes", { n: changes.size })}
          </p>
          <Button
            type="button"
            variant="outline"
            aria-pressed={onlyChanged}
            onClick={() => onOnlyChanged(!onlyChanged)}
          >
            {t("adminSeoBulk.onlyChanged")}
          </Button>
          <Button type="button" variant="outline" disabled={busy} onClick={() => void discardAll()}>
            {t("adminSeoBulk.discard")}
          </Button>
          <Button type="button" disabled={busy || total === 0} onClick={() => void saveAll()}>
            {t("adminSeoBulk.save")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
