// Controller hook for the Theme Design pane.
//
// Owns every draft slice (PL/EN theme design, carousel defaults, overlay
// typography), the editor UI state (edit/preview language, preview mode, active
// tab, live-sync), the live-preview mirroring into react-query, the persistence
// of all slices, and - crucially - the tenant-isolation guard.
//
// TENANT ISOLATION: reads are already scoped server-side by RLS
// (`tenant_id = current_tenant_id()`), so one workspace can never fetch
// another's rows. This hook adds the client-side half of that guarantee: if the
// active tenant changes within a session, every unsaved draft is dropped and
// the underlying queries are invalidated, so one company's in-progress edits or
// cached values can never bleed into another company's workspace.
import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  THEME_DESIGN_DEFAULTS,
  type ThemeDesign,
  type ThemeDesignLang,
  type ThemeDesignLangMode,
} from "@/lib/theme/themeDesign";
import {
  useAdminThemeDesign,
  useAdminThemeDesignLangMode,
  useLiveThemeDesignPreview,
} from "@/lib/theme/themeDesignAdmin";
import { CAROUSEL_DEFAULTS, type CarouselDefaults } from "@/lib/theme/carouselDefaults";
import { useAdminCarouselDefaults } from "@/lib/theme/carouselDefaultsAdmin";
import {
  adminPostLayoutSettingsQueryOptions,
  useAdminPostLayoutSettings,
  useSavePostLayoutSettings,
} from "@/hooks/usePostLayoutSettingsAdmin";
import { postLayoutSettingsQueryOptions } from "@/hooks/usePostLayoutSettings";
import { refreshServerSettings } from "@/lib/admin/siteSettingsCache.functions";
import { useDraft } from "@/lib/admin/useSettings";
import { notifyError } from "@/lib/notify";
import { useCurrentTenantId } from "@/lib/tenant";
import type { PostLayoutSettings } from "@/lib/postLayouts";
import { applyColor, applySectionPatch, diffChangedFields } from "../lib/mutations";
import type { PreviewMode, ThemeColorSetter, ThemeDesignSetter } from "../types";
import type { PreviewSection } from "../lib";
import type { SettingsReadState } from "@/components/admin/settings/SettingsLoadState";

export interface ThemeDesignDraftsController {
  loading: boolean;
  /** Odczyty z bazy, bez których formularz nie powstaje (błąd + ponowienie). */
  reads: readonly SettingsReadState[];
  /** Resolved tenant of the current workspace (null while loading). */
  tenantId: string | null;

  mode: ThemeDesignLangMode;
  onModeChange: (mode: ThemeDesignLangMode) => void;
  savingMode: boolean;

  editLang: ThemeDesignLang;
  setEditLang: (lang: ThemeDesignLang) => void;
  activeLang: ThemeDesignLang;

  /** The theme-design draft for the active language (null while loading). */
  draft: ThemeDesign | null;
  set: ThemeDesignSetter;
  setColor: ThemeColorSetter;

  carouselDraft: CarouselDefaults | null;
  setCarouselDraft: (next: CarouselDefaults) => void;

  overlayDraft: PostLayoutSettings | null;
  setOverlayDraft: (next: PostLayoutSettings) => void;

  liveSync: boolean;
  setLiveSync: (value: boolean) => void;
  previewLang: ThemeDesignLang;
  setPreviewLang: (lang: ThemeDesignLang) => void;
  previewMode: PreviewMode;
  setPreviewMode: (mode: PreviewMode) => void;
  activeTab: PreviewSection;
  setActiveTab: (tab: PreviewSection) => void;

  saveAll: () => void;
  restoreDefaults: () => void;
  saving: boolean;
}

/** Wpis czytany przez STRONĘ - tu trafia podgląd szkicu, nigdy stan z bazy. */
const OVERLAY_PREVIEW_KEY = postLayoutSettingsQueryOptions().queryKey;
const OVERLAY_ADMIN_KEY = adminPostLayoutSettingsQueryOptions().queryKey;

export function useThemeDesignDrafts(): ThemeDesignDraftsController {
  const queryClient = useQueryClient();
  const tenantId = useCurrentTenantId();

  const themePl = useAdminThemeDesign("pl");
  const themeEn = useAdminThemeDesign("en");
  const langMode = useAdminThemeDesignLangMode();
  const carousel = useAdminCarouselDefaults();
  const overlay = useAdminPostLayoutSettings();
  const saveOverlay = useSavePostLayoutSettings();

  const mode: ThemeDesignLangMode = langMode.query.data?.mode ?? "shared";

  // Language slot currently being edited. In "shared" mode PL is the single
  // source of truth for both languages.
  const [editLang, setEditLang] = useState<ThemeDesignLang>("pl");
  const activeLang: ThemeDesignLang = mode === "split" ? editLang : "pl";

  const [draftPl, setDraftPl] = useDraft(themePl.query.data, { dropMissing: true });
  const [draftEn, setDraftEn] = useDraft(themeEn.query.data, { dropMissing: true });
  const [carouselDraft, setCarouselDraft] = useDraft(carousel.query.data);
  const [overlayDraft, setOverlayDraft] = useDraft(overlay.data);

  const [liveSync, setLiveSync] = useState<boolean>(false);
  const [previewLang, setPreviewLang] = useState<ThemeDesignLang>("pl");
  const [previewMode, setPreviewMode] = useState<PreviewMode>("light");
  const [activeTab, setActiveTab] = useState<PreviewSection>("block-heading");

  // Tenant-isolation guard: drop unsaved drafts + invalidate reads when the
  // active tenant changes, so no cross-tenant data survives a workspace switch.
  const previousTenant = useRef<string | null>(tenantId);
  useEffect(() => {
    const prev = previousTenant.current;
    previousTenant.current = tenantId;
    if (prev !== null && tenantId !== null && prev !== tenantId) {
      setDraftPl(null);
      setDraftEn(null);
      setCarouselDraft(null);
      setOverlayDraft(null);
      queryClient.invalidateQueries({ queryKey: ["site_settings"] });
      queryClient.invalidateQueries({ queryKey: ["site_settings_public", "all"] });
      queryClient.invalidateQueries({ queryKey: OVERLAY_PREVIEW_KEY });
    }
  }, [tenantId, queryClient, setDraftPl, setDraftEn, setCarouselDraft, setOverlayDraft]);

  const draft: ThemeDesign | null = activeLang === "en" ? draftEn : draftPl;

  const setDraft = useCallback(
    (next: ThemeDesign) => {
      if (activeLang === "en") setDraftEn(next);
      else setDraftPl(next);
    },
    [activeLang, setDraftEn, setDraftPl],
  );

  // Live-mirror the effective draft into react-query so every consumer (CMS
  // canvases, public preview) reflects it instantly - restored on unmount.
  const livePreviewDraft = mode === "split" ? draft : draftPl;
  useLiveThemeDesignPreview(livePreviewDraft, liveSync, activeLang);

  // Live-mirror the overlay-typography draft into its cache without persisting.
  useEffect(() => {
    if (overlayDraft) queryClient.setQueryData(OVERLAY_PREVIEW_KEY, overlayDraft);
  }, [overlayDraft, queryClient]);
  // Po wyjściu z ekranu strona wraca do stanu z bazy, nie do migawki sprzed
  // podglądu - ta druga cofała na ekranie świeżo zapisane wartości.
  useEffect(
    () => () => {
      const stored = queryClient.getQueryData(OVERLAY_ADMIN_KEY);
      if (stored) queryClient.setQueryData(OVERLAY_PREVIEW_KEY, stored);
    },
    [queryClient],
  );

  const set = useCallback<ThemeDesignSetter>(
    (key, patch) => {
      if (!draft) return;
      setDraft(applySectionPatch(draft, key, patch));
    },
    [draft, setDraft],
  );

  const setColor = useCallback<ThemeColorSetter>(
    (section, field, value) => {
      if (!draft) return;
      setDraft(applyColor(draft, previewMode, section, field, value));
    },
    [draft, previewMode, setDraft],
  );

  const onModeChange = (next: ThemeDesignLangMode) => langMode.save({ mode: next });

  const saveAll = () => {
    if (draftPl) themePl.save(draftPl);
    if (mode === "split" && draftEn) themeEn.save(draftEn);
    if (carouselDraft) carousel.save(carouselDraft);
    // Overlay typography: push only the fields that changed vs. the server
    // snapshot so unrelated columns are never overwritten.
    if (overlay.data && overlayDraft) {
      const patch = diffChangedFields(overlayDraft, overlay.data);
      if (patch) {
        saveOverlay.mutate(patch, {
          onSuccess: refreshServerSettings,
          onError: (error) => notifyError(error.message),
        });
      }
    }
  };

  const restoreDefaults = useCallback(() => {
    setDraft(THEME_DESIGN_DEFAULTS);
    setCarouselDraft(CAROUSEL_DEFAULTS);
  }, [setDraft, setCarouselDraft]);

  const reads = [themePl.query, themeEn.query, langMode.query, carousel.query, overlay];
  const loading = !langMode.query.data || !draftPl || !draftEn || !carouselDraft || !overlayDraft;

  const saving = themePl.isSaving || themeEn.isSaving || carousel.isSaving || saveOverlay.isPending;

  return {
    loading,
    reads,
    tenantId,
    mode,
    onModeChange,
    savingMode: langMode.isSaving,
    editLang,
    setEditLang,
    activeLang,
    draft,
    set,
    setColor,
    carouselDraft,
    setCarouselDraft,
    overlayDraft,
    setOverlayDraft,
    liveSync,
    setLiveSync,
    previewLang,
    setPreviewLang,
    previewMode,
    setPreviewMode,
    activeTab,
    setActiveTab,
    saveAll,
    restoreDefaults,
    saving,
  };
}
