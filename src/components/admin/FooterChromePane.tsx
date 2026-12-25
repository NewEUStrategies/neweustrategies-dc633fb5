import { useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { toastError } from "@/lib/toastError";
import { Save, Loader2 } from "@/lib/lucide-shim";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-admin-panes-misc";
import { SettingsLoadState } from "@/components/admin/settings/SettingsLoadState";
import { useCanSaveSettings } from "@/lib/admin/settingsAccess";
import {
  editsOrWholeForm,
  settingRowObject,
  useAdminSettingRow,
} from "@/lib/admin/useAdminSettingRow";
import { useDraft } from "@/lib/admin/useSettings";
import {
  FooterChromeSchema,
  defaultFooterChrome,
  type FooterChrome,
  type FooterLayout as FooterLayoutT,
} from "@/lib/theme/footerSettings";

const withDefaults = (chrome: unknown) => ({
  ...defaultFooterChrome(),
  ...settingRowObject(chrome),
});
const isReadable = (chrome: unknown) => FooterChromeSchema.safeParse(withDefaults(chrome)).success;

const chromeFromRow = (raw: unknown): FooterChrome => {
  const parsed = FooterChromeSchema.safeParse(withDefaults(settingRowObject(raw).chrome));
  return parsed.success ? parsed.data : defaultFooterChrome();
};

export function FooterChromePane() {
  const { t } = useTranslation();
  const canSave = useCanSaveSettings("admin");
  const { query, save } = useAdminSettingRow("footer", settingRowObject, {
    onSaved: () => toast.success(t("adminPanesMisc.savedToast")),
    onError: (e) => toastError(e, "save"),
  });
  const loaded = useMemo(() => (query.data ? chromeFromRow(query.data) : undefined), [query.data]);
  const [c, setC] = useDraft(loaded);

  // W tym samym wierszu mieszka dokument buildera stopki.
  const persist = (next: FooterChrome) =>
    save.mutate((current) => ({
      ...current,
      chrome: editsOrWholeForm(current.chrome, loaded, next, isReadable),
    }));

  if (!c) return <SettingsLoadState reads={[query]} loadingLabel={t("adminPanesMisc.loading")} />;
  const upd = (p: Partial<FooterChrome>) => setC({ ...c, ...p });

  return (
    <div className="space-y-4 max-w-2xl">
      <div className="grid sm:grid-cols-2 gap-4">
        <div>
          <Label>Layout</Label>
          <Select
            value={c.layout}
            onValueChange={(v: string) => upd({ layout: v as FooterLayoutT })}
          >
            <SelectTrigger aria-label="Layout">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="default">Default</SelectItem>
              <SelectItem value="centered">Centered</SelectItem>
              <SelectItem value="minimal">Minimal</SelectItem>
              <SelectItem value="dark">Dark</SelectItem>
              <SelectItem value="light">Light</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="flex items-end gap-3">
          <div className="flex items-center gap-2">
            <Switch
              checked={c.show_separator}
              onCheckedChange={(v) => upd({ show_separator: v })}
              id="sep"
            />
            <Label htmlFor="sep">Separator</Label>
          </div>
          <div className="flex items-center gap-2">
            <Switch checked={c.show_year} onCheckedChange={(v) => upd({ show_year: v })} id="yr" />
            <Label htmlFor="yr">{t("adminPanesMisc.footer.showYear")}</Label>
          </div>
        </div>
      </div>

      <div className="grid sm:grid-cols-2 gap-4">
        <div>
          <Label>Copyright (PL)</Label>
          <Input
            aria-label="Copyright (PL)"
            value={c.copyright_pl}
            onChange={(e) => upd({ copyright_pl: e.target.value })}
            placeholder={t("adminPanesMisc.footer.copyrightPlaceholderPl")}
            maxLength={500}
          />
        </div>
        <div>
          <Label>Copyright (EN)</Label>
          <Input
            aria-label="Copyright (EN)"
            value={c.copyright_en}
            onChange={(e) => upd({ copyright_en: e.target.value })}
            placeholder="© {year} Site name"
            maxLength={500}
          />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        {t("adminPanesMisc.footer.helperPre")}
        <code>{"{year}"}</code>
        {t("adminPanesMisc.footer.helperPost")}
      </p>

      <div className="grid sm:grid-cols-2 gap-4">
        <div className="flex items-center gap-2">
          <Switch
            checked={c.back_to_top}
            onCheckedChange={(v) => upd({ back_to_top: v })}
            id="btt"
          />
          <Label htmlFor="btt">{t("adminPanesMisc.footer.backToTop")}</Label>
        </div>
        <div>
          <Label>{t("adminPanesMisc.footer.threshold")}</Label>
          <Input
            aria-label={t("adminPanesMisc.footer.threshold")}
            type="number"
            min={0}
            max={5000}
            value={c.back_to_top_threshold_px}
            onChange={(e) => upd({ back_to_top_threshold_px: Number(e.target.value) || 0 })}
            disabled={!c.back_to_top}
          />
        </div>
      </div>

      <Button onClick={() => persist(c)} disabled={save.isPending || !canSave}>
        {save.isPending ? (
          <>
            <Loader2 className="w-4 h-4 mr-2 animate-spin" /> {t("adminPanesMisc.saving")}
          </>
        ) : (
          <>
            <Save className="w-4 h-4 mr-2" /> {t("common.save")}
          </>
        )}
      </Button>
    </div>
  );
}
