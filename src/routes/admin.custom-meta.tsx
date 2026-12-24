// Admin route: manage global "Custom Meta" definitions per tenant.
// Each definition becomes a per-post field on the post editor.
import { createFileRoute } from "@tanstack/react-router";
import { errorMessageOf } from "@/lib/errors/errorMessage";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { ensureI18n as ensureAdminMiscRoutesI18n } from "@/lib/i18n-admin-misc-routes";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useRequiredTenant } from "@/hooks/useAuth";
import { useCanSaveSettings } from "@/lib/admin/settingsAccess";
import { ContentAccessNotice } from "@/components/admin/content/ContentAccessNotice";
import { AdminLoadError } from "@/components/admin/molecules/AdminLoadError";
import { AdminPageHeader } from "@/components/admin/shell/AdminPageHeader";
import {
  listCustomMetaDefs,
  addCustomMetaDef,
  updateCustomMetaDef,
  deleteCustomMetaDef,
  type CustomMetaDef,
} from "@/lib/customMeta";
import { CUSTOM_META_ICON_NAMES } from "@/components/post/CustomMetaList";

import { confirmDialog } from "@/lib/appDialogs";
import { adminToast } from "@/lib/adminToasts";
import { adminPageHead } from "@/lib/adminPageHead";
export const Route = createFileRoute("/admin/custom-meta")({
  component: CustomMetaAdmin,
  head: () =>
    adminPageHead(
      "Własne metadane",
      "Dodatkowe pola wpisu, np. czas przygotowania albo poziom trudności.",
    ),
  errorComponent: ({ error }) => <div role="alert">{errorMessageOf(error)}</div>,
  notFoundComponent: () => <div>404</div>,
});

// `position: null` = pozycja automatyczna, liczona przy KAŻDYM renderze z
// aktualnej listy (koniec listy). Wcześniej domyślna pozycja była zamrażana
// w inicjalizatorze `useState` (lista jeszcze się ładowała, więc zawsze 10)
// i po zapisie z długości listy sprzed odświeżenia - nowe pole lądowało na
// pozycji już zajętej. `id` obecne = edycja istniejącej definicji - w tym samym
// obiekcie co pola, bo reset po zapisie porównuje formularz z wysłaną migawką.
type Draft = Omit<CustomMetaDef, "id" | "tenant_id" | "position"> & {
  id?: string;
  position: number | null;
};

const EMPTY_DRAFT: Draft = {
  key: "",
  label_pl: "",
  label_en: "",
  icon: "Clock",
  position: null,
};

// Limit klucza w `posts.custom_meta` (schemat zapisu wpisu w
// `content.functions.ts`: `z.record(z.string().max(64), ...)`). Dłuższy klucz
// dawał pole w edytorze wpisu, którego wartości serwer nigdy nie przyjmie.
const KEY_MAX_LENGTH = 64;

/** Klucz w postaci zapisywanej w bazie: a-z, 0-9, `_`. */
function normalizeMetaKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_");
}

function CustomMetaAdmin() {
  // Rejestracja słowników w chunku trasy (nie w entry) - patrz lib/i18n-*.
  ensureAdminMiscRoutesI18n();
  const { t } = useTranslation();
  const tenantId = useRequiredTenant();
  const qc = useQueryClient();
  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ["customMetaDefs", tenantId] as const,
    queryFn: () => listCustomMetaDefs(tenantId),
  });
  const defs = data ?? [];
  // Koniec listy, nie jej długość: po usunięciu środkowej definicji
  // `(length + 1) * 10` trafiało w pozycję ostatniej.
  const nextPosition = defs.reduce((max, d) => Math.max(max, d.position), 0) + 10;

  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const editingId = draft.id ?? null;
  // Wysłana migawka w trakcie zapisu (`null` = brak zapisu). Podwójne kliknięcie
  // dawało dwa zapisy i dwa toasty, a drugi INSERT tego samego klucza kończy się
  // już komunikatem o zajętym kluczu.
  const [saving, setSaving] = useState<Draft | null>(null);
  const fieldId = useId();
  const iconFieldId = `${fieldId}-icon`;
  const canEdit = useCanSaveSettings("editor");

  const refresh = () => qc.invalidateQueries({ queryKey: ["customMetaDefs"] });

  const save = async (): Promise<void> => {
    // Migawka z chwili kliknięcia: pola i „Edytuj” przy pozostałych wierszach
    // zostają czynne w trakcie zapisu, więc po nim formularz czyścimy tylko, jeśli
    // redaktor nie zaczął w nim czegoś innego (każda zmiana i „Edytuj” dają nowy obiekt).
    const submitted = draft;
    // W edycji klucz jest niezmienny (pole wyłączone, UPDATE go nie wysyła), bo
    // wartości we wpisach siedzą pod tym kluczem. Format i limit dotyczą tylko
    // NOWYCH kluczy - starsza definicja z kluczem „_” albo dłuższym niż 64 znaki
    // nadal musi dać się edytować (etykiety, ikona, pozycja).
    const key = normalizeMetaKey(submitted.key);
    if (!submitted.id) {
      if (!submitted.key.trim()) {
        toast.error(adminToast.keyRequired());
        return;
      }
      // Walidujemy klucz PO normalizacji: „ąę” czy „!!!” dawały klucz „_”,
      // który przechodził sprawdzenie niepustości.
      if (!/[a-z0-9]/.test(key) || key.length > KEY_MAX_LENGTH) {
        toast.error(t("adminMiscRoutes.customMeta.keyInvalid", { max: KEY_MAX_LENGTH }));
        return;
      }
    }
    if (!submitted.label_pl.trim() && !submitted.label_en.trim()) {
      toast.error(adminToast.labelRequired());
      return;
    }
    // Natychmiastowa podpowiedź z listy na ekranie. Rozstrzyga jednak baza
    // (INSERT na `UNIQUE (tenant_id, key)`) - lista w cache bywa sprzed minut.
    if (!submitted.id && defs.some((d) => d.key === key)) {
      toast.error(t("adminMiscRoutes.customMeta.keyTaken"));
      return;
    }
    setSaving(submitted);
    try {
      const fields = {
        label_pl: submitted.label_pl,
        label_en: submitted.label_en,
        icon: submitted.icon,
        position: submitted.position ?? nextPosition,
      };
      const result = submitted.id
        ? await updateCustomMetaDef(submitted.id, fields)
        : await addCustomMetaDef({ ...fields, tenant_id: tenantId, key });
      if (!result.ok) {
        if (result.reason === "key_taken") {
          // Wpis zostaje w formularzu - redaktor poprawia klucz, nie przepisuje danych.
          toast.error(t("adminMiscRoutes.customMeta.keyTaken"));
        } else if (result.reason === "forbidden") {
          // Wiersz stoi, tylko RLS nie pozwala go zmienić (np. autorowi) - to nie
          // „usunięta”, a formularz zostaje przy wierszu, który dalej istnieje.
          toast.error(t("adminMiscRoutes.customMeta.noPermission"));
        } else {
          toast.error(t("adminMiscRoutes.customMeta.deletedMeanwhile"));
          // Formularz nie może dalej wskazywać nieistniejącego wiersza; edycja
          // innego wiersza zaczęta w trakcie zapisu zostaje.
          setDraft((d) => (d.id === submitted.id ? EMPTY_DRAFT : d));
        }
        // Lista pokazuje stan, o który zapis się rozbił: cudzą definicję albo jej brak.
        refresh();
        return;
      }
      toast.success(adminToast.saved());
      setDraft((d) => (d === submitted ? EMPTY_DRAFT : d));
      refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("adminMiscRoutes.customMeta.saveError"));
    } finally {
      setSaving(null);
    }
  };

  const edit = (d: CustomMetaDef): void => {
    setDraft({
      id: d.id,
      key: d.key,
      label_pl: d.label_pl,
      label_en: d.label_en,
      icon: d.icon,
      position: d.position,
    });
  };

  const remove = async (id: string): Promise<void> => {
    if (
      !(await confirmDialog({
        title: t("adminMiscRoutes.customMeta.confirmTitle"),
        destructive: true,
        confirmLabel: t("adminMiscRoutes.customMeta.confirmLabel"),
      }))
    )
      return;
    try {
      await deleteCustomMetaDef(id);
      // Formularz nie zostaje przy usuniętej definicji - „Zapisz zmiany”
      // meldowałby usunięcie „w międzyczasie”, choć usunął ją sam redaktor.
      // Stan bieżący, nie z chwili kliknięcia „Usuń”: „Edytuj” tego wiersza
      // kliknięte w trakcie usuwania też ma zostać zamknięte.
      setDraft((d) => (d.id === id ? EMPTY_DRAFT : d));
      refresh();
      toast.success(adminToast.deleted());
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("adminMiscRoutes.customMeta.genericError"));
    }
  };

  return (
    <div className="max-w-4xl space-y-4">
      <AdminPageHeader
        className="mb-0"
        title={t("adminMiscRoutes.customMeta.pageTitle")}
        description={t("adminMiscRoutes.customMeta.intro")}
      />
      {canEdit ? null : <ContentAccessNotice reason="editor" />}

      {canEdit ? (
        <section className="space-y-3 rounded-lg border border-border bg-card">
          <h2 className="m-0">
            {editingId
              ? t("adminMiscRoutes.customMeta.sectionEdit")
              : t("adminMiscRoutes.customMeta.sectionAdd")}
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <div>
                <Label htmlFor={`${fieldId}-keyLabel`}>
                  {t("adminMiscRoutes.customMeta.keyLabel")}
                </Label>
                <Input
                  id={`${fieldId}-keyLabel`}
                  value={draft.key}
                  onChange={(e) => setDraft({ ...draft, key: e.target.value })}
                  maxLength={KEY_MAX_LENGTH}
                  disabled={!!editingId}
                />
              </div>
            </div>
            <div>
              {/* Bez powiązania etykiety lista ikon nie ma nazwy dla czytnika ekranu. */}
              <Label htmlFor={iconFieldId}>{t("adminMiscRoutes.customMeta.icon")}</Label>
              <Select value={draft.icon} onValueChange={(v) => setDraft({ ...draft, icon: v })}>
                <SelectTrigger id={iconFieldId}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CUSTOM_META_ICON_NAMES.map((n) => (
                    <SelectItem key={n} value={n}>
                      {n}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor={`${fieldId}-labelPl`}>
                {t("adminMiscRoutes.customMeta.labelPl")}
              </Label>
              <Input
                id={`${fieldId}-labelPl`}
                value={draft.label_pl}
                onChange={(e) => setDraft({ ...draft, label_pl: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor={`${fieldId}-labelEn`}>
                {t("adminMiscRoutes.customMeta.labelEn")}
              </Label>
              <Input
                id={`${fieldId}-labelEn`}
                value={draft.label_en}
                onChange={(e) => setDraft({ ...draft, label_en: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor={`${fieldId}-position`}>
                {t("adminMiscRoutes.customMeta.position")}
              </Label>
              <Input
                id={`${fieldId}-position`}
                type="number"
                value={draft.position ?? nextPosition}
                onChange={(e) => setDraft({ ...draft, position: Number(e.target.value) || 0 })}
              />
            </div>
          </div>
          <div className="flex gap-2">
            {editingId && (
              <Button variant="outline" onClick={() => setDraft(EMPTY_DRAFT)}>
                {t("common.cancel")}
              </Button>
            )}
            {/* Bez wczytanej listy nie da się sprawdzić zajętości klucza ani
              policzyć końca listy. */}
            <Button onClick={save} disabled={saving !== null || !data}>
              {editingId
                ? t("adminMiscRoutes.customMeta.saveChanges")
                : t("adminMiscRoutes.customMeta.add")}
            </Button>
          </div>
        </section>
      ) : null}

      <section className="space-y-2">
        <h2 className="m-0">{t("adminMiscRoutes.customMeta.definedFields")}</h2>
        {isLoading ? (
          <p className="text-muted-foreground">{t("admin.loading")}</p>
        ) : error && !data ? (
          // Nieudany odczyt to nie „Brak definicji.” - ten napis zachęcał do
          // dodania klucza, który już istnieje.
          <AdminLoadError
            message={error.message || t("adminMiscRoutes.customMeta.genericError")}
            retrying={isFetching}
            onRetry={() => void refetch()}
          />
        ) : defs.length === 0 ? (
          <p className="text-muted-foreground">{t("adminMiscRoutes.customMeta.empty")}</p>
        ) : (
          <ul className="m-0 list-none divide-y divide-border rounded-md border border-border bg-card p-0">
            {defs.map((d) => (
              <li key={d.id} className="flex items-center gap-3 px-3 py-2">
                <div className="w-8 shrink-0 text-xs tabular-nums text-muted-foreground">
                  {d.position}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="truncate font-medium">{d.label_pl || d.label_en || d.key}</div>
                  <div className="text-xs text-muted-foreground truncate">
                    {t("adminMiscRoutes.customMeta.iconMeta", { key: d.key, icon: d.icon })}
                  </div>
                </div>
                {canEdit ? (
                  <>
                    {/* Lista trzyma ten wiersz sprzed trwającego zapisu: wczytany teraz
                    formularz przeżyłby zapis, a kolejne „Zapisz zmiany” cofało go. */}
                    <Button
                      variant="outline"
                      onClick={() => edit(d)}
                      disabled={saving?.id === d.id}
                    >
                      {t("adminMiscRoutes.customMeta.edit")}
                    </Button>
                    <Button
                      variant="ghost"
                      onClick={() => remove(d.id)}
                      className="text-destructive"
                    >
                      {t("adminMiscRoutes.customMeta.remove")}
                    </Button>
                  </>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
