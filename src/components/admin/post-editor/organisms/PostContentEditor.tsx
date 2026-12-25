// Organizm: krok "Treść" edytora wpisu. Przełącznik silnika (Gutenberg /
// Elementor), a pod nim właściwy edytor: bloki (z kanwą owiniętą w layout
// wpisu), Visual Builder lub starsze tryby tekstowe (rich text / markdown).
// Wyodrębnione 1:1 z trasy admin.posts.$slug.
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import type { ReviewFrame } from "@/components/admin/editor-panel";
import { PostEditor } from "@/components/admin/PostEditor";
import { PostBlockEditor } from "@/components/admin/blocks/PostBlockEditor";
import { ContentReview } from "@/components/admin/seo/content-analysis/LazyContentAnalysis";
import { showInText } from "@/lib/content/showInText";
import { EMPTY_BLOCKS_DOC } from "@/lib/blocks/types";
import { LayoutScaffold } from "@/components/admin/blocks/LayoutScaffold";
import { AutoFootnotesPreview } from "@/components/admin/blocks/AutoFootnotesPreview";
import { effectiveHasSidebar, findLayout, mergeOverrides, pickLayoutId } from "@/lib/postLayouts";
import type { LayoutOverrides, PostFormat, PostLayoutSettings } from "@/lib/postLayouts";
import { promptDialog } from "@/lib/appDialogs";
import { analyzedPost } from "../lib/analyzedPost";
import { EditorModeToggle } from "../molecules";
import { EditedPostProvider } from "./EditedPostProvider";
import { PostSidebarBundle } from "./PostSidebarBundle";
import { BuilderPane } from "./BuilderPane";
import type { AutoReadMinutes } from "../types";
import type { InlineTaxonomyApi, PostEditorData, PostEditorFormApi } from "../hooks";
import "@/lib/i18n-admin-post-panes";
import "@/lib/i18n-editor-panel";

export function PostContentEditor({
  formApi,
  data,
  routeSlug,
  uiLang,
  autoReadMinutes,
  taxonomy,
  globalLayout,
  ov,
  currentFormat,
  layoutCard,
  initialLang,
}: {
  formApi: PostEditorFormApi;
  data: PostEditorData;
  routeSlug: string;
  uiLang: string;
  autoReadMinutes: AutoReadMinutes;
  taxonomy: InlineTaxonomyApi;
  globalLayout: PostLayoutSettings | undefined;
  ov: LayoutOverrides;
  currentFormat: PostFormat;
  layoutCard: ReactNode;
  /** Wersja językowa, na której ma się otworzyć edytor. */
  initialLang?: "pl" | "en";
}) {
  const { t } = useTranslation();
  const { form, set } = formApi;
  const [textLang, setTextLang] = useState<"pl" | "en">(initialLang ?? "pl");
  if (!form) return null;
  const hasSidebar =
    !!globalLayout &&
    effectiveHasSidebar(
      findLayout(currentFormat, pickLayoutId(globalLayout, currentFormat, ov.layout)),
      mergeOverrides(globalLayout, ov),
      ov.has_sidebar,
    );

  const pickImage = async (): Promise<string | null> =>
    promptDialog({
      title: t("admin.imageUrlTitle"),
      placeholder: "https://…",
      confirmLabel: t("admin.insert"),
    });

  const review = (frame: ReviewFrame) => (
    <ContentReview
      {...analyzedPost(form, data.id, formApi)}
      frame={frame}
      topics={{ categoryIds: formApi.selectedCats, tagIds: formApi.selectedTags }}
    />
  );

  return (
    <div className="space-y-5">
      <EditorModeToggle editor={form.editor} onEditorChange={(next) => set("editor", next)} />
      {form.editor === "blocks" ? (
        <PostBlockEditor
          value={form.blocks_data ?? { pl: EMPTY_BLOCKS_DOC, en: EMPTY_BLOCKS_DOC }}
          onChange={(v) => set("blocks_data", v)}
          uploadedImages={formApi.uploadedImages}
          initialLang={initialLang}
          reviewPane={review}
          previewHref={routeSlug && routeSlug !== "new" ? `/${routeSlug}` : undefined}
          canvasWrap={(blocks, { lang, doc, onChange }) => {
            // Klasa i atrybut jak na stronie wpisu: te same reguły tekstu i odnośników.
            const canvas = (
              <div className="article-body" data-reading="article">
                {blocks}
              </div>
            );
            return (
              <EditedPostProvider form={form} data={data} lang={lang}>
                {globalLayout ? (
                  <LayoutScaffold
                    format={currentFormat}
                    layoutId={pickLayoutId(globalLayout, currentFormat, ov.layout)}
                    settings={mergeOverrides(globalLayout, ov)}
                    title={
                      lang === "en"
                        ? form.title_en || form.title_pl
                        : form.title_pl || form.title_en
                    }
                    excerpt={lang === "en" ? form.excerpt_en : form.excerpt_pl}
                    coverImageUrl={form.cover_image_url}
                  >
                    {canvas}
                    <AutoFootnotesPreview doc={doc} onChange={onChange} />
                  </LayoutScaffold>
                ) : (
                  canvas
                )}
              </EditedPostProvider>
            );
          }}
          documentPane={
            <PostSidebarBundle
              scope="document"
              formApi={formApi}
              data={data}
              routeSlug={routeSlug}
              uiLang={uiLang}
              autoReadMinutes={autoReadMinutes}
              taxonomy={taxonomy}
              layoutCard={layoutCard}
            />
          }
        />
      ) : form.editor === "builder" ? (
        // Jak na stronie: obok panelu bocznego tekst wypełnia całą kolumnę.
        <div data-layout-sidebar={hasSidebar}>
          <BuilderPane
            form={form}
            data={data}
            set={set}
            initialLang={initialLang}
            reviewPane={review}
          />
        </div>
      ) : (
        <TextEditor
          markdown={form.editor === "markdown"}
          lang={textLang}
          onLangChange={setTextLang}
          value={(textLang === "pl" ? form.content_pl : form.content_en) ?? ""}
          onChange={(next) => set(textLang === "pl" ? "content_pl" : "content_en", next)}
          onPickImage={pickImage}
          reviewPane={review}
        />
      )}
    </div>
  );
}

/** Starsze wpisy pisane jednym polem: ocena stoi po lewej, jak w panelu edytorów. */
function TextEditor({
  markdown,
  lang,
  onLangChange,
  value,
  onChange,
  onPickImage,
  reviewPane,
}: {
  markdown: boolean;
  lang: "pl" | "en";
  onLangChange: (lang: "pl" | "en") => void;
  value: string;
  onChange: (next: string) => void;
  onPickImage: () => Promise<string | null>;
  reviewPane: (frame: ReviewFrame) => ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <Tabs value={lang} onValueChange={(next) => onLangChange(next === "en" ? "en" : "pl")}>
      <TabsList>
        <TabsTrigger value="pl">🇵🇱 {t("adminPostPanes.editor.langPl")}</TabsTrigger>
        <TabsTrigger value="en">🇬🇧 {t("adminPostPanes.editor.langEn")}</TabsTrigger>
      </TabsList>
      <TabsContent
        value={lang}
        className="mt-4 grid items-start gap-4 lg:grid-cols-[320px_minmax(0,1fr)]"
      >
        <aside
          aria-label={t("editorPanel.tabs.review")}
          className="editor-panel order-last min-w-0 rounded-[6px] border border-border bg-card lg:sticky lg:top-3 lg:order-none lg:max-h-[calc(100dvh-1.5rem)] lg:overflow-y-auto"
        >
          {reviewPane({
            lang,
            showText: (text) => showInText(text, lang),
            editText: markdown
              ? null
              : (edit) => {
                  const next = edit(value);
                  if (next !== null) onChange(next);
                  return next !== null;
                },
          })}
        </aside>
        <div key={lang} data-editor-text={lang}>
          <Label>
            {t("admin.posts.content")} ({lang.toUpperCase()})
          </Label>
          <PostEditor
            mode={markdown ? "markdown" : "richtext"}
            value={value}
            onChange={onChange}
            onPickImage={onPickImage}
          />
        </div>
      </TabsContent>
    </Tabs>
  );
}
