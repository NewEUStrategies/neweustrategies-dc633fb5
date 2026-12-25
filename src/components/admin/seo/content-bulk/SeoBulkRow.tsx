// Molekuła: jedna treść w trybie edycji zbiorczej - tytuł i opis SEO wybranego
// języka oraz to, co stoi na drodze do zapisu.
//
// `memo`: na stronie listy jest sto takich wierszy, a pisanie w jednym polu ma
// odrysować jeden wiersz, nie całą listę.
import { memo, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "@tanstack/react-router";
import { StatusBadge } from "@/components/admin/atoms/StatusBadge";
import { SeoTextField } from "@/components/admin/seo/SeoTextField";
import { Button } from "@/components/ui/button";
import type { SeoBulkFailure } from "@/lib/content.functions";
import {
  SEO_BULK_FIELDS,
  seoBulkMaxChars,
  type SeoBulkChange,
  type SeoBulkField,
  type SeoBulkItem,
  type SeoBulkLang,
} from "@/lib/seo/seoBulkEdit";
import { resolveSerpText } from "@/lib/seo/serpText";
import type { SeoSettings } from "@/lib/seo/settings";

const PROBLEM_KEY: Record<SeoBulkFailure, string> = {
  conflict: "adminSeoBulk.conflict",
  forbidden: "adminSeoBulk.forbidden",
  disclosure: "adminSeoBulk.disclosure",
  error: "adminSeoBulk.error",
};

const langOf = (field: SeoBulkField) => (field.endsWith("_en") ? "EN" : "PL");
const NO_OVERRIDE = { pl: null, en: null };

export interface SeoBulkRowProps {
  item: SeoBulkItem;
  change: SeoBulkChange | undefined;
  lang: SeoBulkLang;
  settings: SeoSettings;
  homepage: boolean;
  onEdit: (item: SeoBulkItem, field: SeoBulkField, value: string | null) => void;
  onSettle: (item: SeoBulkItem) => void;
  onDrop: (item: SeoBulkItem) => void;
  onUseMine: (item: SeoBulkItem) => void;
}

export const SeoBulkRow = memo(function SeoBulkRow({
  item,
  change,
  lang,
  settings,
  homepage,
  onEdit,
  onSettle,
  onDrop,
  onUseMine,
}: SeoBulkRowProps) {
  const { t } = useTranslation();
  const { kind, row } = item;
  // Tekst, który pójdzie do Google przy pustych polach.
  const fallback = useMemo(
    () =>
      resolveSerpText(
        {
          seoTitle: NO_OVERRIDE,
          seoDescription: NO_OVERRIDE,
          title: { pl: row.title_pl, en: row.title_en },
          excerpt: { pl: row.excerpt_pl, en: row.excerpt_en },
          slug: row.slug,
          homepage,
          settings,
        },
        lang,
      ),
    [row, homepage, settings, lang],
  );
  const changed = SEO_BULK_FIELDS.filter((field) => change && field in change.fields);
  const labelOf = (field: SeoBulkField) =>
    `${t(field.startsWith("seo_title") ? "admin.seo.titleLabel" : "admin.seo.descriptionLabel")} ${langOf(field)}`;

  const textField = (type: "title" | "description") => {
    const field: SeoBulkField = `seo_${type}_${lang}`;
    return (
      <SeoTextField
        label={labelOf(field)}
        kind={type}
        value={
          change && field in change.fields ? (change.fields[field] ?? null) : (row[field] ?? null)
        }
        fallback={type === "title" ? fallback.fallbackTitle : fallback.fallbackDescription}
        measuredFallback={type === "title" ? fallback.title : undefined}
        maxLength={seoBulkMaxChars(field)}
        onChange={(value) => onEdit(item, field, value)}
        suggest={{
          lang,
          title: (lang === "en" ? row.title_en : row.title_pl) ?? "",
          entity: { kind, id: row.id },
        }}
      />
    );
  };

  return (
    <li
      data-seo-bulk-row={row.id}
      className="grid gap-4 p-4 lg:grid-cols-4"
      onBlur={() => onSettle(item)}
    >
      <div className="min-w-0 space-y-2">
        <Link
          to={kind === "post" ? "/admin/posts/$slug" : "/admin/pages/$slug"}
          params={{ slug: row.slug }}
          className="block truncate text-sm font-medium hover:text-brand hover:underline"
          title={row.title_pl || row.title_en}
        >
          {row.title_pl || row.title_en || row.slug}
        </Link>
        <p className="truncate text-xs text-muted-foreground">
          {t(kind === "post" ? "admin.seoOverview.kindPost" : "admin.seoOverview.kindPage")} · /
          {row.slug}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge
            status={row.status}
            label={t(`admin.status.${row.status}`, { defaultValue: row.status })}
          />
          {change ? (
            <>
              <span className="text-xs text-brand-ink dark:text-brand">
                {t("adminSeoBulk.unsaved", { langs: [...new Set(changed.map(langOf))].join(", ") })}
              </span>
              <Button type="button" size="sm" variant="ghost" onClick={() => onDrop(item)}>
                {t("adminSeoBulk.undo")}
              </Button>
            </>
          ) : null}
        </div>
      </div>
      <div className="min-w-0">{textField("title")}</div>
      <div className="min-w-0 lg:col-span-2">{textField("description")}</div>

      {change?.problem ? (
        <div className="space-y-2 rounded-[6px] border border-destructive/40 bg-destructive/5 p-3 text-xs lg:col-span-4 motion-safe:animate-in motion-safe:fade-in-0 duration-300">
          <p className="text-destructive">{t(PROBLEM_KEY[change.problem])}</p>
          {change.problem === "conflict" ? (
            <>
              <ul className="space-y-1">
                {changed.map((field) => (
                  <li key={field} className="break-words">
                    <span className="font-medium">{labelOf(field)}</span>
                    {" · "}
                    {t("adminSeoBulk.storedNow")}: {row[field] || t("adminSeoBulk.empty")}
                    {" · "}
                    {t("adminSeoBulk.mine")}: {change.fields[field] || t("adminSeoBulk.empty")}
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" variant="outline" onClick={() => onUseMine(item)}>
                  {t("adminSeoBulk.useMine")}
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => onDrop(item)}>
                  {t("adminSeoBulk.useStored")}
                </Button>
              </div>
            </>
          ) : null}
        </div>
      ) : null}
    </li>
  );
});
