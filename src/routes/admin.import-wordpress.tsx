import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AdminPageHeader } from "@/components/admin/shell/AdminPageHeader";
import { adminPageHead } from "@/lib/adminPageHead";
import { errorMessageOf } from "@/lib/errors/errorMessage";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Loader2, ArrowLeft, AlertTriangle, Check, X } from "@/lib/lucide-shim";
import { Download } from "lucide-react";
import {
  listWpComSites,
  previewWpComPosts,
  createWpImportJob,
  runWpImportJob,
  getWpImportJob,
  cancelWpImportJob,
} from "@/lib/wordpress-import.functions";

export const Route = createFileRoute("/admin/import-wordpress")({
  component: ImportWordpressPage,
  head: () =>
    adminPageHead("Import z WordPress.com", "Pobieranie wpisów i mediów z WordPress.com."),
});

interface SiteOption {
  id: number;
  name: string;
  url: string;
}
interface PreviewPost {
  id: number;
  slug: string;
  title: string;
  excerpt: string;
  date: string;
  status: string;
  url: string;
  featured_image: string | null;
}

interface LogEntry {
  ts: string;
  level: "info" | "warn" | "error";
  msg: string;
  wp_id?: number;
}

type PostStatusFilter = "publish" | "draft" | "any";
type PostTypeFilter = "post" | "page" | "any";
type TargetLanguage = "pl" | "en";

/**
 * WEJŚCIE PODGLĄDU/IMPORTU JEST ARGUMENTEM MUTACJI, NIE DOMKNIĘCIEM.
 *
 * `useMutation` z React Query wstawia świeże opcje - a więc i świeże domknięcie
 * `mutationFn` - w EFEKCIE PASYWNYM: `observer.setOptions(options)` siedzi w
 * `React.useEffect` (`@tanstack/react-query@5.102.7`,
 * `build/modern/useMutation.js`). Efekty pasywne lecą PO commicie, w osobnym
 * makrozadaniu. Między commitem i tym flushem DOM już pokazuje wypełnioną
 * domenę, przycisk „Podgląd" już nie jest `disabled`, a obserwator mutacji
 * trzyma jeszcze `mutationFn` z POPRZEDNIEGO renderu - tego, w którym `site`
 * było puste.
 *
 * SKUTEK, GDY WEJŚCIE CZYTA SIĘ Z DOMKNIĘCIA: klik w tym okienku uruchamiał
 * podgląd z pustym `site` i kończył się komunikatem „Podaj domenę witryny" pod
 * polem, w którym domena jest widoczna - czyli ekran przeczył sam sobie. Okno
 * jest wąskie (jedno makrozadanie), więc ręką się w nie prawie nie trafia, ale
 * trafia w nie autofill z Enterem, skrypt i każdy zadyszany wątek główny.
 * Dowód: `src/routes/__tests__/adminImportWordpressRoute.test.tsx`, test „klik
 * w TYM SAMYM makrozadaniu, w którym DOM dostał domenę".
 *
 * DLACZEGO ARGUMENT TO NAPRAWIA: `mutate(input)` woła handler `onClick`, a ten
 * jest częścią ZATWIERDZONEGO drzewa - widzi dokładnie ten stan, który widzi
 * użytkownik. `mutationFn` staje się funkcją swojego argumentu i nie ma już
 * czego przeterminować.
 */
interface PreviewInput {
  site: string;
  number: number;
  offset: number;
  status: PostStatusFilter;
  type: PostTypeFilter;
}

/** Wejście zadania importu - podgląd plus to, co dotyczy zapisu do bazy. */
interface ImportInput extends PreviewInput {
  language: TargetLanguage;
  only_ids: number[] | undefined;
  sync_existing: boolean;
  import_media: boolean;
}

/** Status wpisu z WordPressa słowem; nieznany zostaje, jak przyszedł. */
function postStatusLabel(status: string, isPL: boolean): string {
  switch (status) {
    case "publish":
      return isPL ? "Opublikowany" : "Published";
    case "draft":
      return isPL ? "Szkic" : "Draft";
    case "pending":
      return isPL ? "Oczekuje na przegląd" : "Pending review";
    case "future":
      return isPL ? "Zaplanowany" : "Scheduled";
    case "private":
      return isPL ? "Prywatny" : "Private";
    default:
      return status;
  }
}

function ImportWordpressPage() {
  const { i18n } = useTranslation();
  const isPL = i18n.language.startsWith("pl");

  const [site, setSite] = useState("");
  const [number, setNumber] = useState(20);
  const [offset, setOffset] = useState(0);
  const [status, setStatus] = useState<PostStatusFilter>("publish");
  const [type, setType] = useState<PostTypeFilter>("post");
  const [language, setLanguage] = useState<TargetLanguage>("pl");
  const [syncExisting, setSyncExisting] = useState(false);
  const [importMedia, setImportMedia] = useState(true);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [jobId, setJobId] = useState<string | null>(null);

  const callListSites = useServerFn(listWpComSites);
  const callPreview = useServerFn(previewWpComPosts);
  const callCreate = useServerFn(createWpImportJob);
  const callRun = useServerFn(runWpImportJob);
  const callGet = useServerFn(getWpImportJob);
  const callCancel = useServerFn(cancelWpImportJob);

  const sites = useMutation({
    mutationFn: async () => (await callListSites()).sites as SiteOption[],
  });

  // Auto-load sites from the linked WordPress connector on mount,
  // and prefill the "Site" field (prefer neweuropeanstrategies.com).
  const didAutoFill = useRef(false);
  useEffect(() => {
    if (didAutoFill.current) return;
    didAutoFill.current = true;
    sites.mutate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (site) return;
    const list = sites.data;
    // If the connector token is site-scoped, /me/sites returns nothing -
    // fall back to the known default site so the form is still usable.
    if (!list) return;
    if (!list.length) {
      setSite("neweuropeanstrategies.com");
      return;
    }
    const preferred =
      list.find((s) => {
        try {
          return new URL(s.url).host.replace(/^www\./, "") === "neweuropeanstrategies.com";
        } catch {
          return false;
        }
      }) ?? list[0];
    try {
      setSite(new URL(preferred.url).host);
    } catch {
      /* ignore */
    }
  }, [sites.data, site]);

  const cancel = useMutation({
    mutationFn: async (input: { jobId: string }) => callCancel({ data: input }),
  });

  const preview = useMutation({
    mutationFn: async (input: PreviewInput) => {
      if (!input.site) throw new Error(isPL ? "Podaj domenę witryny" : "Enter a site domain");
      setSelected(new Set());
      return callPreview({ data: input });
    },
  });

  // Poll the job while it's running.
  const qc = useQueryClient();
  const job = useQuery({
    queryKey: ["wp-import-job", jobId],
    enabled: !!jobId,
    queryFn: () => callGet({ data: { jobId: jobId! } }),
    refetchInterval: (q) => {
      const s = q.state.data?.status;
      return s === "running" || s === undefined ? 1000 : false;
    },
  });

  // When the job finishes (or imports/updates progress), refresh the
  // admin posts/media lists so the newly imported content shows up
  // without a manual page reload.
  const lastInvalidated = useRef<{ jobId: string | null; processed: number; status: string }>({
    jobId: null,
    processed: -1,
    status: "",
  });
  useEffect(() => {
    const d = job.data;
    if (!jobId || !d) return;
    const sig = lastInvalidated.current;
    const finished = d.status === "completed" || d.status === "failed" || d.status === "canceled";
    const progressed = d.processed !== sig.processed;
    if (sig.jobId !== jobId || finished || progressed) {
      lastInvalidated.current = { jobId, processed: d.processed, status: d.status };
      qc.invalidateQueries({ queryKey: ["admin-posts"] });
      qc.invalidateQueries({ queryKey: ["admin-posts-trash-count"] });
      qc.invalidateQueries({ queryKey: ["admin-media"] });
    }
  }, [job.data, jobId, qc]);

  const importer = useMutation({
    mutationFn: async (input: ImportInput) => {
      const { jobId: id } = await callCreate({ data: input });
      setJobId(id);
      // Fire-and-track: run in parallel; UI is driven by the polling query.
      void callRun({ data: { ...input, jobId: id } }).catch(() => {
        /* surfaced via job row */
      });
      return id;
    },
  });

  const posts = (preview.data?.posts ?? []) as PreviewPost[];
  const allSelected = posts.length > 0 && posts.every((p) => selected.has(p.id));
  const toggleAll = () => setSelected(allSelected ? new Set() : new Set(posts.map((p) => p.id)));
  const toggleOne = (id: number) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  };

  const jobData = job.data;
  const isRunning = jobData?.status === "running";
  const pct =
    jobData && jobData.total > 0 ? Math.round((jobData.processed / jobData.total) * 100) : 0;

  return (
    <div className="space-y-4">
      <AdminPageHeader
        className="mb-0"
        back={
          <Link to="/admin/posts" className="inline-flex items-center gap-1 hover:text-foreground">
            <ArrowLeft className="size-3" aria-hidden="true" /> {isPL ? "Wpisy" : "Posts"}
          </Link>
        }
        title={isPL ? "Import z WordPress.com" : "Import from WordPress.com"}
        description={
          isPL
            ? "Podaj adres witryny, sprawdź listę i zaimportuj wpisy. Plik eksportu nie jest potrzebny."
            : "Enter the site address, check the list and import the posts. No export file is needed."
        }
      />

      <div className="space-y-3 rounded-md border border-border bg-card p-4">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          <div className="col-span-2 md:col-span-5">
            <Label htmlFor="wp-import-site">
              {isPL ? "Witryna (domena lub ID)" : "Site (domain or ID)"}
            </Label>
            <div className="flex gap-2">
              <Input
                id="wp-import-site"
                value={site}
                onChange={(e) => setSite(e.target.value)}
                placeholder="example.wordpress.com"
              />
              <Button
                type="button"
                variant="outline"
                onClick={() => sites.mutate()}
                disabled={sites.isPending}
              >
                {sites.isPending ? (
                  <Loader2
                    className="animate-spin"
                    aria-label={isPL ? "Wczytywanie witryn" : "Loading sites"}
                  />
                ) : isPL ? (
                  "Moje witryny"
                ) : (
                  "My sites"
                )}
              </Button>
            </div>
            {sites.data && sites.data.length > 0 && (
              <div className="mt-1 flex flex-wrap gap-1">
                {sites.data.map((s) => (
                  <Button
                    key={s.id}
                    type="button"
                    variant="ghost"
                    onClick={() => setSite(new URL(s.url).host)}
                  >
                    {s.name || new URL(s.url).host}
                  </Button>
                ))}
              </div>
            )}
            {sites.error && (
              <p className="mt-1 text-xs text-destructive">{errorMessageOf(sites.error)}</p>
            )}
          </div>
          <div>
            <Label htmlFor="wp-import-number">{isPL ? "Ilość" : "Count"}</Label>
            <Input
              id="wp-import-number"
              type="number"
              min={1}
              max={100}
              value={number}
              onChange={(e) => setNumber(Math.max(1, Math.min(100, Number(e.target.value) || 1)))}
            />
          </div>
          <div>
            <Label htmlFor="wp-import-offset">{isPL ? "Pomiń" : "Offset"}</Label>
            <Input
              id="wp-import-offset"
              type="number"
              min={0}
              value={offset}
              onChange={(e) => setOffset(Math.max(0, Number(e.target.value) || 0))}
            />
          </div>
          <div>
            <Label htmlFor="wp-import-type">{isPL ? "Typ treści" : "Content type"}</Label>
            <Select value={type} onValueChange={(v) => setType(v as typeof type)}>
              <SelectTrigger id="wp-import-type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="post">
                  {isPL ? "Wpisy (domyślnie)" : "Posts (default)"}
                </SelectItem>
                <SelectItem value="page">{isPL ? "Strony" : "Pages"}</SelectItem>
                <SelectItem value="any">{isPL ? "Wpisy + strony" : "Posts + pages"}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor="wp-import-status">Status</Label>
            <Select value={status} onValueChange={(v) => setStatus(v as typeof status)}>
              <SelectTrigger id="wp-import-status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="publish">{isPL ? "Opublikowane" : "Published"}</SelectItem>
                <SelectItem value="draft">{isPL ? "Szkice" : "Drafts"}</SelectItem>
                <SelectItem value="any">{isPL ? "Wszystkie" : "Any"}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor="wp-import-language">{isPL ? "Język" : "Language"}</Label>
            <Select value={language} onValueChange={(v) => setLanguage(v as "pl" | "en")}>
              <SelectTrigger id="wp-import-language">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="pl">PL</SelectItem>
                <SelectItem value="en">EN</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={syncExisting}
              onChange={(e) => setSyncExisting(e.target.checked)}
            />
            <span>{isPL ? "Synchronizuj istniejące (po slug)" : "Sync existing (by slug)"}</span>
          </label>
          <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={importMedia}
              onChange={(e) => setImportMedia(e.target.checked)}
            />
            <span>{isPL ? "Importuj media (obrazy, cover)" : "Import media (images, cover)"}</span>
          </label>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => preview.mutate({ site: site.trim(), number, offset, status, type })}
            disabled={preview.isPending || !site.trim()}
          >
            {preview.isPending ? <Loader2 className="animate-spin" /> : null}
            {isPL ? "Podgląd" : "Preview"}
          </Button>
          <Button
            type="button"
            onClick={() =>
              importer.mutate({
                site: site.trim(),
                number,
                offset,
                status,
                type,
                language,
                only_ids: selected.size > 0 ? Array.from(selected) : undefined,
                sync_existing: syncExisting,
                import_media: importMedia,
              })
            }
            disabled={importer.isPending || isRunning || !preview.data}
          >
            {importer.isPending || isRunning ? (
              <Loader2 className="animate-spin" />
            ) : (
              <Download aria-hidden="true" />
            )}
            {isPL
              ? selected.size > 0
                ? `Importuj zaznaczone (${selected.size})`
                : "Importuj wszystkie"
              : selected.size > 0
                ? `Import selected (${selected.size})`
                : "Import all"}
          </Button>
          {/* Bez błędu importu klik „Importuj” po odmowie wyglądał jak brak reakcji. */}
          {(preview.error || importer.error) && (
            <span role="alert" className="inline-flex items-center gap-1 text-sm text-destructive">
              <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
              {errorMessageOf(preview.error ?? importer.error)}
            </span>
          )}
        </div>
      </div>

      {jobData && (
        <JobPanel
          data={jobData}
          pct={pct}
          isPL={isPL}
          canCancel={isRunning}
          onCancel={() => {
            // `jobData` istnieje tylko z ustawionym `jobId` (zapytanie jest
            // `enabled: !!jobId`), ale odczyt zostaje W HANDLERZE - tam widzi
            // stan z zatwierdzonego renderu, a nie z opcji obserwatora mutacji.
            if (jobId) cancel.mutate({ jobId });
          }}
          cancelPending={cancel.isPending}
        />
      )}

      {posts.length > 0 && (
        <div className="overflow-x-auto rounded-md border border-border bg-card">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="border-b border-border text-xs text-muted-foreground">
              <tr>
                <th className="w-8 p-2 text-left">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    onChange={toggleAll}
                    aria-label={isPL ? "Zaznacz wszystkie" : "Select all"}
                  />
                </th>
                <th className="p-2 text-left">{isPL ? "Tytuł" : "Title"}</th>
                <th className="p-2 text-left w-32">{isPL ? "Data" : "Date"}</th>
                <th className="p-2 text-left w-24">Status</th>
                <th className="p-2 text-left w-24">Slug</th>
              </tr>
            </thead>
            <tbody>
              {posts.map((p) => (
                <tr key={p.id} className="border-t border-border hover:bg-muted/20">
                  <td className="p-2">
                    <input
                      type="checkbox"
                      checked={selected.has(p.id)}
                      onChange={() => toggleOne(p.id)}
                      aria-label={`${isPL ? "Zaznacz" : "Select"}: ${p.title || `#${p.id}`}`}
                    />
                  </td>
                  <td className="p-2">
                    <a
                      href={p.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="hover:underline"
                    >
                      {p.title || `#${p.id}`}
                    </a>
                    {p.excerpt && (
                      <div className="text-xs text-muted-foreground truncate max-w-xl">
                        {p.excerpt}
                      </div>
                    )}
                  </td>
                  <td className="p-2 text-muted-foreground">{p.date?.slice(0, 10)}</td>
                  <td className="p-2 text-muted-foreground">{postStatusLabel(p.status, isPL)}</td>
                  <td className="p-2 text-muted-foreground truncate max-w-[200px]">{p.slug}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {preview.data?.found ? (
            <div className="p-2 text-xs text-muted-foreground border-t border-border">
              {isPL ? "Znaleziono" : "Found"}: {preview.data.found}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

interface JobShape {
  status: string;
  total: number;
  processed: number;
  imported: number;
  updated_count: number;
  skipped: number;
  failed: number;
  media_imported: number;
  log: unknown;
  error: string | null;
  finished_at: string | null;
}

function JobPanel({
  data,
  pct,
  isPL,
  canCancel,
  onCancel,
  cancelPending,
}: {
  data: JobShape;
  pct: number;
  isPL: boolean;
  canCancel: boolean;
  onCancel: () => void;
  cancelPending: boolean;
}) {
  const log: LogEntry[] = Array.isArray(data.log) ? (data.log as LogEntry[]) : [];
  const logRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [log.length]);

  const done = data.status === "completed";
  const failed = data.status === "failed";
  const canceled = data.status === "canceled";

  return (
    <div className="space-y-2 rounded-md border border-border bg-card p-4 text-sm">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {done && <Check className="w-4 h-4 text-emerald-600" />}
          {failed && <AlertTriangle className="w-4 h-4 text-destructive" />}
          {canceled && <X className="w-4 h-4 text-muted-foreground" />}
          {!done && !failed && !canceled && (
            <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
          )}
          <strong>
            {done
              ? isPL
                ? "Import zakończony"
                : "Import completed"
              : failed
                ? isPL
                  ? "Import nieudany"
                  : "Import failed"
                : canceled
                  ? isPL
                    ? "Import anulowany"
                    : "Import canceled"
                  : isPL
                    ? "Importowanie w tle…"
                    : "Importing in background…"}
          </strong>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-muted-foreground">
            {data.processed}/{data.total} ({pct}%)
          </span>
          {canCancel && (
            <Button type="button" variant="outline" onClick={onCancel} disabled={cancelPending}>
              {cancelPending ? <Loader2 className="animate-spin" /> : <X aria-hidden="true" />}
              {isPL ? "Anuluj" : "Cancel"}
            </Button>
          )}
        </div>
      </div>

      <div
        role="progressbar"
        aria-label={isPL ? "Postęp importu" : "Import progress"}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        className="h-1.5 w-full overflow-hidden rounded bg-muted"
      >
        <div
          className={`h-full transition-all ${failed ? "bg-destructive" : "bg-primary"}`}
          style={{ width: `${pct}%` }}
        />
      </div>

      <ul className="grid grid-cols-2 md:grid-cols-5 gap-2 pt-1">
        <li>
          <span className="text-muted-foreground">{isPL ? "Nowe" : "Imported"}: </span>
          {data.imported}
        </li>
        <li>
          <span className="text-muted-foreground">{isPL ? "Zaktualizowane" : "Updated"}: </span>
          {data.updated_count}
        </li>
        <li>
          <span className="text-muted-foreground">{isPL ? "Pominięte" : "Skipped"}: </span>
          {data.skipped}
        </li>
        <li>
          <span className="text-muted-foreground">{isPL ? "Błędy" : "Errors"}: </span>
          {data.failed}
        </li>
        <li>
          <span className="text-muted-foreground">{isPL ? "Media" : "Media"}: </span>
          {data.media_imported}
        </li>
      </ul>

      {data.error && <p className="text-destructive">{data.error}</p>}

      <div
        ref={logRef}
        className="mt-2 max-h-56 overflow-y-auto rounded bg-muted/30 border border-border font-mono text-xs leading-snug p-2 space-y-0.5"
      >
        {log.length === 0 && (
          <div className="text-muted-foreground">{isPL ? "Brak zdarzeń" : "No events yet"}</div>
        )}
        {log.map((e, i) => (
          <div
            key={i}
            className={
              e.level === "error"
                ? "text-destructive"
                : e.level === "warn"
                  ? "text-brand-ink dark:text-brand"
                  : "text-foreground/80"
            }
          >
            <span className="text-muted-foreground">{e.ts.slice(11, 19)}</span>
            {e.wp_id ? <span className="text-muted-foreground"> #{e.wp_id}</span> : null} {e.msg}
          </div>
        ))}
      </div>
    </div>
  );
}
