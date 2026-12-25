// Admin: Biblioteka ikon - własne ikony, flagi, logotypy brandów.
// Per tenant; warianty light/dark; wybór domyślnego wariantu; hurtowy import.
import { createFileRoute } from "@tanstack/react-router";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { memo, useDeferredValue, useEffect, useId, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";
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
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AdminPageHeader } from "@/components/admin/shell/AdminPageHeader";
import { AdminLoadError } from "@/components/admin/molecules/AdminLoadError";
import { adminPageHead } from "@/lib/adminPageHead";
import { Upload, Trash2, Search, Plus, Tags, LayoutGrid, Shapes, X } from "@/lib/lucide-shim";
import { UploadArea } from "@/components/ui/upload-area";
import { useServerFn } from "@tanstack/react-start";
import { useAuth, useRequiredTenant } from "@/hooks/useAuth";
import { bulkDeleteMedia, registerMediaUpload } from "@/lib/media.functions";
import {
  listIcons,
  upsertIcon,
  deleteIcon,
  uploadIconAsset,
  bulkImportIcons,
  checkIconFile,
  discardIconAssets,
  slugifyIconName,
  ICON_ACCEPT_ATTR,
  type IconKind,
  type IconRow,
  type IconUploadContext,
  type IconVariant,
} from "@/lib/iconLibrary";

import { confirmDialog } from "@/lib/appDialogs";
const KIND_TABS: { id: IconKind; icon: typeof Shapes; labelKey: string }[] = [
  { id: "custom", icon: Shapes, labelKey: "admin.icons.tabs.custom" },
  { id: "flag", icon: Tags, labelKey: "admin.icons.tabs.flag" },
  { id: "brand", icon: LayoutGrid, labelKey: "admin.icons.tabs.brand" },
];

function IconsAdmin() {
  const { t } = useTranslation();
  const tenantId = useRequiredTenant();
  const qc = useQueryClient();
  const [kind, setKind] = useState<IconKind>("custom");
  const [q, setQ] = useState("");

  // Biblioteka bywa duża (1000+ ikon): trzymamy dane w cache między zakładkami
  // (placeholderData), a wyszukiwarka filtruje na odroczonej wartości, więc
  // wpisywanie nie blokuje wątku renderu.
  const {
    data: rows = [],
    isLoading,
    isFetching,
    error,
    refetch,
  } = useQuery({
    queryKey: ["icon-library", kind],
    queryFn: () => listIcons(kind),
    staleTime: 5 * 60_000,
    placeholderData: keepPreviousData,
  });

  const deferredQ = useDeferredValue(q);

  const filtered = useMemo(() => {
    const needle = deferredQ.trim().toLowerCase();
    if (!needle) return rows;
    return rows.filter(
      (r) =>
        r.name.toLowerCase().includes(needle) || (r.label ?? "").toLowerCase().includes(needle),
    );
  }, [rows, deferredQ]);

  // Progresywne dorenderowywanie: 60 kart na paczkę zamiast 1000 naraz
  // (1 karta = 3 obrazki, więc pełna siatka to tysiące żądań w jednym tiku).
  const PAGE = 60;
  const [visible, setVisible] = useState(PAGE);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setVisible(PAGE);
  }, [kind, deferredQ]);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || visible >= filtered.length) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible((v) => Math.min(v + PAGE, filtered.length));
        }
      },
      { rootMargin: "600px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [visible, filtered.length]);

  const refresh = () => qc.invalidateQueries({ queryKey: ["icon-library", kind] });

  return (
    <>
      <AdminPageHeader title={t("admin.icons.title")} description={t("admin.icons.subtitle")} />

      <Tabs value={kind} onValueChange={(v) => setKind(v as IconKind)} className="mb-4">
        <TabsList className="w-auto">
          {KIND_TABS.map((tab) => {
            const Icon = tab.icon;
            return (
              <TabsTrigger key={tab.id} value={tab.id} className="gap-1.5">
                <Icon className="size-4 shrink-0" aria-hidden="true" />
                {t(tab.labelKey)}
              </TabsTrigger>
            );
          })}
        </TabsList>
      </Tabs>

      <div className="mb-4 grid gap-3 lg:grid-cols-2">
        <NewIconForm kind={kind} tenantId={tenantId} onCreated={refresh} />
        <BulkUpload kind={kind} onDone={refresh} />
      </div>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-80">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t("admin.icons.searchPlaceholder")}
              aria-label={t("admin.icons.searchPlaceholder")}
              className="w-full pl-8"
            />
          </div>
          {error ? null : (
            <div className="text-xs tabular-nums text-muted-foreground">
              {filtered.length} / {rows.length}
            </div>
          )}
        </div>

        {isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3" aria-busy="true">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="h-52 rounded-lg border border-border bg-card animate-pulse"
                aria-hidden="true"
              />
            ))}
          </div>
        ) : error ? (
          // Odmowa odczytu to nie „brak ikon”: ktoś zaimportowałby komplet drugi raz.
          <AdminLoadError
            message={error.message}
            onRetry={() => void refetch()}
            retrying={isFetching}
          />
        ) : filtered.length === 0 ? (
          <p className="rounded-md border border-border bg-card py-10 text-center text-muted-foreground">
            {rows.length === 0 ? t("admin.icons.empty") : t("admin.icons.noMatches")}
          </p>
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {filtered.slice(0, visible).map((row) => (
                <IconCard key={row.id} row={row} tenantId={tenantId} onChanged={refresh} />
              ))}
            </div>
            {visible < filtered.length && (
              <div ref={sentinelRef} className="py-6 flex justify-center">
                <Button variant="outline" onClick={() => setVisible((v) => v + 60)}>
                  {t("admin.icons.loadMore")} ({filtered.length - visible})
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}

function NewIconForm({
  kind,
  tenantId,
  onCreated,
}: {
  kind: IconKind;
  tenantId: string;
  onCreated: () => void;
}) {
  const { t } = useTranslation();
  const [name, setName] = useState("");
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const nameId = useId();
  const labelId = useId();

  const submit = async () => {
    const slug = slugifyIconName(name);
    if (!slug) {
      toast.error(t("admin.icons.errors.nameRequired"));
      return;
    }
    setBusy(true);
    try {
      await upsertIcon(tenantId, { kind, name: slug, label: label || null });
      toast.success(t("admin.icons.created"));
      setName("");
      setLabel("");
      onCreated();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("admin.saveFailed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="flex flex-col gap-3 rounded-lg border border-border bg-card"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <h2 className="m-0">{t("admin.icons.newTitle")}</h2>
      <div className="space-y-1">
        <Label htmlFor={nameId}>{t("admin.icons.fields.name")}</Label>
        <Input
          id={nameId}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t("admin.icons.fields.namePh")}
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor={labelId}>{t("admin.icons.fields.label")}</Label>
        <Input
          id={labelId}
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder={t("admin.icons.fields.labelPh")}
        />
      </div>
      <div>
        <Button type="submit" disabled={busy}>
          <Plus aria-hidden="true" />
          {t("admin.icons.add")}
        </Button>
      </div>
    </form>
  );
}

/**
 * Zależności wspólnej ścieżki mediów dla uploadu ikon. `null`, dopóki nie ma
 * zalogowanego użytkownika - ścieżka storage zawiera jego identyfikator.
 */
function useIconUploadContext(): IconUploadContext | null {
  const tenantId = useRequiredTenant();
  const { user } = useAuth();
  const registerMedia = useServerFn(registerMediaUpload);
  const removeMedia = useServerFn(bulkDeleteMedia);
  return useMemo(
    () => (user ? { tenantId, userId: user.id, registerMedia, removeMedia } : null),
    [tenantId, user, registerMedia, removeMedia],
  );
}

function BulkUpload({ kind, onDone }: { kind: IconKind; onDone: () => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const uploadCtx = useIconUploadContext();
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{
    index: number;
    total: number;
    base: string;
    status: string;
  } | null>(null);
  const [log, setLog] = useState<
    { base: string; status: "done" | "skipped" | "error"; message?: string }[]
  >([]);

  const handle = async (files: File[] | null) => {
    if (!files || files.length === 0) return;
    if (!uploadCtx) {
      toast.error(t("admin.icons.errors.notSignedIn"));
      return;
    }
    setBusy(true);
    setLog([]);
    setProgress({ index: 0, total: 0, base: "", status: "uploading" });
    try {
      // Pobieramy aktualną listę nazw, aby pomijać duplikaty.
      const existing = await listIcons(kind);
      const existingNames = new Set(existing.map((r) => r.name));

      const res = await bulkImportIcons(uploadCtx, kind, Array.from(files), {
        existingNames,
        onProgress: (p) => {
          setProgress({ index: p.index, total: p.total, base: p.base, status: p.status });
          if (p.status === "done" || p.status === "skipped" || p.status === "error") {
            const status = p.status as "done" | "skipped" | "error";
            setLog((prev) => [...prev, { base: p.base, status, message: p.message }]);
            if (p.status === "done") {
              // Real-time: odświeżamy listę aby ikona pojawiła się w siatce.
              qc.invalidateQueries({ queryKey: ["icon-library", kind] });
            }
          }
        },
      });
      toast.success(
        t("admin.icons.bulk.done", { created: res.created, updated: res.updated }) +
          (res.skipped ? ` ${t("admin.icons.bulk.skipped", { count: res.skipped })}` : ""),
      );
      if (res.errors.length) {
        toast.error(t("admin.icons.bulk.errors", { count: res.errors.length }));
      }
      onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("admin.saveFailed"));
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const pct =
    progress && progress.total > 0 ? Math.round((progress.index / progress.total) * 100) : 0;

  return (
    <div className="space-y-3">
      <UploadArea
        size="sm"
        title={t("admin.icons.bulk.title")}
        description={t("admin.icons.bulk.hint")}
        ctaLabel={t("admin.icons.bulk.choose")}
        busyLabel={t("admin.icons.bulk.uploading")}
        busy={busy}
        icons={[Shapes, Upload, LayoutGrid]}
        accept={ICON_ACCEPT_ATTR}
        multiple
        onFiles={(files) => void handle(files)}
        onRejectedFiles={(files) =>
          toast.error(
            t("admin.icons.errors.unsupportedFiles", {
              names: files.map((f) => f.name).join(", "),
            }),
          )
        }
      />

      {progress && (
        <div className="space-y-2 pt-2 border-t border-border/60">
          <div className="flex items-center justify-between text-xs">
            <span className="font-mono truncate">
              {progress.index} / {progress.total} · :{progress.base}:
            </span>
            <span className="text-muted-foreground">{pct}%</span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-border/70 overflow-hidden">
            <div
              className="h-full bg-brand transition-all duration-300"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
      )}

      {log.length > 0 && (
        <ul className="max-h-40 overflow-auto space-y-0.5 text-[11px] font-mono pt-2 border-t border-border/60">
          {log.map((l, i) => (
            <li
              key={`${l.base}-${i}`}
              className={
                l.status === "done"
                  ? "text-emerald-600 dark:text-emerald-400"
                  : l.status === "skipped"
                    ? "text-muted-foreground"
                    : "text-destructive"
              }
            >
              {l.status === "done" ? "✓" : l.status === "skipped" ? "↷" : "✕"} :{l.base}:
              {l.message ? ` - ${l.message}` : ""}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const IconCard = memo(function IconCard({
  row,
  tenantId,
  onChanged,
}: {
  row: IconRow;
  tenantId: string;
  onChanged: () => void;
}) {
  const { t } = useTranslation();
  const [label, setLabel] = useState(row.label ?? "");
  const [variant, setVariant] = useState<IconVariant>(row.default_variant);
  const [saving, setSaving] = useState(false);
  const labelId = useId();
  const variantId = useId();

  /** `true`, gdy wiersz ikony zapisał się - VariantSlot sprząta plik po porażce. */
  const save = async (overrides: Partial<IconRow> = {}): Promise<boolean> => {
    setSaving(true);
    try {
      await upsertIcon(tenantId, {
        id: row.id,
        kind: row.kind,
        name: row.name,
        label: overrides.label ?? label,
        url_default: overrides.url_default ?? row.url_default,
        url_light: overrides.url_light ?? row.url_light,
        url_dark: overrides.url_dark ?? row.url_dark,
        default_variant: overrides.default_variant ?? variant,
        position: row.position,
      });
      onChanged();
      return true;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("admin.saveFailed"));
      return false;
    } finally {
      setSaving(false);
    }
  };

  const onRemove = async () => {
    if (
      !(await confirmDialog({
        title: t("admin.icons.confirmDelete", { name: row.name }),
        destructive: true,
        confirmLabel: t("admin.delete"),
      }))
    )
      return;
    try {
      await deleteIcon(row.id);
      toast.success(t("admin.icons.deleted"));
      onChanged();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("admin.saveFailed"));
    }
  };

  return (
    <div className="space-y-3 rounded-lg border border-border bg-card">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-sm font-medium font-mono truncate">:{row.name}:</div>
          <div className="text-[11px] text-muted-foreground truncate">{row.label || row.name}</div>
        </div>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          onClick={onRemove}
          className="shrink-0 text-destructive"
          title={t("admin.icons.delete")}
          aria-label={t("admin.icons.delete")}
        >
          <Trash2 aria-hidden="true" />
        </Button>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <VariantSlot
          label={t("admin.icons.variants.default")}
          value={row.url_default}
          kind={row.kind}
          mode="auto"
          onUpload={(url) => save({ url_default: url })}
          onClear={() => void save({ url_default: "" })}
        />
        <VariantSlot
          label={t("admin.icons.variants.light")}
          value={row.url_light}
          kind={row.kind}
          mode="light"
          onUpload={(url) => save({ url_light: url })}
          onClear={() => void save({ url_light: "" })}
        />
        <VariantSlot
          label={t("admin.icons.variants.dark")}
          value={row.url_dark}
          kind={row.kind}
          mode="dark"
          onUpload={(url) => save({ url_dark: url })}
          onClear={() => void save({ url_dark: "" })}
        />
      </div>

      <div className="grid grid-cols-1 items-end gap-2 md:grid-cols-[1fr_auto]">
        <div>
          <Label htmlFor={labelId}>{t("admin.icons.fields.label")}</Label>
          <Input
            id={labelId}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            onBlur={() => label !== (row.label ?? "") && save({ label })}
          />
        </div>
        <div>
          <Label htmlFor={variantId}>{t("admin.icons.fields.defaultVariant")}</Label>
          <Select
            value={variant}
            onValueChange={(v) => {
              const next = v as IconVariant;
              setVariant(next);
              save({ default_variant: next });
            }}
            disabled={saving}
          >
            <SelectTrigger id={variantId} className="w-full md:w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="auto">{t("admin.icons.variants.auto")}</SelectItem>
              <SelectItem value="default">{t("admin.icons.variants.default")}</SelectItem>
              <SelectItem value="light">{t("admin.icons.variants.light")}</SelectItem>
              <SelectItem value="dark">{t("admin.icons.variants.dark")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
    </div>
  );
});

function VariantSlot({
  label,
  value,
  kind,
  mode,
  onUpload,
  onClear,
}: {
  label: string;
  value: string;
  kind: IconKind;
  mode: "auto" | "light" | "dark";
  /** Zapis wiersza ikony; `false` = wiersz nie przyjął adresu. */
  onUpload: (url: string) => Promise<boolean>;
  onClear: () => void;
}) {
  const { t } = useTranslation();
  const uploadCtx = useIconUploadContext();
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const handle = async (f: File | null | undefined) => {
    if (!f) return;
    if (!uploadCtx) {
      toast.error(t("admin.icons.errors.notSignedIn"));
      return;
    }
    if (checkIconFile(f)) {
      toast.error(t("admin.icons.errors.unsupportedFiles", { names: f.name }));
      if (ref.current) ref.current.value = "";
      return;
    }
    setBusy(true);
    try {
      // Rodzaj z wiersza, nie stała "custom": flagi i logotypy lądowały
      // dotąd w katalogu własnych ikon.
      const uploaded = await uploadIconAsset(uploadCtx, kind, f);
      const saved = await onUpload(uploaded.url);
      // Wariant, którego wiersz ikony nie przyjął, byłby sierotą w bibliotece.
      if (!saved) await discardIconAssets(uploadCtx, [uploaded.mediaId]);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("admin.saveFailed"));
    } finally {
      setBusy(false);
      if (ref.current) ref.current.value = "";
    }
  };

  const bg = mode === "dark" ? "#141414" : mode === "light" ? "#f8f6f4" : undefined;

  return (
    <div className="relative space-y-1">
      <div className="text-[11px] text-muted-foreground">{label}</div>
      <button
        type="button"
        onClick={() => ref.current?.click()}
        disabled={busy}
        className="flex h-20 w-full items-center justify-center overflow-hidden rounded-md border border-border transition hover:border-brand"
        style={{ background: bg ?? "transparent" }}
        title={t("admin.icons.upload", { variant: label })}
        aria-label={t("admin.icons.upload", { variant: label })}
      >
        {value ? (
          <img
            src={value}
            alt=""
            loading="lazy"
            decoding="async"
            className="max-h-[80%] max-w-[80%] object-contain"
          />
        ) : (
          <Upload className="size-4 text-muted-foreground" aria-hidden="true" />
        )}
      </button>
      <input
        ref={ref}
        type="file"
        accept={ICON_ACCEPT_ATTR}
        className="hidden"
        onChange={(e) => handle(e.target.files?.[0])}
      />
      {value && (
        <button
          type="button"
          onClick={onClear}
          disabled={busy}
          title={t("admin.icons.clearVariant", { variant: label })}
          aria-label={t("admin.icons.clearVariant", { variant: label })}
          className="absolute bottom-1 right-1 inline-flex size-5 items-center justify-center rounded border border-border bg-background text-muted-foreground hover:text-destructive"
        >
          <X className="size-3 shrink-0" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

export const Route = createFileRoute("/admin/icons")({
  head: () =>
    adminPageHead("Ikony", "Biblioteka ikon: własne ikony, flagi i logotypy marek z wariantami."),
  component: IconsAdmin,
});
