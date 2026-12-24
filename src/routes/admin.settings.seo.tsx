// Site-wide SEO / GEO / AEO settings tab (/admin/settings/seo). One
// site_settings blob ("seo") consumed by the public head() (title suffix,
// twitter:site, publisher logo), the homepage entity JSON-LD (sameAs), the
// feeds, the news sitemap and the robots.txt AI-crawler policy.
import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { useSettings, useDraft } from "@/lib/admin/useSettings";
import { Field, Text, NumberInput, Checkbox } from "@/components/admin/settings/fields";
import { SettingsLoadState } from "@/components/admin/settings/SettingsLoadState";
import { SettingsSaveBar } from "@/components/admin/settings/SettingsSaveBar";
import { ensureI18n as ensureSettingsGuardI18n } from "@/lib/i18n-admin-settings-guard";
import { ImageSlot } from "@/components/admin/ImageSlot";
import { LinkedSourceHeader, LinkedImagePreview } from "@/components/admin/settings/LinkedSource";
import { SeoEcosystemPanel } from "@/components/admin/seo/SeoEcosystemPanel";
import {
  DEFAULT_SEO_SETTINGS,
  RSS_ITEM_COUNT,
  SAME_AS_LIMIT,
  SEO_SETTINGS_KEY,
  splitProfileUrls,
  type SeoSettings,
} from "@/lib/seo/settings";
import { SITE_NAME } from "@/lib/seo/meta";

type ThemeLogo = { main?: string; organization?: string };
type ThemeOptionsShape = { logo?: ThemeLogo };
const THEME_OPTIONS_DEFAULTS: ThemeOptionsShape = { logo: {} };

export const Route = createFileRoute("/admin/settings/seo")({
  component: SeoSettingsTab,
  head: () => ({ meta: [{ title: "SEO - Ustawienia" }] }),
});

/** Tekst pola jako dozwolona liczba pozycji RSS albo `null`. */
function parseRssCount(text: string): number | null {
  const count = text.trim() === "" ? NaN : Number(text);
  return Number.isInteger(count) && count >= RSS_ITEM_COUNT.min && count <= RSS_ITEM_COUNT.max
    ? count
    : null;
}

function SeoSettingsTab() {
  ensureSettingsGuardI18n();
  const { t } = useTranslation();
  const { query, save } = useSettings<SeoSettings>(SEO_SETTINGS_KEY, DEFAULT_SEO_SETTINGS);
  const themeOptions = useSettings<ThemeOptionsShape>("theme_options", THEME_OPTIONS_DEFAULTS);
  const themeLogo = themeOptions.query.data?.logo ?? {};
  const publisherLogoSource = themeLogo.organization || themeLogo.main || "";
  const [draft, setDraft] = useDraft<SeoSettings>(query.data);

  // Surowy tekst w trakcie pisania: przycinanie do zakresu przy każdym znaku
  // zamieniało wpisywane „45" w „55". Do szkicu trafia dopiero poprawna liczba.
  const [rssText, setRssText] = useState<string | null>(null);
  // Błędy pokazujemy po wyjściu z pola albo przy zapisie, nie w połowie pisania.
  const [checked, setChecked] = useState({ rss: false, sameAs: false });

  if (!draft) return <SettingsLoadState reads={[query]} />;
  const set = <K extends keyof SeoSettings>(k: K, v: SeoSettings[K]) =>
    setDraft({ ...draft, [k]: v });

  const rssValue = rssText ?? String(draft.rss_item_count);
  const rssInvalid = parseRssCount(rssValue) === null;
  // W szkicu leżą surowe linie pola; adresami stają się przy zapisie.
  const sameAs = splitProfileUrls(draft.organization_same_as);
  const sameAsError =
    sameAs.invalid.length > 0
      ? t("adminSettingsGuard.seoForm.sameAsInvalid", { lines: sameAs.invalid.join(", ") })
      : sameAs.urls.length > SAME_AS_LIMIT
        ? t("adminSettingsGuard.seoForm.sameAsTooMany", {
            limit: SAME_AS_LIMIT,
            count: sameAs.urls.length,
          })
        : null;
  const showRssError = checked.rss && rssInvalid;
  const showSameAsError = checked.sameAs && sameAsError !== null;

  const submit = () => {
    setChecked({ rss: true, sameAs: true });
    if (rssInvalid || sameAsError !== null) {
      toast.error(t("adminSettingsGuard.seoForm.fixFirst"));
      return;
    }
    const next = { ...draft, organization_same_as: sameAs.urls };
    setDraft(next);
    setRssText(null);
    save.mutate(next);
  };

  return (
    <div>
      <h2 className="text-lg font-semibold mb-1">{t("admin.seoSettings.title")}</h2>
      <p className="text-xs text-muted-foreground mb-4">{t("admin.seoSettings.subtitle")}</p>

      <h3 className="text-sm font-semibold mt-6 mb-1">{t("admin.seoSettings.sectionTitles")}</h3>
      <Field
        label={t("admin.seoSettings.titleSuffix")}
        hint={t("admin.seoSettings.titleSuffixHint")}
      >
        <div className="space-y-2">
          <Checkbox
            label={t("admin.seoSettings.titleSuffixEnabled")}
            checked={draft.title_suffix_enabled}
            onChange={(v) => set("title_suffix_enabled", v)}
          />
          <Text
            value={draft.title_suffix}
            onChange={(e) => set("title_suffix", e.target.value)}
            placeholder={SITE_NAME}
            maxLength={120}
          />
        </div>
      </Field>

      <h3 className="text-sm font-semibold mt-6 mb-1">{t("admin.seoSettings.sectionFeeds")}</h3>
      <Field label={t("admin.seoSettings.rss")} hint={t("admin.seoSettings.rssHint")}>
        <div className="flex flex-wrap items-center gap-4">
          <label className="inline-flex items-center gap-2 text-sm">
            {t("admin.seoSettings.rssCount")}
            <NumberInput
              aria-label={t("admin.seoSettings.rssCount")}
              value={rssValue}
              min={RSS_ITEM_COUNT.min}
              max={RSS_ITEM_COUNT.max}
              aria-invalid={showRssError}
              aria-describedby={showRssError ? "seo-rss-count-error" : undefined}
              onChange={(e) => {
                const count = parseRssCount(e.target.value);
                setRssText(e.target.value);
                if (count !== null) set("rss_item_count", count);
              }}
              onBlur={() => setChecked((c) => ({ ...c, rss: true }))}
            />
          </label>
        </div>
        {showRssError && (
          <p id="seo-rss-count-error" role="alert" className="mt-2 text-xs text-destructive">
            {t("adminSettingsGuard.seoForm.rssCount", RSS_ITEM_COUNT)}
          </p>
        )}
      </Field>
      <Field
        label={t("admin.seoSettings.newsSitemap")}
        hint={t("admin.seoSettings.newsSitemapHint")}
      >
        <div className="space-y-2">
          <Text
            value={draft.news_publication_name}
            onChange={(e) => set("news_publication_name", e.target.value)}
            placeholder={SITE_NAME}
            maxLength={120}
          />
          <p className="text-[11px] text-muted-foreground">{t("admin.seoSettings.newsNameHint")}</p>
        </div>
      </Field>

      {/* Przełączniki plików (RSS, Google News, llms.txt), crawlery AI i podgląd
          robots.txt - wspólny organizm z zakładką „Tytuł i opis serwisu". */}
      <SeoEcosystemPanel
        settings={draft}
        onChange={(patch) => setDraft({ ...draft, ...patch })}
        host="seo"
      />

      <h3 className="text-sm font-semibold mt-6 mb-1">{t("admin.seoSettings.sectionEntity")}</h3>
      <Field
        label={t("admin.seoSettings.publisherLogo")}
        hint={t("admin.seoSettings.publisherLogoHint")}
      >
        <LinkedSourceHeader
          sourceLabel={t("admin.linkedSource.themeOptionsOrgLogo")}
          sourceHref="/admin/theme-options#logo"
          sourceValue={publisherLogoSource}
          preview={<LinkedImagePreview src={publisherLogoSource} />}
          hint={t("admin.linkedSource.overrideHint")}
        />
        <ImageSlot
          label=""
          value={draft.publisher_logo_url || publisherLogoSource}
          onChange={(v) => set("publisher_logo_url", v)}
          folder="branding"
        />
      </Field>
      <Field
        label={t("admin.seoSettings.sameAs")}
        hint={t("admin.seoSettings.sameAsHint")}
        htmlFor="seo-same-as"
      >
        <textarea
          id="seo-same-as"
          value={draft.organization_same_as.join("\n")}
          onChange={(e) => set("organization_same_as", e.target.value.split("\n"))}
          onBlur={() => setChecked((c) => ({ ...c, sameAs: true }))}
          aria-invalid={showSameAsError}
          aria-describedby={showSameAsError ? "seo-same-as-error" : undefined}
          rows={4}
          placeholder={"https://www.linkedin.com/company/…\nhttps://x.com/…"}
          className="w-full bg-background border border-border rounded-md px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-brand"
        />
        {showSameAsError && (
          <p id="seo-same-as-error" role="alert" className="mt-2 text-xs text-destructive">
            {sameAsError}
          </p>
        )}
      </Field>
      <Field
        label={t("admin.seoSettings.twitterSite")}
        hint={t("admin.seoSettings.twitterSiteHint")}
      >
        <Text
          value={draft.twitter_site}
          onChange={(e) => set("twitter_site", e.target.value)}
          placeholder="@neweustrategies"
          maxLength={60}
        />
      </Field>

      <SettingsSaveBar saving={save.isPending} onSave={submit} />
    </div>
  );
}
