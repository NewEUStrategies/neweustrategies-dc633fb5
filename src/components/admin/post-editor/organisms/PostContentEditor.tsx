// Organizm: krok "Treść" edytora wpisu. Przełącznik silnika (Gutenberg /
// Elementor), a pod nim właściwy edytor: bloki (z kanwą owiniętą w layout
// wpisu), Visual Builder lub starsze tryby tekstowe (rich text / markdown).
// Wyodrębnione 1:1 z trasy admin.posts.$slug.
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { PostEditor } from "@/components/admin/PostEditor";
import { PostBlockEditor } from "@/components/admin/blocks/PostBlockEditor";
import { EMPTY_BLOCKS_DOC } from "@/lib/blocks/types";
import { LayoutScaffold } from "@/components/admin/blocks/LayoutScaffold";
import { AutoFootnotesPreview } from "@/components/admin/blocks/AutoFootnotesPreview";
import { effectiveHasSidebar, findLayout, mergeOverrides, pickLayoutId } from "@/lib/postLayouts";
import type { LayoutOverrides, PostFormat, PostLayoutSettings } from "@/lib/postLayouts";
import { promptDialog } from "@/lib/appDialogs";
import { EditorModeToggle } from "../molecules";
import { EditedPostProvider } from "./EditedPostProvider";
import { PostSidebarBundle } from "./PostSidebarBundle";
import { BuilderPane } from "./BuilderPane";
import type { AutoReadMinutes } from "../types";
import type { InlineTaxonomyApi, PostEditorData, PostEditorFormApi } from "../hooks";
import "@/lib/i18n-admin-post-panes";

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
}) {
  const { t } = useTranslation();
  const { form, set } = formApi;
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

  return (
    <div className="space-y-5">
      <EditorModeToggle editor={form.editor} onEditorChange={(next) => set("editor", next)} />
      {form.editor === "blocks" ? (
        <PostBlockEditor
          value={form.blocks_data ?? { pl: EMPTY_BLOCKS_DOC, en: EMPTY_BLOCKS_DOC }}
          onChange={(v) => set("blocks_data", v)}
          uploadedImages={formApi.uploadedImages}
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
          <BuilderPane form={form} data={data} set={set} />
        </div>
      ) : (
        <Tabs defaultValue="pl">
          <TabsList>
            <TabsTrigger value="pl">🇵🇱 {t("adminPostPanes.editor.langPl")}</TabsTrigger>
            <TabsTrigger value="en">🇬🇧 {t("adminPostPanes.editor.langEn")}</TabsTrigger>
          </TabsList>
          <TabsContent value="pl" className="space-y-4 mt-4">
            <div>
              <Label>{t("admin.posts.content")} (PL)</Label>
              <PostEditor
                mode={form.editor === "markdown" ? "markdown" : "richtext"}
                value={form.content_pl ?? ""}
                onChange={(v) => set("content_pl", v)}
                onPickImage={pickImage}
              />
            </div>
          </TabsContent>
          <TabsContent value="en" className="space-y-4 mt-4">
            <div>
              <Label>{t("admin.posts.content")} (EN)</Label>
              <PostEditor
                mode={form.editor === "markdown" ? "markdown" : "richtext"}
                value={form.content_en ?? ""}
                onChange={(v) => set("content_en", v)}
                onPickImage={pickImage}
              />
            </div>
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
