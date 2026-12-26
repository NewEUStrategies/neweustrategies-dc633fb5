// „Zaproponuj poprawkę" przy zdaniu wskazanym przez regułę: wersja AI trafia na
// miejsce starego zdania dopiero po wyborze redaktora, przez historię edytora.
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { AiSuggest } from "@/components/admin/seo/ai/AiSuggest";
import type { ReviewFrame } from "@/components/admin/editor-panel";
import { replaceText } from "@/lib/content/editText";
import { AI_FRAGMENT_MAX_CHARS } from "@/lib/seo/aiText.functions";
import {
  extractOutline,
  outlineText,
  REWRITE_CHECKS,
  type CheckId,
  type RewriteCheckId,
} from "@/lib/seo/contentAnalysis";
import { sentences } from "@/lib/seo/contentAnalysis/language";
import type { AnalyzedContent } from "./useContentAnalysis";

/** Tyle tekstu przed fragmentem i po nim dostaje model. */
const CONTEXT_CHARS = 1_800;

interface FixTarget {
  lang: "pl" | "en";
  title: string;
  /** Tekst w chwili kliknięcia. */
  text: () => string;
  replace: (from: string, to: string) => boolean;
}

/** `null` - miejsce bez edytora albo treść, której panel nie umie zmienić (Markdown). */
const FixTextContext = createContext<FixTarget | null>(null);

const isRewritable = (id: CheckId): id is RewriteCheckId =>
  (REWRITE_CHECKS as readonly CheckId[]).includes(id);

/**
 * Reguły fraz wskazują same słowa, a poprawić trzeba całe zdanie. Zdania i akapity
 * z pozostałych reguł wracają bez zmian.
 */
export function sentenceWith(text: string, found: string, lang: "pl" | "en"): string {
  const needle = found.toLowerCase();
  for (const line of text.split("\n")) {
    if (!line.toLowerCase().includes(needle)) continue;
    const sentence = sentences(line, lang).find((s) => s.toLowerCase().includes(needle));
    return sentence ?? found;
  }
  return found;
}

/** Tekst wokół fragmentu - bez niego model zgaduje, o kim mowa. */
export function contextOf(text: string, fragment: string): string {
  const at = Math.max(0, text.indexOf(fragment));
  return text.slice(Math.max(0, at - CONTEXT_CHARS), at + fragment.length + CONTEXT_CHARS);
}

export function FixTextProvider({
  content,
  frame: { lang, editText },
  children,
}: {
  content: AnalyzedContent;
  frame: ReviewFrame;
  children: ReactNode;
}) {
  const title = content.title[lang] ?? "";
  const { html, blocks, builder } = content.content[lang];
  const target = useMemo<FixTarget | null>(
    () =>
      editText && {
        lang,
        title,
        text: () => outlineText(extractOutline({ html, blocks, builder }, lang)),
        replace: (from, to) => editText(replaceText(from, to)),
      },
    [editText, lang, title, html, blocks, builder],
  );
  return <FixTextContext.Provider value={target}>{children}</FixTextContext.Provider>;
}

export function FixTextSuggest({ check, snippet }: { check: CheckId; snippet: string }) {
  const { t } = useTranslation();
  const target = useContext(FixTextContext);
  if (!target || !isRewritable(check)) return null;
  const { lang, title, text, replace } = target;
  return (
    <AiSuggest
      kind="rewrite"
      request={() => {
        const all = text();
        const fragment = sentenceWith(all, snippet, lang).slice(0, AI_FRAGMENT_MAX_CHARS);
        return {
          kind: "rewrite",
          lang,
          title,
          check,
          fragment,
          context: contextOf(all, fragment).slice(0, AI_FRAGMENT_MAX_CHARS),
        };
      }}
      onUse={(next) => {
        const done = replace(sentenceWith(text(), snippet, lang), next);
        if (done) toast.success(t("adminAiText.replaced"));
        else toast.error(t("adminAiText.replaceFailed"));
        return done;
      }}
    />
  );
}
