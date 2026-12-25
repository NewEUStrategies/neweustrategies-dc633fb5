// Organizm: linki wewnętrzne pisanego tekstu - co poprawić, co podlinkować
// jednym kliknięciem i kto prowadzi do tej treści.
import { useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { PanelSection, type ReviewFrame } from "@/components/admin/editor-panel";
import { ExpandableNote } from "@/components/admin/seo/atoms/Expandable";
import { TermHelp } from "@/components/admin/seo/atoms/TermHelp";
import { InternalLinkSuggestions } from "@/components/admin/seo/InternalLinkSuggestions";
import { EditorLink } from "@/components/admin/seo/link-map/EditorLink";
import { Button } from "@/components/ui/button";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { fastHash } from "@/lib/admin/journeys/hash";
import {
  contentHtml,
  linkableTexts,
  linkPhrase,
  replaceHref,
  type HtmlEdit,
} from "@/lib/content/editText";
import { ensureI18n } from "@/lib/i18n-admin-link-map";
import { localizedPath } from "@/lib/i18n/localePath";
import { Star } from "@/lib/lucide-shim";
import { extractOutline } from "@/lib/seo/contentAnalysis";
import { getContentLinks } from "@/lib/seo/contentLinks.functions";
import { useCurrentTenantId } from "@/lib/tenant";
import { ShowTextButton } from "./showText";
import type { AnalyzedContent } from "./useContentAnalysis";

/** Tyle ciszy w pisaniu, zanim zapytamy serwer o nową wersję tekstu. */
const SETTLE_MS = 1_200;
const OFFERS_SHOWN = 5;

/** Kategorie i tagi wpisu - po nich szukamy podobnych treści. */
export interface Topics {
  categoryIds: string[];
  tagIds: string[];
}

interface Props {
  content: AnalyzedContent;
  /** Publiczna ścieżka treści bez ukośnika na początku. */
  path: string;
  topics?: Topics;
  frame: ReviewFrame;
}

function useTextLinks({ content, path, frame: { lang } }: Props) {
  const tenantId = useCurrentTenantId() ?? "";
  const read = useServerFn(getContentLinks);
  const { kind, id } = content.entity;
  const { html, blocks, builder } = content.content[lang];
  const text = useMemo(() => {
    const active = { html, blocks, builder };
    const { links } = extractOutline(active, lang);
    const hrefs = [...new Set(links.map((link) => link.href))];
    const texts = contentHtml(active, lang).flatMap(linkableTexts);
    return { links, hrefs, texts, version: fastHash(JSON.stringify([hrefs, texts])) };
  }, [html, blocks, builder, lang]);
  const { hrefs, texts, version } = useDebouncedValue(text, SETTLE_MS);
  const query = useQuery({
    queryKey: ["content-links", tenantId, kind, id, lang, path, version],
    enabled: Boolean(tenantId) && id !== "new",
    staleTime: 60_000,
    placeholderData: keepPreviousData,
    queryFn: () => read({ data: { kind, id, path: `/${path}`, lang, hrefs, texts } }),
  });
  return { query, links: text.links, hrefs: text.hrefs };
}

/** Miejsce w tekście: co to jest, przycisk pokazania i jedno działanie. */
function LinkCard({
  title,
  words,
  children,
  action,
}: {
  title: ReactNode;
  words: string;
  children: ReactNode;
  action?: { label: string; name?: string; run: () => void };
}) {
  return (
    <li className="rounded-[6px] border border-border p-2">
      <div className="flex items-center gap-1">
        <div className="min-w-0 flex-1">{title}</div>
        {words && <ShowTextButton text={words} />}
      </div>
      <p className="m-0 mt-0.5 flex items-center gap-1 text-muted-foreground">{children}</p>
      {action && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="mt-1.5"
          aria-label={action.name}
          onClick={action.run}
        >
          {action.label}
        </Button>
      )}
    </li>
  );
}

export function LinkReview(props: Props) {
  ensureI18n();
  const { t } = useTranslation();
  const { content, topics, frame } = props;
  const { lang, editText } = frame;
  const { kind, id } = content.entity;
  const { query, links, hrefs } = useTextLinks(props);
  const [allOffers, setAllOffers] = useState(false);

  const apply = (edit: HtmlEdit, done: string) => {
    if (editText?.(edit)) toast.success(t(done));
    else toast.error(t("adminLinkMap.editor.editFailed"));
  };

  const { data } = query;
  // Po poprawce wiersz znika od razu, nie dopiero po odpowiedzi serwera.
  const issues = data?.issues.filter(({ href }) => hrefs.includes(href)) ?? [];
  const offers =
    data?.opportunities.filter(({ path }) => !hrefs.includes(localizedPath(path, lang))) ?? [];
  const shownOffers = allOffers ? offers : offers.slice(0, OFFERS_SHOWN);

  return (
    <PanelSection
      id="review.links"
      title={t("adminLinkMap.editor.title")}
      modified={issues.length > 0}
    >
      {query.isError && (
        <div className="flex items-center justify-between gap-2">
          <p role="alert" className="m-0 text-destructive">
            {t("adminLinkMap.loadError")}
          </p>
          <Button type="button" size="sm" variant="outline" onClick={() => void query.refetch()}>
            {t("common.retry")}
          </Button>
        </div>
      )}
      {data === null && <p className="m-0">{t("adminLinkMap.notDeployed")}</p>}
      {issues.length > 0 && (
        <div>
          <h4 className="m-0">{t("adminLinkMap.editor.issues")}</h4>
          <ul className="m-0 mt-1.5 list-none space-y-1.5 p-0">
            {issues.map(({ href, status, moved }) => {
              // Przekierowanie do innego serwisu ma już pełny adres.
              const target = moved?.startsWith("/") ? localizedPath(moved, lang) : moved;
              return (
                <LinkCard
                  key={href}
                  title={<span className="break-all font-mono text-[11px]">{href}</span>}
                  words={links.find((link) => link.href === href)?.text ?? ""}
                  action={
                    target && editText
                      ? {
                          label: t("adminLinkMap.editor.fixHref"),
                          run: () =>
                            apply(replaceHref(href, target), "adminLinkMap.editor.hrefFixed"),
                        }
                      : undefined
                  }
                >
                  {t(`adminLinkMap.editor.${status}`, { path: target })}
                </LinkCard>
              );
            })}
          </ul>
        </div>
      )}
      {data && (
        <div>
          <h4 className="m-0 flex items-center gap-1">
            {t("adminLinkMap.editor.offers")}
            <TermHelp
              term={t("adminLinkMap.editor.offers")}
              text={t("adminLinkMap.editor.offersHelp")}
            />
          </h4>
          {offers.length === 0 && (
            <p className="m-0 mt-1 text-muted-foreground">{t("adminLinkMap.editor.noOffers")}</p>
          )}
          <ul className="m-0 mt-1.5 list-none space-y-1.5 p-0">
            {shownOffers.map(({ key, title, path, anchor, pillar }) => {
              const name = title[lang] || title.pl;
              return (
                <LinkCard
                  key={key}
                  title={<span className="font-medium">„{anchor}”</span>}
                  words={anchor}
                  action={
                    editText
                      ? {
                          label: t("adminLinkMap.editor.insert"),
                          name: t("adminLinkMap.editor.insertNamed", { title: name }),
                          run: () =>
                            apply(
                              linkPhrase(anchor, localizedPath(path, lang)),
                              "adminLinkMap.editor.inserted",
                            ),
                        }
                      : undefined
                  }
                >
                  {pillar && (
                    <Star
                      className="h-3 w-3 shrink-0 text-brand"
                      role="img"
                      aria-label={t("adminLinkMap.views.pillars.label")}
                    />
                  )}
                  {name}
                </LinkCard>
              );
            })}
          </ul>
          {offers.length > shownOffers.length && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="mt-1"
              onClick={() => setAllOffers(true)}
            >
              {t("adminLinkMap.editor.showAll", { n: offers.length })}
            </Button>
          )}
        </div>
      )}
      {data && data.inbound.length === 0 && (
        <p className="m-0 text-muted-foreground">
          {t(`adminLinkMap.editor.${data.inMenu ? "inboundMenu" : "inboundNone"}`)}
        </p>
      )}
      {data && data.inbound.length > 0 && (
        <ExpandableNote label={t("adminLinkMap.editor.inbound", { n: data.inbound.length })}>
          <ul className="m-0 list-none space-y-1 p-0">
            {data.inbound.map((item) => (
              <li key={item.id}>
                <EditorLink item={item} lang={lang} />
              </li>
            ))}
          </ul>
        </ExpandableNote>
      )}
      <ExpandableNote label={t("adminLinkMap.editor.similar")}>
        <InternalLinkSuggestions
          postId={kind === "post" && id !== "new" ? id : null}
          textLang={lang}
          titlePl={content.title.pl}
          titleEn={content.title.en}
          contentPl={contentHtml(content.content.pl, "pl").join("\n")}
          contentEn={contentHtml(content.content.en, "en").join("\n")}
          categoryIds={topics?.categoryIds ?? []}
          tagIds={topics?.tagIds ?? []}
        />
      </ExpandableNote>
    </PanelSection>
  );
}
