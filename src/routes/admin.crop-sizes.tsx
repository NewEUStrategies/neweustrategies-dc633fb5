// Admin route: globalne definicje custom crop sizes per tenant.
// Każdy preset (np. "card 4:3 - 800x600") jest dostępny w admin
// editorach oraz wpływa na URL-e generowane przez buildTransformedImageUrl.
import { createFileRoute } from "@tanstack/react-router";
import { errorMessageOf } from "@/lib/errors/errorMessage";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { ensureI18n as ensureAdminCropSizesI18n } from "@/lib/i18n-admin-crop-sizes";
import { adminToast } from "@/lib/adminToasts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useRequiredTenant } from "@/hooks/useAuth";
import { useServerFn } from "@tanstack/react-start";
import { regenerateThumbnails } from "@/lib/media.functions";
import {
  listCropSizes,
  upsertCropSize,
  deleteCropSize,
  type CropSize,
  type CropSizeDraft,
} from "@/lib/cropSizesAdmin";

import { confirmDialog } from "@/lib/appDialogs";
import { adminPageHead } from "@/lib/adminPageHead";
import { useCanSaveSettings } from "@/lib/admin/settingsAccess";
import { ContentAccessNotice } from "@/components/admin/content/ContentAccessNotice";
import { AdminLoadError } from "@/components/admin/molecules/AdminLoadError";
import { AdminPageHeader } from "@/components/admin/shell/AdminPageHeader";

export const Route = createFileRoute("/admin/crop-sizes")({
  component: CropSizesAdmin,
  head: () =>
    adminPageHead(
      "Rozmiary kadrów",
      "Proporcje i rozmiary, w których serwis podaje obrazy z biblioteki mediów.",
    ),
  errorComponent: ({ error }) => <div role="alert">{errorMessageOf(error)}</div>,
  notFoundComponent: () => <div>404</div>,
});

const DEFAULT_DRAFT: CropSizeDraft = {
  name: "",
  ratio_w: 16,
  ratio_h: 9,
  width: 1280,
  height: 720,
  position: 10,
};

function CropSizesAdmin() {
  // Rejestracja słowników w chunku trasy (nie w entry) - patrz lib/i18n-*.
  ensureAdminCropSizesI18n();
  const { t } = useTranslation();
  const tenantId = useRequiredTenant();
  const qc = useQueryClient();
  const fieldId = useId();
  const canEdit = useCanSaveSettings("editor");
  const list = useQuery({
    queryKey: ["cropSizes", tenantId] as const,
    queryFn: () => listCropSizes(tenantId),
  });
  const sizes = list.data ?? [];

  const [draft, setDraft] = useState<CropSizeDraft & { id?: string }>(DEFAULT_DRAFT);
  const [saving, setSaving] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [regenStatus, setRegenStatus] = useState<string | null>(null);
  const regen$ = useServerFn(regenerateThumbnails);
  const refresh = () => qc.invalidateQueries({ queryKey: ["cropSizes"] });

  const regenerate = async () => {
    setRegenStatus(null);
    setRegenerating(true);
    try {
      const r = await regen$({ data: { limit: 100 } });
      setRegenStatus(
        t("adminCropSizes.regenStatus", {
          media: r.media,
          sizes: r.sizes,
          ok: r.ok,
          failed: r.failed,
        }),
      );
      toast.success(adminToast.prewarmDone());
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setRegenerating(false);
    }
  };

  const save = async () => {
    if (!draft.name.trim()) {
      toast.error(adminToast.nameRequired());
      return;
    }
    setSaving(true);
    try {
      await upsertCropSize(tenantId, draft);
      toast.success(adminToast.saved());
      setDraft(DEFAULT_DRAFT);
      refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  const edit = (s: CropSize) =>
    setDraft({
      id: s.id,
      name: s.name,
      ratio_w: s.ratio_w,
      ratio_h: s.ratio_h,
      width: s.width,
      height: s.height,
      position: s.position,
    });

  const remove = async (id: string) => {
    if (
      !(await confirmDialog({
        title: t("adminCropSizes.removeConfirmTitle"),
        destructive: true,
        confirmLabel: t("adminCropSizes.removeConfirmLabel"),
      }))
    )
      return;
    try {
      await deleteCropSize(id);
      // Formularz nie może dalej wskazywać usuniętego presetu - zapis by go odtworzył.
      setDraft((d) => (d.id === id ? DEFAULT_DRAFT : d));
      refresh();
      toast.success(adminToast.deleted());
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="max-w-4xl space-y-4">
      <AdminPageHeader
        className="mb-0"
        title={t("adminCropSizes.pageTitle")}
        description={t("adminCropSizes.intro")}
        actions={
          canEdit ? (
            <Button variant="outline" onClick={regenerate} disabled={regenerating}>
              {regenerating ? t("adminCropSizes.regenerating") : t("adminCropSizes.regenerate")}
            </Button>
          ) : null
        }
      />
      {canEdit ? null : <ContentAccessNotice reason="editor" />}
      {regenStatus ? (
        <p role="status" className="m-0 text-muted-foreground">
          {regenStatus}
        </p>
      ) : null}

      {canEdit ? (
        <section className="space-y-3 rounded-lg border border-border bg-card">
          <h2 className="m-0">
            {draft.id ? t("adminCropSizes.sectionEdit") : t("adminCropSizes.sectionNew")}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <Label htmlFor={`${fieldId}-name`}>{t("adminCropSizes.name")}</Label>
              <Input
                id={`${fieldId}-name`}
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                placeholder={t("adminCropSizes.namePlaceholder")}
              />
            </div>
            <div>
              <Label htmlFor={`${fieldId}-ratioW`}>{t("adminCropSizes.ratioW")}</Label>
              <Input
                id={`${fieldId}-ratioW`}
                type="number"
                min={1}
                value={draft.ratio_w}
                onChange={(e) =>
                  setDraft({ ...draft, ratio_w: Math.max(1, Number(e.target.value) || 1) })
                }
              />
            </div>
            <div>
              <Label htmlFor={`${fieldId}-ratioH`}>{t("adminCropSizes.ratioH")}</Label>
              <Input
                id={`${fieldId}-ratioH`}
                type="number"
                min={1}
                value={draft.ratio_h}
                onChange={(e) =>
                  setDraft({ ...draft, ratio_h: Math.max(1, Number(e.target.value) || 1) })
                }
              />
            </div>
            <div>
              <Label htmlFor={`${fieldId}-width`}>{t("adminCropSizes.width")}</Label>
              <Input
                id={`${fieldId}-width`}
                type="number"
                min={16}
                max={4096}
                value={draft.width}
                onChange={(e) =>
                  setDraft({ ...draft, width: Math.max(16, Number(e.target.value) || 16) })
                }
              />
            </div>
            <div>
              <Label htmlFor={`${fieldId}-height`}>{t("adminCropSizes.height")}</Label>
              <Input
                id={`${fieldId}-height`}
                type="number"
                min={16}
                max={4096}
                value={draft.height}
                onChange={(e) =>
                  setDraft({ ...draft, height: Math.max(16, Number(e.target.value) || 16) })
                }
              />
            </div>
            <div>
              <Label htmlFor={`${fieldId}-order`}>{t("adminCropSizes.order")}</Label>
              <Input
                id={`${fieldId}-order`}
                type="number"
                value={draft.position}
                onChange={(e) => setDraft({ ...draft, position: Number(e.target.value) || 0 })}
              />
            </div>
          </div>
          <div className="flex gap-2">
            <Button onClick={save} disabled={saving}>
              {t("common.save")}
            </Button>
            {draft.id && (
              <Button variant="outline" onClick={() => setDraft(DEFAULT_DRAFT)}>
                {t("common.cancel")}
              </Button>
            )}
          </div>
        </section>
      ) : null}

      <section className="space-y-2">
        <h2 className="m-0">
          {list.data
            ? t("adminCropSizes.presets", { count: sizes.length })
            : t("adminCropSizes.presetsHeading")}
        </h2>
        {list.isError && !list.data ? (
          <AdminLoadError retrying={list.isFetching} onRetry={() => void list.refetch()} />
        ) : !list.data ? (
          <p className="text-muted-foreground">{t("admin.loading")}</p>
        ) : (
          <ul className="m-0 list-none divide-y divide-border rounded-md border border-border bg-card p-0">
            {sizes.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-3 px-3 py-2">
                <div className="min-w-0">
                  <strong>{s.name}</strong>{" "}
                  <span className="text-muted-foreground">
                    {s.ratio_w}:{s.ratio_h} - {s.width}×{s.height}px
                  </span>
                </div>
                {canEdit ? (
                  <div className="flex shrink-0 gap-1">
                    <Button variant="outline" onClick={() => edit(s)}>
                      {t("adminCropSizes.edit")}
                    </Button>
                    <Button
                      variant="ghost"
                      className="text-destructive"
                      onClick={() => remove(s.id)}
                    >
                      {t("adminCropSizes.remove")}
                    </Button>
                  </div>
                ) : null}
              </li>
            ))}
            {sizes.length === 0 && (
              <li className="px-3 py-3 text-muted-foreground">{t("adminCropSizes.empty")}</li>
            )}
          </ul>
        )}
      </section>
    </div>
  );
}
