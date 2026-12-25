// Wybór wpisu po tytule. Zapisuje się identyfikator, więc okładka, tytuł i adres
// idą za wpisem.
import { useMemo } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, X, type LucideIcon } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { escapeLike } from "@/lib/admin/listFilters";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";
import "@/lib/i18n-editor-panel";
import { RecordPicker, type RecordSource } from "./RecordPicker";

interface PostHit {
  id: string;
  slug: string;
  title_pl: string | null;
  title_en: string | null;
  status: string;
  deleted_at: string | null;
}

const COLUMNS = "id, slug, title_pl, title_en, status, deleted_at";

const titleOf = (post: PostHit, lang: "pl" | "en"): string =>
  (lang === "en" ? post.title_en : post.title_pl) || post.title_pl || post.title_en || post.slug;

const isHidden = (post: PostHit): boolean => post.status !== "published" || !!post.deleted_at;

const POSTS: RecordSource<PostHit> = {
  key: "builder-post-picker",
  search: async (phrase) => {
    // Fraza trafia do filtra `.or()` PostgREST-a - osłona wspólna dla panelu.
    const q = escapeLike(phrase);
    let query = supabase
      .from("posts")
      .select(COLUMNS)
      .eq("status", "published")
      .is("deleted_at", null);
    if (q) query = query.or(`title_pl.ilike.%${q}%,title_en.ilike.%${q}%,slug.ilike.%${q}%`);
    const { data, error } = await query.order("published_at", { ascending: false }).limit(20);
    if (error) throw error;
    return data ?? [];
  },
  fetchOne: async (id) => {
    const { data, error } = await supabase.from("posts").select(COLUMNS).eq("id", id).maybeSingle();
    if (error) throw error;
    return data;
  },
};

interface Props {
  value: string;
  onChange: (id: string) => void;
  /** Język treści: tytuły stoją tak, jak na edytowanej wersji strony. */
  lang: "pl" | "en";
}

export function PostPicker({ value, onChange, lang }: Props) {
  const { t } = useTranslation();
  return (
    <RecordPicker
      source={POSTS}
      value={value}
      labelOf={(post) => titleOf(post, lang)}
      warning={(post) => (isHidden(post) ? t("builder.picker.postHidden") : null)}
      onPick={(post) => onChange(post.id)}
      onClear={() => onChange("")}
      placeholder={t("builder.picker.searchPosts")}
      clearLabel={t("builder.picker.unbindPost")}
    />
  );
}

interface ListProps {
  /** Identyfikatory po przecinku - tak zapisane są w treści widgetu. */
  value: string;
  onChange: (csv: string) => void;
  lang: "pl" | "en";
  /** Kolejność na liście ma znaczenie (np. „Konkretne wpisy”). */
  ordered?: boolean;
}

/** Lista wpisów wybieranych po tytule zamiast wpisywania identyfikatorów. */
export function PostListPicker({ value, onChange, lang, ordered = false }: ListProps) {
  const { t } = useTranslation();
  const ids = useMemo(
    () =>
      Array.from(
        new Set(
          value
            .split(",")
            .map((id) => id.trim())
            .filter(Boolean),
        ),
      ),
    [value],
  );
  const { data: posts } = useQuery({
    queryKey: ["post-picker-list", [...ids].sort()],
    enabled: ids.length > 0,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const { data, error } = await supabase.from("posts").select(COLUMNS).in("id", ids);
      if (error) throw error;
      return data ?? [];
    },
  });

  const save = (next: string[]) => onChange(next.join(","));
  const swap = (from: number, to: number) => {
    const next = [...ids];
    [next[from], next[to]] = [next[to], next[from]];
    save(next);
  };

  return (
    <div className="space-y-1">
      {ids.length > 0 && (
        <ul className="space-y-1">
          {ids.map((id, index) => {
            const post = posts?.find((row) => row.id === id);
            const title = post ? titleOf(post, lang) : id.slice(0, 8);
            // Dopóki lista się wczytuje, nie twierdzimy, że wpisu nie ma.
            const hidden = posts && (!post || isHidden(post));
            return (
              <li
                key={id}
                className="flex items-center gap-0.5 rounded border border-border pl-2 pr-1 text-xs"
              >
                <span className="min-w-0 flex-1 py-1.5">
                  <span className="block truncate">{title}</span>
                  {hidden && (
                    <span className="block text-[11px] text-destructive">
                      {t("builder.picker.postHidden")}
                    </span>
                  )}
                </span>
                {ordered && (
                  <>
                    <RowButton
                      label={t("editorPanel.actions.moveUp")}
                      item={title}
                      icon={ArrowUp}
                      disabled={index === 0}
                      onClick={() => swap(index, index - 1)}
                    />
                    <RowButton
                      label={t("editorPanel.actions.moveDown")}
                      item={title}
                      icon={ArrowDown}
                      disabled={index === ids.length - 1}
                      onClick={() => swap(index, index + 1)}
                    />
                  </>
                )}
                <RowButton
                  label={t("editorPanel.actions.remove")}
                  item={title}
                  icon={X}
                  onClick={() => save(ids.filter((other) => other !== id))}
                />
              </li>
            );
          })}
        </ul>
      )}
      <RecordPicker
        source={POSTS}
        value=""
        labelOf={(post) => titleOf(post, lang)}
        onPick={({ id }) => {
          if (!ids.includes(id)) save([...ids, id]);
        }}
        placeholder={t("builder.picker.addPost")}
      />
    </div>
  );
}

function RowButton({
  label,
  item,
  icon: Icon,
  disabled,
  onClick,
}: {
  label: string;
  item: string;
  icon: LucideIcon;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={`${label}: ${item}`}
      disabled={disabled}
      onClick={onClick}
      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Icon aria-hidden className="h-3.5 w-3.5" />
    </button>
  );
}
