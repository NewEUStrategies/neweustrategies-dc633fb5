// Popup manager: list of builder popups with status control; the editor lives
// under /admin/popups/$id (child route rendered through the Outlet).
//
// Dialogi (nowy popup / potwierdzenie usuniecia) uzywaja naszych komponentow
// z design systemu - nie natywnych window.prompt/window.confirm.
//
// Przelacznik wbudowanego popupu rejestracji pisze do `newsletter_settings`
// WYLACZNIE kolumne `popup_enabled` (grupa `popup`, S1 def. 9). Wysylal kiedys
// `{ ...ustawienia, popup_enabled }` - czyli cale ustawienia newslettera
// z chwili ostatniego odczytu, cofajac rownolegle zmiany z innych kart.
import { useEffect, useState } from "react";
import { createFileRoute, Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Copy, Eye, Pencil, Plus, Trash2 } from "@/lib/lucide-shim";
import { AdminPageHeader } from "@/components/admin/shell/AdminPageHeader";
import { AdminLoadError } from "@/components/admin/molecules/AdminLoadError";
import { ContentAccessNotice } from "@/components/admin/content/ContentAccessNotice";
import { usePopupsAdmin, type BuilderPopup, type PopupSettings } from "@/lib/builder/popups";
import { SignupPopupContentSection } from "@/components/admin/popups/SignupPopupContentSection";
import { showSaveError } from "@/components/admin/pricing/saveErrorToast";
import { useNewsletterSettings } from "@/hooks/useNewsletterSettings";
import { adminPageHead } from "@/lib/adminPageHead";
import { useCanSaveSettings } from "@/lib/admin/settingsAccess";
import { assertWritten, type ConfirmedWriteResult } from "@/lib/content/confirmedWrite";
import { ensureI18n as ensurePaywallSyncI18n } from "@/lib/i18n-admin-paywall-sync";
import { uiLocale } from "@/lib/i18n/format";
import { newsletterKeys } from "@/lib/newsletter/keys";
import { usePatchNewsletterSettings } from "@/lib/newsletter/settingsQueries";

export const Route = createFileRoute("/admin/popups")({
  head: () =>
    adminPageHead(
      "Popupy",
      "Popupy serwisu i wbudowany popup rejestracji: wyzwalacze, aktywność, treść i pomiar wyświetleń.",
    ),
  component: PopupsLayout,
});

function PopupsLayout() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  if (path !== "/admin/popups") return <Outlet />;
  return <PopupsList />;
}

function triggerSummary(s: PopupSettings, t: TFunction): string {
  switch (s.trigger) {
    case "immediate":
      return t("admin.popups.list.triggerImmediate");
    case "delay":
      return t("admin.popups.list.triggerDelay", {
        count: s.delaySeconds,
      });
    case "scroll":
      return t("admin.popups.list.triggerScroll", {
        percent: s.scrollPercent,
      });
    case "exit-intent":
      return t("admin.popups.list.triggerExit");
  }
}

// Wbudowany popup rejestracji (newsletter_settings) - nie jest wpisem w
// builder_popups, ale ma być wybieralny z tej samej listy co pozostałe.
function SignupPopupRow({ canEdit }: { canEdit: boolean }) {
  // Komunikat konfliktu zapisu (`adminPaywall.sync.*`) - wspólny dla edytorów S1.
  ensurePaywallSyncI18n();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { data } = useNewsletterSettings();
  const save = usePatchNewsletterSettings("popup");

  const toggle = (on: boolean) => {
    if (!data) return;
    // Baza = wiersz z cache (z tokenem), szkic różni się WYŁĄCZNIE
    // `popup_enabled` - mutator wyśle patch `{ popup_enabled }`, a cudzą zmianę
    // innych kolumn w międzyczasie scali sam. Konflikt na tej samej kolumnie
    // (ktoś przełączył popup w innej karcie) kończy się komunikatem; „Wczytaj
    // aktualne" pokazuje stan serwera.
    save.mutate(
      {
        base: data,
        draft: { ...data, popup_enabled: on },
        expectedUpdatedAt: data.updated_at ?? null,
      },
      {
        onError: (err) =>
          showSaveError(err, t, () => {
            void qc.invalidateQueries({ queryKey: newsletterKeys.settings() });
          }),
      },
    );
  };

  const trigger = data?.popup_trigger ?? "delay";
  const summary =
    trigger === "scroll"
      ? t("admin.popups.list.triggerScroll", {
          percent: data?.popup_scroll_percent ?? 50,
        })
      : trigger === "exit-intent"
        ? t("admin.popups.list.triggerExit")
        : t("admin.popups.list.triggerDelay", {
            count: data?.popup_delay_seconds ?? 15,
          });

  const goToEditor = () => {
    document.getElementById("signup-popup-editor")?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <tr className="border-t border-border bg-muted/10 hover:bg-muted/20">
      <td className="px-3 py-2">
        <button type="button" onClick={goToEditor} className="font-medium hover:text-brand">
          {t("admin.popups.builtInName")}
        </button>
        <span className="ml-2 text-xs text-muted-foreground">{t("admin.popups.builtInTag")}</span>
      </td>
      <td className="px-3 py-2 text-muted-foreground">{summary}</td>
      <td className="px-3 py-2 text-muted-foreground">-</td>
      <td className="px-3 py-2 text-right text-muted-foreground tabular-nums">-</td>
      <td className="px-3 py-2 text-right text-muted-foreground tabular-nums">-</td>
      <td className="px-3 py-2">
        <Switch
          checked={Boolean(data?.popup_enabled)}
          disabled={!canEdit || !data || save.isPending}
          onCheckedChange={toggle}
          aria-label={t("admin.popups.list.toggleActiveNamed", {
            name: t("admin.popups.builtInName"),
          })}
        />
      </td>
      <td className="px-3 py-2">
        <div className="flex items-center justify-end gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={goToEditor}
            title={t(canEdit ? "admin.popups.list.edit" : "admin.popups.list.view")}
            aria-label={`${t(canEdit ? "admin.popups.list.edit" : "admin.popups.list.view")}: ${t("admin.popups.builtInName")}`}
          >
            {canEdit ? <Pencil /> : <Eye />}
          </Button>
        </div>
      </td>
    </tr>
  );
}

function PopupsList() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const popups = usePopupsAdmin();
  // Tak samo jak polityki `builder_popups` i `newsletter_settings`: zapis ma
  // administrator lub redaktor, autor tylko przegląda.
  const canEdit = useCanSaveSettings("editor");
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<BuilderPopup | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Liczniki z `popup_events`; brak wpisu = nieznane („-"), nie zero.
  const [stats, setStats] = useState<Record<string, { views: number; conversions: number }>>({});
  useEffect(() => {
    if (popups.items.length === 0) return;
    let cancelled = false;
    (async () => {
      const entries = await Promise.all(
        popups.items.map(async (p) => {
          const [views, conversions] = await Promise.all([
            supabase
              .from("popup_events")
              .select("*", { count: "exact", head: true })
              .eq("popup_id", p.id)
              .eq("kind", "view"),
            supabase
              .from("popup_events")
              .select("*", { count: "exact", head: true })
              .eq("popup_id", p.id)
              .eq("kind", "conversion"),
          ]);
          if (views.error || conversions.error) return null;
          return [p.id, { views: views.count ?? 0, conversions: conversions.count ?? 0 }] as const;
        }),
      );
      if (!cancelled) setStats(Object.fromEntries(entries.filter((entry) => entry !== null)));
    })();
    return () => {
      cancelled = true;
    };
  }, [popups.items]);

  const submitCreate = async () => {
    const name = newName.trim();
    if (!name) return;
    setCreating(true);
    try {
      const id = await popups.create(name);
      if (!id) {
        toast.error(t("admin.popups.createError"));
        return;
      }
      setCreateOpen(false);
      setNewName("");
      void navigate({ to: "/admin/popups/$id", params: { id } });
    } finally {
      setCreating(false);
    }
  };

  const duplicatePopup = async (p: BuilderPopup) => {
    const id = await popups.duplicate(p);
    if (id) toast.success(t("admin.popups.duplicated"));
    else toast.error(t("admin.popups.duplicateError"));
  };

  /** Zapis bez zmienionego wiersza to odmowa, nie sukces. */
  const confirmed = async (write: Promise<ConfirmedWriteResult>): Promise<boolean> => {
    try {
      assertWritten(await write);
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("admin.popups.saveError"));
      return false;
    }
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      if (!(await confirmed(popups.remove(pendingDelete.id)))) return;
      toast.success(t("admin.popups.deleted"));
      setPendingDelete(null);
    } finally {
      setDeleting(false);
    }
  };

  const dateLocale = uiLocale(i18n.language ?? "pl");

  const openLabel = t(canEdit ? "admin.popups.list.edit" : "admin.popups.list.view");

  return (
    <div className="space-y-6">
      <AdminPageHeader
        className="mb-0"
        title={t("admin.popups.title")}
        description={t("admin.popups.subtitle")}
        actions={
          canEdit ? (
            <Button
              onClick={() => {
                setNewName("");
                setCreateOpen(true);
              }}
            >
              <Plus /> {t("admin.popups.new")}
            </Button>
          ) : null
        }
      />
      {canEdit ? null : <ContentAccessNotice reason="editor" />}

      {popups.loading ? (
        <p className="text-muted-foreground">{t("admin.popups.loading")}</p>
      ) : (
        <div className="overflow-x-auto rounded-md border border-border">
          <table className="w-full min-w-[760px]">
            <thead className="bg-muted/40 text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left font-medium">{t("admin.popups.list.name")}</th>
                <th className="px-3 py-2 text-left font-medium">
                  {t("admin.popups.list.trigger")}
                </th>
                <th className="px-3 py-2 text-left font-medium">
                  {t("admin.popups.list.updated")}
                </th>
                <th className="px-3 py-2 text-right font-medium">{t("admin.popups.colViews")}</th>
                <th className="px-3 py-2 text-right font-medium">
                  {t("admin.popups.colConversions")}
                </th>
                <th className="px-3 py-2 text-left font-medium">{t("admin.popups.list.active")}</th>
                <th className="px-3 py-2">
                  <span className="sr-only">{t("admin.popups.list.actions")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              <SignupPopupRow canEdit={canEdit} />

              {popups.items.map((p) => {
                const st = stats[p.id];
                return (
                  <tr key={p.id} className="border-t border-border hover:bg-muted/20">
                    <td className="px-3 py-2">
                      <Link
                        to="/admin/popups/$id"
                        params={{ id: p.id }}
                        className="font-medium hover:text-brand"
                      >
                        {p.name}
                      </Link>
                      {p.status === "archived" && (
                        <span className="ml-2 text-xs text-muted-foreground">
                          {t("admin.popups.statusArchived")}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">
                      {triggerSummary(p.settings, t)}
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">
                      {new Date(p.updated_at).toLocaleDateString(dateLocale)}
                    </td>
                    <td className="px-3 py-2 text-right text-muted-foreground tabular-nums">
                      {st ? st.views : "-"}
                    </td>
                    <td className="px-3 py-2 text-right text-muted-foreground tabular-nums">
                      {st ? st.conversions : "-"}
                      {st && st.views > 0
                        ? ` (${Math.round((st.conversions / st.views) * 100)}%)`
                        : ""}
                    </td>
                    <td className="px-3 py-2">
                      <Switch
                        checked={p.status === "active"}
                        disabled={!canEdit}
                        onCheckedChange={(on) =>
                          void confirmed(popups.setStatus(p.id, on ? "active" : "draft"))
                        }
                        aria-label={t("admin.popups.list.toggleActiveNamed", { name: p.name })}
                      />
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex items-center justify-end gap-1">
                        <Button asChild variant="ghost" size="icon">
                          <Link
                            to="/admin/popups/$id"
                            params={{ id: p.id }}
                            title={openLabel}
                            aria-label={`${openLabel}: ${p.name}`}
                          >
                            {canEdit ? <Pencil /> : <Eye />}
                          </Link>
                        </Button>
                        {canEdit ? (
                          <>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              onClick={() => void duplicatePopup(p)}
                              title={t("admin.popups.list.duplicate")}
                              aria-label={`${t("admin.popups.list.duplicate")}: ${p.name}`}
                            >
                              <Copy />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="hover:text-destructive"
                              onClick={() => setPendingDelete(p)}
                              title={t("admin.popups.list.delete")}
                              aria-label={`${t("admin.popups.list.delete")}: ${p.name}`}
                            >
                              <Trash2 />
                            </Button>
                          </>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {popups.failed ? (
            <AdminLoadError
              className="border-t border-border"
              message={t("admin.popups.loadError")}
              retrying={popups.retrying}
              onRetry={() => void popups.retry()}
            />
          ) : null}
        </div>
      )}

      <div id="signup-popup-editor" className="scroll-mt-24">
        <SignupPopupContentSection readOnly={!canEdit} />
      </div>

      <Dialog open={createOpen} onOpenChange={(o) => !creating && setCreateOpen(o)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("admin.popups.newDialog.title")}</DialogTitle>
            <DialogDescription>{t("admin.popups.newDialog.desc")}</DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitCreate();
            }}
            className="space-y-3"
          >
            <div className="space-y-1.5">
              <Label htmlFor="popup-new-name">{t("admin.popups.newDialog.name")}</Label>
              <Input
                id="popup-new-name"
                autoFocus
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder={t("admin.popups.newDialog.placeholder")}
                maxLength={120}
                disabled={creating}
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateOpen(false)}
                disabled={creating}
              >
                {t("common.cancel")}
              </Button>
              <Button type="submit" disabled={!newName.trim() || creating}>
                {creating ? t("common.creating") : t("admin.popups.newDialog.submit")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={pendingDelete !== null}
        onOpenChange={(o) => !deleting && !o && setPendingDelete(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("admin.popups.deleteDialog.title")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("admin.popups.deleteDialog.desc", {
                name: pendingDelete?.name ?? "",
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                void confirmDelete();
              }}
              disabled={deleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleting ? t("common.deleting") : t("common.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
