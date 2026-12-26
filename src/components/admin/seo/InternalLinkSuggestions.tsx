// Widget "Sugerowane linki wewnętrzne" w edytorze wpisów.
// Woła server function `suggestInternalLinks` i pozwala szybko skopiować
// ścieżkę do wpisu lub otworzyć podgląd. Wspiera PL/EN i18n.
//
// Awaria odczytu (server fn rzuca `LinkSuggestionsQueryError` przy błędzie
// zapytania, albo pada sieć) ma WŁASNY stan `error` z przyciskiem ponowienia -
// nie wolno jej pokazać jako `empty`, bo „brak dopasowań" przy niedziałającym
// narzędziu oducza redakcję linkowania wewnętrznego.
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Lightbulb } from "lucide-react";
import {
  AlertTriangle,
  Link as LinkIcon,
  Copy,
  ArrowRight,
  Loader2,
  RefreshCw,
} from "@/lib/lucide-shim";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { localizedPath } from "@/lib/i18n/localePath";
import { suggestInternalLinks } from "@/lib/seo/linkSuggestions.functions";
// Klucze `admin.seo.*` tego widżetu mieszkają w nakładce `i18n-admin-extras`.
// Bez jawnego importu słownik trafiał tu tylko przypadkiem (kotwica w
// `routes/admin.tsx`) - bramka `check:i18n-overlay-imports`.
import { ensureI18n as ensureAdminExtrasI18n } from "@/lib/i18n-admin-extras";

const SHOWN = 8;
/** Tyle kandydatów porównuje serwer; ekran pokazuje je porcjami. */
const REQUESTED = 100;
/** Tyle znaków czyta serwer; dłuższy tekst odrzuciłby jego walidator. */
const CONTENT_CHARS = 4000;

interface Props {
  postId: string | null;
  /** Język tekstu, do którego trafi link; domyślnie język panelu. */
  textLang?: "pl" | "en";
  titlePl: string | null;
  titleEn: string | null;
  /** HTML wersji, którą widzi czytelnik - nie treść z nieużywanego edytora. */
  contentPl: string | null;
  contentEn: string | null;
  categoryIds: string[];
  tagIds: string[];
}

export function InternalLinkSuggestions(props: Props) {
  ensureAdminExtrasI18n();
  const { t, i18n } = useTranslation();
  const call = useServerFn(suggestInternalLinks);

  const key = useMemo(
    () => [
      "seo-link-suggestions",
      props.postId ?? "new",
      props.categoryIds.slice().sort().join(","),
      props.tagIds.slice().sort().join(","),
      (props.titlePl ?? "").slice(0, 120),
      (props.titleEn ?? "").slice(0, 120),
    ],
    [props.postId, props.categoryIds, props.tagIds, props.titlePl, props.titleEn],
  );

  const enabled =
    props.categoryIds.length > 0 ||
    props.tagIds.length > 0 ||
    Boolean(props.titlePl && props.titlePl.length >= 4) ||
    Boolean(props.titleEn && props.titleEn.length >= 4);

  const q = useQuery({
    queryKey: key,
    enabled,
    staleTime: 60_000,
    queryFn: () =>
      call({
        data: {
          postId: props.postId,
          titlePl: props.titlePl,
          titleEn: props.titleEn,
          contentPl: props.contentPl?.slice(0, CONTENT_CHARS) ?? null,
          contentEn: props.contentEn?.slice(0, CONTENT_CHARS) ?? null,
          categoryIds: props.categoryIds,
          tagIds: props.tagIds,
          limit: REQUESTED,
        },
      }),
  });

  const lang = props.textLang ?? (i18n.language?.startsWith("en") ? "en" : "pl");
  const [shown, setShown] = useState(SHOWN);
  const alreadyLinked = (path: string) =>
    [props.contentPl, props.contentEn].some(
      (html) => html?.includes(`href="${path}"`) || html?.includes(`href="/en${path}"`),
    );
  const suggestions = q.data?.filter((s) => !alreadyLinked(s.path)) ?? [];

  const copyLink = async (url: string, title: string) => {
    const html = `<a href="${url}">${title}</a>`;
    try {
      if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
        await navigator.clipboard.write([
          new ClipboardItem({
            "text/html": new Blob([html], { type: "text/html" }),
            "text/plain": new Blob([url], { type: "text/plain" }),
          }),
        ]);
      } else {
        await navigator.clipboard.writeText(html);
      }
      toast.success(t("admin.seo.linkSuggestions.copied"));
    } catch {
      toast.error(t("admin.seo.linkSuggestions.copyFail"));
    }
  };

  const reasonLabel = (r: string) =>
    r === "category"
      ? t("admin.seo.linkSuggestions.reasonCategory")
      : r === "tag"
        ? t("admin.seo.linkSuggestions.reasonTag")
        : t("admin.seo.linkSuggestions.reasonContent");

  return (
    <div className="rounded-md border border-border/60 bg-card/40 p-3 space-y-2">
      <div className="flex items-center gap-2 text-xs font-medium">
        <Lightbulb className="h-3.5 w-3.5 text-brand" aria-hidden />
        <span>{t("admin.seo.linkSuggestions.title")}</span>
        {q.isFetching ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> : null}
      </div>

      {!enabled ? (
        <p className="text-[11px] text-muted-foreground">{t("admin.seo.linkSuggestions.hint")}</p>
      ) : suggestions.length > 0 ? (
        <>
          <ul className="space-y-1.5">
            {suggestions.slice(0, shown).map((s) => {
              const title = (lang === "en" ? s.title_en : s.title_pl) ?? s.title_pl ?? s.slug;
              const url = localizedPath(s.path, lang);
              return (
                <li
                  key={s.id}
                  className="flex items-start justify-between gap-2 rounded-[6px] border border-border/50 bg-background/60 px-2 py-1.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-medium truncate">{title}</div>
                    <div className="text-[10px] text-muted-foreground flex flex-wrap gap-1 mt-0.5">
                      {s.reasons.map((r) => (
                        <span key={r} className="rounded-[6px] bg-muted px-1.5 py-0.5 tabular-nums">
                          {reasonLabel(r)}
                        </span>
                      ))}
                      <span className="text-muted-foreground/70">{url}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-0.5">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-6 w-6"
                      onClick={() => copyLink(url, title)}
                      title={t("admin.seo.linkSuggestions.copy")}
                    >
                      <Copy className="h-3 w-3" aria-hidden />
                    </Button>
                    <a
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex h-6 w-6 items-center justify-center rounded-[6px] hover:bg-muted"
                      title={t("admin.seo.linkSuggestions.open")}
                    >
                      <ArrowRight className="h-3 w-3" aria-hidden />
                    </a>
                  </div>
                </li>
              );
            })}
          </ul>
          {suggestions.length > shown && (
            <Button type="button" variant="ghost" size="sm" onClick={() => setShown(shown + SHOWN)}>
              {t("admin.seo.linkSuggestions.more")}
            </Button>
          )}
        </>
      ) : q.isLoading ? (
        <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
          <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
          {t("admin.seo.linkSuggestions.loading")}
        </div>
      ) : q.isError ? (
        <div className="flex items-center justify-between gap-2">
          <p role="alert" className="text-[11px] text-destructive flex items-center gap-1.5">
            <AlertTriangle className="h-3 w-3" aria-hidden />
            {t("admin.seo.linkSuggestions.error")}
          </p>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-6 px-2 text-[11px]"
            disabled={q.isFetching}
            onClick={() => void q.refetch()}
          >
            <RefreshCw className="h-3 w-3" aria-hidden />
            {t("admin.seo.linkSuggestions.retry")}
          </Button>
        </div>
      ) : (
        <p className="text-[11px] text-muted-foreground flex items-center gap-1.5">
          <LinkIcon className="h-3 w-3" aria-hidden />
          {t("admin.seo.linkSuggestions.empty")}
        </p>
      )}
    </div>
  );
}
