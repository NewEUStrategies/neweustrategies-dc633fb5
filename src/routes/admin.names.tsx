// Słownik imion - rozszerzony edytor (i18n PL/EN) z polami:
// key, display_name, vocative_pl, instrumental_pl, genitive_pl, dative_pl,
// english_form, gender, is_compound, origin, notes.
// Funkcje: import/eksport CSV (dedupe po `key` z uzupełnianiem brakujących pól),
// nasłuch zmian w czasie rzeczywistym, filtry (gender, origin, search).
//
// CAŁA LOGIKA CSV MIESZKA W `@/lib/admin/namesCsv` - parsowanie, serializacja,
// normalizacja kraju, klasyfikacja duplikatu i budowa ładunków zapisu. Tutaj
// zostało wyłącznie SKLEJENIE: stan Reacta, rozmowa z bazą, komunikaty
// i nasłuch realtime. Powód jest praktyczny: reguły mapowania kolumn są
// funkcjami i sprawdza je tabela `it.each`
// (`src/lib/admin/__tests__/namesCsv.test.ts`), a nie klikanie po tabeli
// podglądu.
import { useEffect, useMemo, useRef, useState } from "react";
import type { Tables } from "@/integrations/supabase/types";
import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { AdminPageHeader } from "@/components/admin/shell/AdminPageHeader";
import { AdminLoadError } from "@/components/admin/molecules/AdminLoadError";
import { ConfirmDialog } from "@/components/admin/ConfirmDialog";
import { adminPageHead } from "@/lib/adminPageHead";
import { usePlatformAdmin } from "@/lib/admin/platformAdmin";
import { assertWritten, writeRejectedMessage } from "@/lib/content/confirmedWrite";
import {
  Trash2,
  Plus,
  Search,
  Download,
  Upload,
  Circle as Radio,
  Loader2,
} from "@/lib/lucide-shim";

import { normalize, type Gender } from "@/lib/greetings/greetings";
import {
  NAME_ORIGIN_COUNTRIES,
  buildNameInsertPayload,
  buildNameMergePatch,
  classifyNameImportRow,
  indexNamesByKey,
  nameRowKey,
  parseNamesCsv,
  planNamesImport,
  resolveCountry,
  serializeNamesCsv,
  type NameImportAction,
  type ParsedNameCsvRow,
} from "@/lib/admin/namesCsv";

export const Route = createFileRoute("/admin/names")({
  head: () =>
    adminPageHead(
      "Słownik imion",
      "Imiona z formami gramatycznymi, płcią i pochodzeniem do powitań i maili.",
    ),
  component: AdminNamesPage,
});
/**
 * Kolumny czytane przez ten kod - WYPROWADZONE z wygenerowanych typów.
 * Ręcznie przepisany kształt wiersza rozjeżdża się z bazą bez żadnego sygnału,
 * bo `as unknown as` kasuje różnicę; `Pick` po `Tables<>` zamienia zmianę
 * kolumny w migracji na błąd kompilacji dokładnie tutaj.
 */
type NameRow = Pick<
  Tables<"name_dictionary">,
  | "id"
  | "name"
  | "name_normalized"
  | "key"
  | "display_name"
  | "gender"
  | "origin_country"
  | "origin"
  | "vocative_pl"
  | "instrumental_pl"
  | "genitive_pl"
  | "dative_pl"
  | "vocative_en"
  | "english_form"
  | "is_compound"
  | "notes"
>;

type RowPatch = Partial<Omit<NameRow, "id">>;

// Jeden literał zamiast konkatenacji - patrz komentarz przy `ITEM_FIELDS`
// w `lib/tracker/queries.ts`: sklejony napis traci typ literalny, a z nim
// weryfikację kolumn przez typowany klient.
const SELECT_COLS =
  "id, name, name_normalized, key, display_name, gender, origin_country, origin, vocative_pl, instrumental_pl, genitive_pl, dative_pl, vocative_en, english_form, is_compound, notes";

/** Pola tekstowe wiersza w kolejności kolumn tabeli. */
const CASE_FIELDS = [
  "vocative_pl",
  "instrumental_pl",
  "genitive_pl",
  "dative_pl",
  "english_form",
] as const;

function AdminNamesPage() {
  const { isSuperAdmin, loading } = useAuth();
  const { i18n } = useTranslation();
  const lang: "pl" | "en" = (i18n.language ?? "pl").startsWith("en") ? "en" : "pl";
  const L = lang === "pl";
  // Słownik jest wspólny dla całej instalacji: super administrator innego
  // najemcy go czyta, ale zapis ma tylko administrator platformy.
  const platformAdmin = usePlatformAdmin();
  const canEdit = platformAdmin === true;

  const [rows, setRows] = useState<NameRow[]>([]);
  const [busy, setBusy] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<NameRow | null>(null);
  const [query, setQuery] = useState("");
  const [filterGender, setFilterGender] = useState<"all" | Gender>("all");
  const [filterCountry, setFilterCountry] = useState<string>("all");
  const [filterCompound, setFilterCompound] = useState<"all" | "yes" | "no">("all");
  const [liveOn, setLiveOn] = useState(false);
  const [importProgress, setImportProgress] = useState<{
    total: number;
    done: number;
    added: number;
    merged: number;
    skipped: number;
    failed: number;
  } | null>(null);
  const [preview, setPreview] = useState<{
    rows: readonly ParsedNameCsvRow[];
    headers: readonly string[];
    actions: readonly NameImportAction[];
    willAdd: number;
    willMerge: number;
    willSkip: number;
  } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [draft, setDraft] = useState({
    name: "",
    gender: "male" as Gender,
    origin_country: "PL",
    vocative_pl: "",
    english_form: "",
  });

  useEffect(() => {
    if (!isSuperAdmin) return;
    void load();
  }, [isSuperAdmin]);

  // Realtime subscription on name_dictionary so multiple admins / bulk imports
  // surface immediately without manual refresh.
  useEffect(() => {
    if (!isSuperAdmin) return;
    const ch = supabase
      .channel("admin-names")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "name_dictionary" },
        (payload) => {
          setLiveOn(true);
          if (payload.eventType === "INSERT") {
            const r = payload.new as NameRow;
            setRows((rs) =>
              rs.some((x) => x.id === r.id)
                ? rs
                : [...rs, r].sort((a, b) =>
                    (a.display_name ?? a.name).localeCompare(b.display_name ?? b.name),
                  ),
            );
          } else if (payload.eventType === "UPDATE") {
            const r = payload.new as NameRow;
            setRows((rs) => rs.map((x) => (x.id === r.id ? { ...x, ...r } : x)));
          } else if (payload.eventType === "DELETE") {
            const r = payload.old as NameRow;
            setRows((rs) => rs.filter((x) => x.id !== r.id));
          }
        },
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") setLiveOn(true);
      });
    return () => {
      void supabase.removeChannel(ch);
    };
  }, [isSuperAdmin]);

  /** Odmowa i duplikat dostają zdanie, resztę mówi baza. */
  const writeErrorText = (error: { message: string; code?: string }): string => {
    if (error.code === "42501") return writeRejectedMessage();
    if (error.code === "23505")
      return L ? "To imię jest już w słowniku." : "This name is already in the dictionary.";
    return error.message;
  };

  const load = async () => {
    setBusy(true);
    setLoadFailed(false);
    const pageSize = 1000;
    const all: NameRow[] = [];
    for (let from = 0; ; from += pageSize) {
      const { data, error } = await supabase
        .from("name_dictionary")
        .select(SELECT_COLS)
        .order("name", { ascending: true })
        .range(from, from + pageSize - 1);
      if (error) {
        setBusy(false);
        setLoadFailed(true);
        return;
      }
      const chunk = (data ?? []) as NameRow[];
      all.push(...chunk);
      if (chunk.length < pageSize) break;
    }
    setBusy(false);
    setRows(all);
  };

  const filtered = useMemo(
    () =>
      rows.filter((r) => {
        if (filterGender !== "all" && r.gender !== filterGender) return false;
        if (filterCountry !== "all" && (r.origin_country ?? r.origin ?? "") !== filterCountry)
          return false;
        if (filterCompound !== "all" && !!r.is_compound !== (filterCompound === "yes"))
          return false;
        if (query.trim() && !r.name_normalized.includes(normalize(query))) return false;
        return true;
      }),
    [rows, filterGender, filterCountry, filterCompound, query],
  );

  const PAGE_SIZE = 100;
  const [page, setPage] = useState(1);
  const [pageChanging, setPageChanging] = useState(false);
  const pageChangeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  useEffect(() => {
    setPage(1);
  }, [query, filterGender, filterCountry, filterCompound]);
  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);
  const pageStart = (page - 1) * PAGE_SIZE;
  const pageRows = filtered.slice(pageStart, pageStart + PAGE_SIZE);

  const goToPage = (next: number | ((p: number) => number)) => {
    setPage((p) => {
      const target = typeof next === "function" ? next(p) : next;
      const clamped = Math.min(totalPages, Math.max(1, target));
      if (clamped === p) return p;
      setPageChanging(true);
      if (pageChangeTimer.current) clearTimeout(pageChangeTimer.current);
      pageChangeTimer.current = setTimeout(() => setPageChanging(false), 320);
      return clamped;
    });
  };
  // Zegar zgaszenia paska postępu importu - ten sam wzorzec co przy stronicowaniu.
  // Bez sprzątania 4-sekundowy timer odpalał `setImportProgress` po odmontowaniu
  // panelu (w suicie: po zamknięciu środowiska testu, `window is not defined`).
  const importProgressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (pageChangeTimer.current) clearTimeout(pageChangeTimer.current);
      if (importProgressTimer.current) clearTimeout(importProgressTimer.current);
    },
    [],
  );

  const addOne = async () => {
    const name = draft.name.trim();
    if (!name) {
      toast.error(L ? "Podaj imię" : "Enter a name");
      return;
    }
    setBusy(true);
    const payload = {
      name,
      name_normalized: normalize(name),
      display_name: name,
      key: normalize(name),
      gender: draft.gender,
      origin_country: draft.origin_country,
      origin: draft.origin_country,
      vocative_pl: draft.vocative_pl.trim() || null,
      english_form: draft.english_form.trim() || null,
      vocative_en: draft.english_form.trim() || null,
    };
    const { error } = await supabase.from("name_dictionary").insert(payload as never);
    setBusy(false);
    if (error) {
      toast.error(writeErrorText(error));
      return;
    }
    setDraft({
      name: "",
      gender: draft.gender,
      origin_country: draft.origin_country,
      vocative_pl: "",
      english_form: "",
    });
    toast.success(L ? "Dodano" : "Added");
    // Nowy wiersz dokłada nasłuch; bez niego trzeba go doczytać.
    if (!liveOn) void load();
  };

  /** `false`, gdy baza nie zmieniła wiersza - wołający cofa wpisaną wartość. */
  const updateRow = async (id: string, patch: RowPatch): Promise<boolean> => {
    const result = await supabase
      .from("name_dictionary")
      .update(patch as never)
      .eq("id", id)
      .select("id");
    try {
      assertWritten(result);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
      return false;
    }
    setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));
    return true;
  };

  const deleteRow = async (id: string) => {
    const result = await supabase.from("name_dictionary").delete().eq("id", id).select("id");
    try {
      assertWritten(result);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
      return;
    }
    setRows((rs) => rs.filter((r) => r.id !== id));
    toast.success(L ? "Usunięto" : "Deleted");
  };

  // Export current (filtered) view as CSV so the user can backup or share.
  const exportCsv = () => {
    const csv = serializeNamesCsv(filtered);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `names-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Parse CSV and stage a preview - the user reviews the field mapping
  // (country resolved to ISO, grammatical cases, gender, compound flag) before
  // we touch the database.
  const onImportFile = async (file: File) => {
    const text = await file.text();
    // Puste `headers` znaczy „ani jednego niepustego wiersza” - patrz
    // `parseNamesCsv`. To jedyny sygnał pustego pliku, jaki ten parser daje.
    const { headers, rows: dataRows } = parseNamesCsv(text);
    if (!headers.length) {
      toast.error(L ? "Pusty plik" : "Empty file");
      return;
    }
    if (!dataRows.length) {
      toast.error(L ? "Brak prawidłowych wierszy" : "No valid rows");
      return;
    }
    const plan = planNamesImport(dataRows, indexNamesByKey(rows));
    setPreview({ rows: dataRows, headers, ...plan });
  };

  // Apply the staged import. Country values are written as canonical ISO codes
  // to both `origin_country` (ISO) and `origin` (kept in sync) so Polish forms
  // ("Polska") match English ("Poland") when we look up existing records.
  const commitImport = async () => {
    if (!preview) return;
    const { rows: dataRows } = preview;
    const byKey = indexNamesByKey(rows);
    const prog = { total: dataRows.length, done: 0, added: 0, merged: 0, skipped: 0, failed: 0 };
    setPreview(null);
    setImportProgress({ ...prog });

    for (const row of dataRows) {
      const existing = byKey.get(row.key);
      if (!existing) {
        const { error } = await supabase
          .from("name_dictionary")
          .insert(buildNameInsertPayload(row) as never);
        if (error) prog.failed += 1;
        else prog.added += 1;
      } else {
        const patch = buildNameMergePatch(existing, row);
        if (Object.keys(patch).length === 0) {
          prog.skipped += 1;
        } else {
          const { data, error } = await supabase
            .from("name_dictionary")
            .update(patch as never)
            .eq("id", existing.id)
            .select("id");
          if (error || !data?.length) prog.failed += 1;
          else prog.merged += 1;
        }
      }
      prog.done += 1;
      setImportProgress({ ...prog });
    }
    const summary = L
      ? `Import: dodano ${prog.added}, uzupełniono ${prog.merged}, pominięto ${prog.skipped}`
      : `Import: added ${prog.added}, merged ${prog.merged}, skipped ${prog.skipped}`;
    // Odrzucenie przez bazę to nie „pominięto, bo nic nowego" - osobna liczba i błąd.
    if (prog.failed > 0) {
      toast.error(`${summary}, ${L ? "odrzucono" : "rejected"} ${prog.failed}`);
    } else {
      toast.success(summary);
    }
    if (!liveOn && prog.added + prog.merged > 0) void load();
    if (importProgressTimer.current) clearTimeout(importProgressTimer.current);
    importProgressTimer.current = setTimeout(() => setImportProgress(null), 4000);
  };

  const genderLabels: Record<Gender, string> = {
    male: L ? "Męskie" : "Male",
    female: L ? "Żeńskie" : "Female",
    neutral: L ? "Neutralne" : "Neutral",
  };
  const genderOptions = (["male", "female", "neutral"] as const).map((g) => (
    <SelectItem key={g} value={g}>
      {genderLabels[g]}
    </SelectItem>
  ));
  const countryOptions = NAME_ORIGIN_COUNTRIES.map((c) => (
    <SelectItem key={c.code} value={c.code}>
      {L ? c.pl : c.en}
    </SelectItem>
  ));
  const countryLabel = (code: string): string => {
    const country = NAME_ORIGIN_COUNTRIES.find((c) => c.code === code);
    return country ? (L ? country.pl : country.en) : code;
  };
  const caseLabels: Record<(typeof CASE_FIELDS)[number], string> = {
    vocative_pl: L ? "Wołacz" : "Vocative",
    instrumental_pl: L ? "Narzędnik" : "Instrumental",
    genitive_pl: L ? "Dopełniacz" : "Genitive",
    dative_pl: L ? "Celownik" : "Dative",
    english_form: L ? "Forma EN" : "English",
  };

  if (loading) return null;
  if (!isSuperAdmin) return <Navigate to="/admin" />;

  return (
    <div className="space-y-4">
      <AdminPageHeader
        className="mb-0"
        title={L ? "Słownik imion" : "Name dictionary"}
        description={
          L
            ? "Imiona z formami gramatycznymi (wołacz, narzędnik, dopełniacz, celownik), płeć i pochodzenie. Z niego korzystają powitania na stronie i w mailach."
            : "Names with grammatical cases (vocative, instrumental, genitive, dative), gender and origin. Greetings on the site and in emails use it."
        }
        meta={
          <>
            <Badge variant="secondary">{rows.length}</Badge>
            <Badge
              variant="outline"
              className="gap-1"
              title={
                liveOn
                  ? L
                    ? "Zmiany innych administratorów pojawiają się same."
                    : "Changes made by other administrators appear on their own."
                  : L
                    ? "Bez odświeżania na żywo - zmiany innych zobaczysz po ponownym wejściu."
                    : "No live updates - you will see changes by others after reopening."
              }
            >
              <Radio className={`size-3 ${liveOn ? "text-success" : ""}`} />
              {liveOn ? "Live" : "Offline"}
            </Badge>
          </>
        }
        actions={
          <>
            <Button variant="outline" onClick={exportCsv} disabled={filtered.length === 0}>
              <Download />
              {L ? "Eksport CSV" : "Export CSV"}
            </Button>
            {canEdit ? (
              <>
                <Button variant="outline" onClick={() => fileRef.current?.click()}>
                  <Upload />
                  Import CSV
                </Button>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  aria-label={L ? "Plik CSV z imionami" : "CSV file with names"}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void onImportFile(f);
                    e.target.value = "";
                  }}
                />
              </>
            ) : null}
          </>
        }
      />

      {platformAdmin === false ? (
        <p role="note" className="text-muted-foreground">
          {L
            ? "Ten słownik jest wspólny dla wszystkich organizacji na platformie, więc zmienia go tylko administrator platformy. Możesz go przeglądać i wyeksportować."
            : "This dictionary is shared by every organization on the platform, so only the platform administrator can change it. You can view and export it."}
        </p>
      ) : null}

      {importProgress && (
        <div className="rounded-lg border border-border bg-card">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <span>{L ? "Import w toku" : "Import in progress"}</span>
            <span className="tabular-nums text-muted-foreground">
              {importProgress.done}/{importProgress.total} · +{importProgress.added} · ~
              {importProgress.merged} · ×{importProgress.skipped + importProgress.failed}
            </span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full bg-primary transition-[width] duration-200"
              style={{
                width: `${Math.round((importProgress.done / Math.max(1, importProgress.total)) * 100)}%`,
              }}
            />
          </div>
        </div>
      )}

      {/* Preview before commit */}
      <Dialog
        open={!!preview}
        onOpenChange={(o) => {
          if (!o) setPreview(null);
        }}
      >
        <DialogContent className="max-w-5xl">
          <DialogHeader>
            <DialogTitle>{L ? "Podgląd importu CSV" : "CSV import preview"}</DialogTitle>
            <DialogDescription>
              {L
                ? "Sprawdź zmapowane pola (wołacz, narzędnik, dopełniacz, celownik, złożone, kraj/język). Kraje są zapisywane jako kanoniczny kod ISO."
                : "Review mapped fields (vocative, instrumental, genitive, dative, compound, country/language). Countries are stored as canonical ISO codes."}
            </DialogDescription>
          </DialogHeader>
          {preview && (
            <>
              <div className="flex items-center gap-2 text-sm flex-wrap">
                <Badge variant="default">
                  {L ? "Dodawane" : "To add"}: {preview.willAdd}
                </Badge>
                <Badge variant="secondary">
                  {L ? "Scalane" : "To merge"}: {preview.willMerge}
                </Badge>
                <Badge variant="outline">
                  {L ? "Pomijane" : "To skip"}: {preview.willSkip}
                </Badge>
                <span className="text-muted-foreground ml-auto">
                  {L ? "Łącznie wierszy" : "Total rows"}: {preview.rows.length}
                </span>
              </div>
              <div className="text-xs text-muted-foreground">
                {L ? "Wykryte nagłówki" : "Detected headers"}: {preview.headers.join(", ")}
              </div>
              <div className="max-h-[55vh] overflow-auto rounded-md border border-border">
                <table className="w-full text-xs">
                  <thead className="bg-muted sticky top-0">
                    <tr className="text-left">
                      <th className="p-2">{L ? "Imię" : "Name"}</th>
                      <th className="p-2">{L ? "Płeć" : "Gender"}</th>
                      <th className="p-2">{L ? "Kraj (ISO)" : "Country (ISO)"}</th>
                      <th className="p-2">{L ? "Wołacz" : "Vocative"}</th>
                      <th className="p-2">{L ? "Narzędnik" : "Instrumental"}</th>
                      <th className="p-2">{L ? "Dopełniacz" : "Genitive"}</th>
                      <th className="p-2">{L ? "Celownik" : "Dative"}</th>
                      <th className="p-2">EN</th>
                      <th className="p-2">{L ? "Złożone" : "Compound"}</th>
                      <th className="p-2">{L ? "Akcja" : "Action"}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.rows.slice(0, 200).map((r, i) => {
                      const c = resolveCountry(r.origin);
                      const label = c ? `${c.code} · ${L ? c.pl : c.en}` : (r.origin ?? "-");
                      // `find`, nie indeks po kluczu: przy duplikacie klucza
                      // W BAZIE podgląd porównuje się z wierszem PIERWSZYM.
                      const existing = rows.find((x) => nameRowKey(x) === r.key);
                      const decision = classifyNameImportRow(existing, r);
                      const action =
                        decision === "add"
                          ? L
                            ? "Dodaj"
                            : "Add"
                          : decision === "merge"
                            ? L
                              ? "Scal"
                              : "Merge"
                            : L
                              ? "Pomiń"
                              : "Skip";
                      return (
                        <tr key={i} className="border-t">
                          <td className="p-2 font-medium">{r.display_name}</td>
                          <td className="p-2">{genderLabels[r.gender]}</td>
                          <td className="p-2">{label}</td>
                          <td className="p-2">{r.vocative_pl ?? "-"}</td>
                          <td className="p-2">{r.instrumental_pl ?? "-"}</td>
                          <td className="p-2">{r.genitive_pl ?? "-"}</td>
                          <td className="p-2">{r.dative_pl ?? "-"}</td>
                          <td className="p-2">{r.english_form ?? "-"}</td>
                          <td className="p-2">{r.is_compound ? (L ? "tak" : "yes") : "-"}</td>
                          <td className="p-2">
                            <Badge
                              variant={
                                decision === "add"
                                  ? "default"
                                  : decision === "merge"
                                    ? "secondary"
                                    : "outline"
                              }
                            >
                              {action}
                            </Badge>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {preview.rows.length > 200 && (
                  <div className="p-2 text-center text-xs text-muted-foreground">
                    {L
                      ? `... i ${preview.rows.length - 200} więcej`
                      : `... and ${preview.rows.length - 200} more`}
                  </div>
                )}
              </div>
            </>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setPreview(null)}>
              {L ? "Anuluj" : "Cancel"}
            </Button>
            <Button onClick={() => void commitImport()}>
              {L ? "Zatwierdź import" : "Confirm import"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {canEdit ? (
        <form
          className="rounded-lg border border-border bg-card"
          onSubmit={(e) => {
            e.preventDefault();
            void addOne();
          }}
        >
          <h2 className="mb-3 mt-0">{L ? "Dodaj imię" : "Add a name"}</h2>
          <div className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr_1fr_auto]">
            <div className="space-y-1.5">
              <Label htmlFor="name-new">{L ? "Imię" : "Name"}</Label>
              <Input
                id="name-new"
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                placeholder={L ? "np. Aleksander" : "e.g. Alexander"}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="name-new-gender">{L ? "Płeć" : "Gender"}</Label>
              <Select
                value={draft.gender}
                onValueChange={(v) => setDraft({ ...draft, gender: v as Gender })}
              >
                <SelectTrigger id="name-new-gender">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>{genderOptions}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="name-new-country">{L ? "Kraj" : "Country"}</Label>
              <Select
                value={draft.origin_country}
                onValueChange={(v) => setDraft({ ...draft, origin_country: v })}
              >
                <SelectTrigger id="name-new-country">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>{countryOptions}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="name-new-vocative">{L ? "Wołacz PL" : "Vocative PL"}</Label>
              <Input
                id="name-new-vocative"
                value={draft.vocative_pl}
                onChange={(e) => setDraft({ ...draft, vocative_pl: e.target.value })}
                placeholder={L ? "Aleksandrze" : "-"}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="name-new-english">{L ? "Forma EN" : "English form"}</Label>
              <Input
                id="name-new-english"
                value={draft.english_form}
                onChange={(e) => setDraft({ ...draft, english_form: e.target.value })}
                placeholder="Alexander"
              />
            </div>
            <Button type="submit" disabled={busy}>
              <Plus />
              {L ? "Dodaj" : "Add"}
            </Button>
          </div>
        </form>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={L ? "Szukaj imienia" : "Search names"}
            aria-label={L ? "Szukaj imienia" : "Search names"}
            className="icon-input"
          />
        </div>
        <Select value={filterGender} onValueChange={(v) => setFilterGender(v as "all" | Gender)}>
          <SelectTrigger className="w-full sm:w-44" aria-label={L ? "Płeć" : "Gender"}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{L ? "Wszystkie płcie" : "All genders"}</SelectItem>
            {genderOptions}
          </SelectContent>
        </Select>
        <Select value={filterCountry} onValueChange={setFilterCountry}>
          <SelectTrigger className="w-full sm:w-44" aria-label={L ? "Kraj" : "Country"}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{L ? "Wszystkie kraje" : "All countries"}</SelectItem>
            {countryOptions}
          </SelectContent>
        </Select>
        <Select
          value={filterCompound}
          onValueChange={(v) => setFilterCompound(v as "all" | "yes" | "no")}
        >
          <SelectTrigger className="w-full sm:w-44" aria-label={L ? "Złożone" : "Compound"}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{L ? "Wszystkie (złożone)" : "All (compound)"}</SelectItem>
            <SelectItem value="yes">{L ? "Złożone" : "Compound"}</SelectItem>
            <SelectItem value="no">{L ? "Pojedyncze" : "Single"}</SelectItem>
          </SelectContent>
        </Select>
        <span className="text-xs text-muted-foreground sm:ml-auto">
          {L ? "Wyświetlono" : "Showing"}:{" "}
          <strong>
            {filtered.length === 0 ? 0 : pageStart + 1}-
            {Math.min(pageStart + PAGE_SIZE, filtered.length)}
          </strong>{" "}
          {L ? "z" : "of"} <strong>{filtered.length}</strong>
          {filtered.length !== rows.length && (
            <>
              {" "}
              ({L ? "łącznie" : "total"} {rows.length})
            </>
          )}
        </span>
      </div>

      <div className="relative overflow-x-auto rounded-md border border-border bg-card">
        {pageChanging && (
          <div
            className="absolute inset-0 z-10 flex items-center justify-center bg-background/60"
            role="status"
            aria-live="polite"
          >
            <span className="flex items-center gap-2 text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin" />
              {L ? "Ładowanie strony…" : "Loading page…"}
            </span>
          </div>
        )}
        <table className="w-full">
          <thead className="bg-muted/40 text-xs text-muted-foreground">
            <tr>
              <th className="px-2 py-2 text-left font-medium">{L ? "Imię" : "Name"}</th>
              <th className="px-2 py-2 text-left font-medium">{L ? "Płeć" : "Gender"}</th>
              <th className="px-2 py-2 text-left font-medium">{L ? "Kraj" : "Country"}</th>
              {CASE_FIELDS.map((field) => (
                <th key={field} className="px-2 py-2 text-left font-medium">
                  {caseLabels[field]}
                </th>
              ))}
              <th className="px-2 py-2 text-center font-medium">{L ? "Złożone" : "Compound"}</th>
              {canEdit ? (
                <th className="w-12 px-2 py-2">
                  <span className="sr-only">{L ? "Usuń" : "Delete"}</span>
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {pageRows.map((r) => {
              const shownName = r.display_name ?? r.name;
              const country = r.origin_country ?? r.origin ?? "OTHER";
              return (
                <tr key={r.id} className="border-t border-border hover:bg-muted/20">
                  <td className="whitespace-nowrap px-2 py-1.5 font-medium">
                    <div>{shownName}</div>
                    <div className="font-mono text-[11px] font-normal text-muted-foreground">
                      {r.key ?? r.name_normalized}
                    </div>
                  </td>
                  <td className="px-2 py-1.5">
                    {canEdit ? (
                      <Select
                        value={r.gender}
                        onValueChange={(v) => void updateRow(r.id, { gender: v as Gender })}
                      >
                        <SelectTrigger
                          className="w-[120px]"
                          aria-label={`${L ? "Płeć" : "Gender"}: ${shownName}`}
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>{genderOptions}</SelectContent>
                      </Select>
                    ) : (
                      genderLabels[r.gender as Gender]
                    )}
                  </td>
                  <td className="px-2 py-1.5">
                    {canEdit ? (
                      <Select
                        value={country}
                        onValueChange={(v) =>
                          void updateRow(r.id, { origin_country: v, origin: v })
                        }
                      >
                        <SelectTrigger
                          className="w-[140px]"
                          aria-label={`${L ? "Kraj" : "Country"}: ${shownName}`}
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>{countryOptions}</SelectContent>
                      </Select>
                    ) : (
                      countryLabel(country)
                    )}
                  </td>
                  {CASE_FIELDS.map((field) => (
                    <td key={field} className="px-2 py-1.5">
                      {" "}
                      {canEdit ? (
                        <Input
                          defaultValue={r[field] ?? ""}
                          className="min-w-[120px]"
                          aria-label={`${caseLabels[field]}: ${shownName}`}
                          onBlur={(e) => {
                            const input = e.target;
                            const v = input.value.trim();
                            if (v === (r[field] ?? "")) return;
                            const patch: RowPatch = { [field]: v || null } as RowPatch;
                            if (field === "english_form") patch.vocative_en = v || null;
                            void updateRow(r.id, patch).then((saved) => {
                              // Pole nie może pokazywać wartości, której nie ma w bazie.
                              if (!saved) input.value = r[field] ?? "";
                            });
                          }}
                        />
                      ) : (
                        (r[field] ?? "-")
                      )}
                    </td>
                  ))}
                  <td className="px-2 py-1.5 text-center">
                    {canEdit ? (
                      <input
                        type="checkbox"
                        checked={!!r.is_compound}
                        onChange={(e) => void updateRow(r.id, { is_compound: e.target.checked })}
                        className="size-4 accent-primary"
                        aria-label={`${L ? "Imię złożone" : "Compound name"}: ${shownName}`}
                      />
                    ) : r.is_compound ? (
                      L ? (
                        "tak"
                      ) : (
                        "yes"
                      )
                    ) : (
                      "-"
                    )}
                  </td>
                  {canEdit ? (
                    <td className="px-2 py-1.5 text-right">
                      <Button
                        size="icon"
                        variant="ghost"
                        className="hover:text-destructive"
                        onClick={() => setPendingDelete(r)}
                        title={L ? "Usuń" : "Delete"}
                        aria-label={`${L ? "Usuń" : "Delete"}: ${shownName}`}
                      >
                        <Trash2 />
                      </Button>
                    </td>
                  ) : null}
                </tr>
              );
            })}
            {!loadFailed && filtered.length === 0 && (
              <tr>
                <td colSpan={10} className="p-8 text-center text-muted-foreground">
                  {busy
                    ? L
                      ? "Wczytywanie…"
                      : "Loading…"
                    : rows.length === 0
                      ? L
                        ? "Słownik jest pusty."
                        : "The dictionary is empty."
                      : L
                        ? "Brak wyników"
                        : "No results"}
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {loadFailed ? (
          <AdminLoadError
            className="border-t border-border"
            message={
              L
                ? "Nie udało się wczytać słownika imion."
                : "The name dictionary could not be loaded."
            }
            retrying={busy}
            onRetry={() => void load()}
          />
        ) : null}
      </div>

      <ConfirmDialog
        state={
          pendingDelete
            ? {
                title: L ? "Usunąć imię?" : "Delete this name?",
                description: L
                  ? `Imię „${pendingDelete.display_name ?? pendingDelete.name}” zniknie ze słownika wszystkich organizacji. Tego nie da się cofnąć.`
                  : `The name "${pendingDelete.display_name ?? pendingDelete.name}" will disappear from the dictionary of every organization. This cannot be undone.`,
                confirmLabel: L ? "Usuń" : "Delete",
                cancelLabel: L ? "Zostaw" : "Keep",
                destructive: true,
                onConfirm: () => deleteRow(pendingDelete.id),
              }
            : null
        }
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
      />

      {totalPages > 1 && (
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="text-xs text-muted-foreground flex items-center gap-2">
            {L ? "Strona" : "Page"} <strong>{page}</strong> {L ? "z" : "of"}{" "}
            <strong>{totalPages}</strong>
            {pageChanging && <Loader2 className="size-3 animate-spin" aria-hidden />}
          </div>
          <div className="flex items-center gap-1">
            <Button
              variant="outline"
              onClick={() => goToPage(1)}
              disabled={page === 1 || pageChanging}
            >
              <span aria-hidden="true">«</span>
              <span className="sr-only">{L ? "Pierwsza" : "First"}</span>
            </Button>
            <Button
              variant="outline"
              onClick={() => goToPage((p) => p - 1)}
              disabled={page === 1 || pageChanging}
            >
              {L ? "Poprzednia" : "Previous"}
            </Button>
            <Button
              variant="outline"
              onClick={() => goToPage((p) => p + 1)}
              disabled={page === totalPages || pageChanging}
            >
              {L ? "Następna" : "Next"}
            </Button>
            <Button
              variant="outline"
              onClick={() => goToPage(totalPages)}
              disabled={page === totalPages || pageChanging}
            >
              <span aria-hidden="true">»</span>
              <span className="sr-only">{L ? "Ostatnia" : "Last"}</span>
            </Button>
          </div>
        </div>
      )}

      <p className="text-xs text-muted-foreground">
        {L
          ? "Format CSV: key, display_name, vocative, instrumental, genitive, dative, english_form, gender (male/female/neutral), is_compound (true/false), origin, notes. Duplikaty po `key` są pomijane - chyba że wnoszą nowe wartości w pustych kolumnach (wtedy są scalane)."
          : "CSV format: key, display_name, vocative, instrumental, genitive, dative, english_form, gender (male/female/neutral), is_compound (true/false), origin, notes. Duplicates by `key` are skipped - unless they fill previously empty columns (then merged)."}
      </p>
    </div>
  );
}
