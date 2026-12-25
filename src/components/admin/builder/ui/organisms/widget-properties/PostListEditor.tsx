// Organism: lista i karuzela wpisów. Ustawienia opisuje schemat (`postListSchema`),
// a edytor dokłada to, co wymaga danych: liczbę pasujących wpisów i ich miniatury.
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";
import { PanelSection } from "@/components/admin/editor-panel";
import {
  fetchPostListMatchCount,
  postListDisplayLimit,
  postListQueryOptions,
  postListVariantHasByline,
  type PostRow,
} from "@/lib/builder/postListQuery";
import {
  postListVariant,
  postListVariantUses,
  type PostListWidgetType,
} from "@/lib/builder/postListVariants";
import { WIDGET_SCHEMAS } from "@/lib/builder/schemas";
import { readThumbnailOverrides, setThumbnailOverride } from "@/lib/builder/thumbnailOverrides";
import { toJson } from "@/lib/builder/types";
import { asStr } from "@/lib/content-model/contentValue";
import { AuthorSection } from "../../molecules/AuthorDisplayControl";
import { EditorParts } from "../EditorParts";
import { SchemaGroups } from "../SchemaFields";
import { ImageSlot } from "./ImageSlot";
import type { EditorProps } from "./shared";

interface Props extends EditorProps {
  widgetType: PostListWidgetType;
}

/** Filtry zapytania: zmiana któregokolwiek zmienia liczbę pasujących wpisów. */
const FILTERS = [
  "categoriesCsv",
  "excludeCategoriesCsv",
  "tagsCsv",
  "excludeTagsCsv",
  "includeIdsCsv",
  "excludeIdsCsv",
  "postFormat",
  "authorId",
  "dateFrom",
  "dateTo",
] as const;

export function PostListEditor(props: Props) {
  const { c, lang, setContent, widgetType } = props;
  const variant = postListVariant(c, widgetType);
  const schema = { fields: WIDGET_SCHEMAS[widgetType] ?? [], content: c, lang, setContent };
  const byline = postListVariantHasByline(variant);
  return (
    <EditorParts
      look={
        <>
          <SchemaGroups nested part="style" {...schema} />
          {byline && <AuthorSection part="style" c={c} lang={lang} setContent={setContent} />}
        </>
      }
    >
      <MatchCount c={c} lang={lang} />
      <SchemaGroups nested part="content" {...schema} />
      {byline && <AuthorSection part="content" c={c} lang={lang} setContent={setContent} />}
      {postListVariantUses(widgetType, variant, "cover") && asStr(c.showCover) !== "0" && (
        <PostThumbnails {...props} />
      )}
    </EditorParts>
  );
}

function LoadFailed({ message, onRetry }: { message: string; onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <span role="alert" className="flex flex-wrap items-center gap-2 text-xs text-destructive">
      {message}
      <button type="button" onClick={onRetry} className="underline underline-offset-2">
        {t("builder.postListEditor.retry")}
      </button>
    </span>
  );
}

/** Ile wpisów spełnia filtry - liczy to samo zapytanie, którego używa widget. */
function MatchCount({ c, lang }: Pick<Props, "c" | "lang">) {
  const { t } = useTranslation();
  const count = useQuery({
    queryKey: [
      "post-list-editor-count",
      Object.fromEntries(FILTERS.map((key) => [key, asStr(c[key])])),
    ],
    staleTime: 30_000,
    queryFn: () => fetchPostListMatchCount(c, lang),
  });
  if (count.isError) {
    return (
      <LoadFailed
        message={t("builder.postListEditor.countFailed")}
        onRetry={() => void count.refetch()}
      />
    );
  }
  return (
    <p role="status" className="text-xs text-muted-foreground">
      {count.data === undefined
        ? t("builder.postListEditor.counting")
        : t("builder.postListEditor.matchCount", { count: count.data })}
    </p>
  );
}

/** Własne miniatury wpisów, które widget właśnie pokazuje. */
function PostThumbnails({ c, lang, setContent, updateContent, widgetType }: Props) {
  const { t } = useTranslation();
  const overrides = readThumbnailOverrides(c);
  // To samo zapytanie (i ten sam wpis cache) co widget na kanwie, więc panel
  // pokazuje dokładnie te wpisy, które widać obok - także przy sortowaniu po
  // popularności i losowym.
  const posts = useQuery(
    postListQueryOptions(c, lang, widgetType === "carousel" ? "carousel" : "list"),
  );
  const rows = (posts.data ?? []).slice(0, postListDisplayLimit(c));

  // Wysyłka pliku kończy się później, więc zapis liczy się z bieżącej treści.
  const save = (postId: string, url: string) => {
    if (!updateContent) {
      return setContent("thumbnailOverrides", toJson(setThumbnailOverride(overrides, postId, url)));
    }
    updateContent((content) => {
      content.thumbnailOverrides = toJson(
        setThumbnailOverride(readThumbnailOverrides(content), postId, url),
      );
    });
  };
  const titleOf = (post: PostRow) =>
    (lang === "pl" ? post.title_pl : post.title_en) || post.title_pl || post.title_en || post.slug;

  return (
    <PanelSection
      id="content.postList.thumbnails"
      title={t("builder.postListEditor.thumbOverrides")}
      hint={t("builder.postListEditor.thumbHint")}
      defaultOpen={false}
      modified={Object.keys(overrides).length > 0}
    >
      {posts.isPending && (
        <p className="text-xs text-muted-foreground">{t("builder.postListEditor.loading")}</p>
      )}
      {posts.isError && (
        <LoadFailed
          message={t("builder.postListEditor.previewFailed")}
          onRetry={() => void posts.refetch()}
        />
      )}
      {posts.isSuccess && rows.length === 0 && (
        <p className="text-xs text-muted-foreground">{t("builder.postListEditor.noPosts")}</p>
      )}
      {rows.map((post) => (
        <ImageSlot
          key={post.id}
          label={titleOf(post)}
          value={overrides[post.id] ?? ""}
          onChange={(url) => save(post.id, url)}
        />
      ))}
    </PanelSection>
  );
}
