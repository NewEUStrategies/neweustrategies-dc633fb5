import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useSettings, useDraft } from "@/lib/admin/useSettings";
import { SettingsLoadState } from "@/components/admin/settings/SettingsLoadState";
import { SettingsSaveBar } from "@/components/admin/settings/SettingsSaveBar";
import { Field, Text } from "@/components/admin/settings/fields";

type General = {
  site_name: string;
  tagline: string;
};

const DEFAULTS: General = {
  site_name: "",
  tagline: "",
};

export const Route = createFileRoute("/admin/settings/general")({
  component: GeneralSettings,
});

function GeneralSettings() {
  const { t } = useTranslation();
  const { query, save } = useSettings<General>("general", DEFAULTS);
  const [draft, setDraft] = useDraft(query.data);

  if (!draft) return <SettingsLoadState reads={[query]} />;

  const set = <K extends keyof General>(k: K, v: General[K]) => setDraft({ ...draft, [k]: v });

  return (
    <div>
      <h2 className="font-display text-xl mb-4">{t("admin.general.title")}</h2>

      <Field label={t("admin.general.siteName")}>
        <Text value={draft.site_name} onChange={(e) => set("site_name", e.target.value)} />
      </Field>
      <Field label={t("admin.general.tagline")} hint={t("admin.general.taglineHint")}>
        <Text value={draft.tagline} onChange={(e) => set("tagline", e.target.value)} />
      </Field>
      <SettingsSaveBar saving={save.isPending} onSave={() => save.mutate(draft)} />
    </div>
  );
}
