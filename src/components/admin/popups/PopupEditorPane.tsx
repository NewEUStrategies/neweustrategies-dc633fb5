// Popup editor: the full visual Builder (scope "popup") + display settings.
// The popup document and settings live in builder_popups; Save persists both.
// Zapis jest ręczny (bez autosave), więc guard niezapisanych zmian porównuje
// bieżący stan z migawką z ostatniego zapisu - wyjście z edytora lub
// zamknięcie karty z brudnym stanem wymaga potwierdzenia.
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { useUnsavedChangesGuard } from "@/hooks/useUnsavedChangesGuard";
import { Builder } from "@/components/admin/builder/Builder";
import { PopupSettingsPane } from "./PopupSettingsPane";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ArrowLeft, Save } from "@/lib/lucide-shim";
import { AdminPageHeader } from "@/components/admin/shell/AdminPageHeader";
import { AdminLoadError } from "@/components/admin/molecules/AdminLoadError";
import { ContentAccessNotice } from "@/components/admin/content/ContentAccessNotice";
import { BuilderRenderer } from "@/components/builder/organisms/BuilderRenderer";
import { useCanSaveSettings } from "@/lib/admin/settingsAccess";
import type { BuilderDocument } from "@/lib/builder/types";
import {
  POPUP_WIDTH_PX,
  usePopupEditor,
  type PopupSettings,
  type PopupStatus,
} from "@/lib/builder/popups";
import { useAdminLang } from "@/lib/builder/labelsEn";

export function PopupEditorPane({ popupId }: { popupId: string }) {
  const { t } = useTranslation();
  const { popup, loading, failed, retrying, retry, save } = usePopupEditor(popupId);
  // `builder_popups` zapisuje administrator lub redaktor; autor dostaje podgląd.
  const canEdit = useCanSaveSettings("editor");

  const [name, setName] = useState("");
  const [status, setStatus] = useState<PopupStatus>("draft");
  const [doc, setDoc] = useState<BuilderDocument | null>(null);
  const [settings, setSettings] = useState<PopupSettings | null>(null);
  const [saving, setSaving] = useState(false);
  // Seed the canvas language from the admin UI language so an English admin
  // does not land on the Polish content tab (and Polish editor chrome).
  const adminLang = useAdminLang();
  const [lang, setLang] = useState<"pl" | "en">(adminLang);
  // Migawka stanu z ostatniego zapisu (null = rekord jeszcze nie zaladowany).
  const [savedSnapshot, setSavedSnapshot] = useState<string | null>(null);

  // Seed local editing state once the record arrives.
  useEffect(() => {
    if (!popup || doc) return;
    setName(popup.name);
    setStatus(popup.status);
    setDoc(popup.builder_data);
    setSettings(popup.settings);
    setSavedSnapshot(
      JSON.stringify({
        name: popup.name,
        status: popup.status,
        doc: popup.builder_data,
        settings: popup.settings,
      }),
    );
  }, [popup, doc]);

  const currentSnapshot = useMemo(
    () => JSON.stringify({ name, status, doc, settings }),
    [name, status, doc, settings],
  );
  const isDirty = savedSnapshot !== null && currentSnapshot !== savedSnapshot;
  // Tab close / route change with unsaved edits -> confirmation prompt.
  useUnsavedChangesGuard(canEdit && (isDirty || saving));

  const onSave = useCallback(async () => {
    if (!doc || !settings) return;
    setSaving(true);
    const ok = await save({ name: name.trim() || "Popup", status, builder_data: doc, settings });
    setSaving(false);
    if (ok) {
      setSavedSnapshot(JSON.stringify({ name, status, doc, settings }));
      toast.success(t("admin.popups.saved"));
    } else {
      toast.error(t("admin.popups.saveError"));
    }
  }, [doc, settings, name, status, save, t]);

  // Kolejność warunków jest tu zachowaniem: „ładowanie" MUSI być sprawdzone
  // tylko na `loading`. Wcześniej pierwszy warunek łapał też `!popup && !doc`,
  // przez co gałąź „nie znaleziono" była NIEOSIĄGALNA (dokument zapełnia się
  // wyłącznie z wczytanego rekordu) - operator wchodzący w usunięty albo obcy
  // popup patrzył na „Ładowanie..." bez końca i bez drogi powrotu.
  const back = (
    <Link to="/admin/popups" className="inline-flex items-center gap-1 hover:text-foreground">
      <ArrowLeft className="size-3.5 shrink-0" /> {t("admin.popups.backToList")}
    </Link>
  );
  if (loading) {
    return (
      <>
        <AdminPageHeader title={t("admin.popups.title")} back={back} />
        <p className="text-muted-foreground">{t("admin.popups.loading")}</p>
      </>
    );
  }
  if (!popup) {
    return (
      <>
        <AdminPageHeader title={t("admin.popups.title")} back={back} />
        {failed ? (
          <AdminLoadError
            message={t("admin.popups.loadOneError")}
            retrying={retrying}
            onRetry={() => void retry()}
          />
        ) : (
          <p className="text-muted-foreground">{t("admin.popups.notFound")}</p>
        )}
      </>
    );
  }
  if (!doc || !settings) return null;

  if (!canEdit) {
    const statusKey = { draft: "statusDraft", active: "statusActive", archived: "statusArchived" }[
      status
    ];
    return (
      <div className="space-y-4">
        <AdminPageHeader
          className="mb-0"
          title={name}
          back={back}
          meta={<span className="text-muted-foreground">{t(`admin.popups.${statusKey}`)}</span>}
        />
        <ContentAccessNotice reason="editor" />
        <Tabs defaultValue="preview">
          <TabsList className="w-auto">
            <TabsTrigger value="preview">{t("admin.preview")}</TabsTrigger>
            <TabsTrigger value="settings">{t("admin.popups.tabSettings")}</TabsTrigger>
          </TabsList>
          <TabsContent value="preview" className="mt-3">
            {/* Podgląd bez reakcji: przyciski i formularze popupu działają tylko na stronie. */}
            <div inert className="max-w-4xl rounded-md border border-border bg-background">
              <BuilderRenderer doc={doc} lang={lang} />
            </div>
          </TabsContent>
          <TabsContent value="settings" className="mt-3">
            <fieldset disabled className="m-0 min-w-0 border-0 p-0">
              <PopupSettingsPane value={settings} onChange={setSettings} />
            </fieldset>
          </TabsContent>
        </Tabs>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <AdminPageHeader
        className="mb-0"
        title={popup.name}
        back={back}
        actions={
          <Button onClick={() => void onSave()} disabled={saving}>
            <Save />
            {saving ? t("admin.popups.saving") : t("admin.popups.save")}
          </Button>
        }
      />
      <div className="flex flex-wrap items-center gap-2">
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="w-full sm:w-80"
          placeholder={t("admin.popups.namePlaceholder")}
          aria-label={t("admin.popups.namePlaceholder")}
        />
        <Select value={status} onValueChange={(v) => setStatus(v as PopupStatus)}>
          <SelectTrigger className="w-full sm:w-40" aria-label={t("admin.popups.statusLabel")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="draft">{t("admin.popups.statusDraft")}</SelectItem>
            <SelectItem value="active">{t("admin.popups.statusActive")}</SelectItem>
            <SelectItem value="archived">{t("admin.popups.statusArchived")}</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <Tabs defaultValue="builder">
        <TabsList className="w-auto">
          <TabsTrigger value="builder">{t("admin.popups.tabBuilder")}</TabsTrigger>
          <TabsTrigger value="settings">{t("admin.popups.tabSettings")}</TabsTrigger>
        </TabsList>
        <TabsContent value="builder" className="mt-3">
          <Builder
            value={doc}
            onChange={setDoc}
            lang={lang}
            onLangChange={setLang}
            hideChrome
            scope="popup"
            frameWidth={POPUP_WIDTH_PX[settings.width]}
          />
        </TabsContent>
        <TabsContent value="settings" className="mt-3">
          <PopupSettingsPane value={settings} onChange={setSettings} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
