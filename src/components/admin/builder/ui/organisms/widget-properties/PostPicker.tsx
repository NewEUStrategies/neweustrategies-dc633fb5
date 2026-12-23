// Lightweight post picker - searches posts by title/slug, returns id.
// Used to bind widget items to live posts so cover/title/href propagate
// automatically from the source entity.
import { useEffect, useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, X, type LucideIcon } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { escapeLike } from "@/lib/admin/listFilters";
import { Input } from "@/components/ui/input";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";
import "@/lib/i18n-editor-panel";

interface Props {
  value: string | undefined;
  onChange: (id: string | undefined) => void;
  lang: "pl" | "en";
  /** Napis przycisku bez wybranego wpisu. */
  label?: string;
}

interface PostHit {
  id: string;
  slug: string;
  title_pl: string | null;
  title_en: string | null;
}

const titleOf = (post: PostHit, lang: "pl" | "en"): string =>
  (lang === "en" ? post.title_en : post.title_pl) || post.title_pl || post.title_en || post.slug;

export function PostPicker({ value, onChange, lang, label: emptyLabel }: Props) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");

  const { data: bound } = useQuery({
    queryKey: ["post-picker-bound", value ?? ""],
    enabled: Boolean(value),
    queryFn: async () => {
      if (!value) return null;
      const { data } = await supabase
        .from("posts")
        .select("id, slug, title_pl, title_en")
        .eq("id", value)
        .maybeSingle();
      return (data as PostHit | null) ?? null;
    },
  });

  const { data: hits = [] } = useQuery({
    queryKey: ["post-picker-search", search],
    enabled: open && search.trim().length >= 2,
    staleTime: 30_000,
    queryFn: async () => {
      // Fraza trafia do filtra `.or()` PostgREST-a: przecinek, nawias albo
      // `%` / `*` rozbijałyby warunek - ta sama osłona co w `PagePicker`.
      const q = escapeLike(search.trim());
      if (q.length < 2) return [];
      const { data } = await supabase
        .from("posts")
        .select("id, slug, title_pl, title_en")
        .or(`title_pl.ilike.%${q}%,title_en.ilike.%${q}%,slug.ilike.%${q}%`)
        .eq("status", "published")
        .is("deleted_at", null)
        .limit(12);
      return (data as PostHit[] | null) ?? [];
    },
  });

  const label = useMemo(() => {
    if (!bound) return "";
    return titleOf(bound, lang);
  }, [bound, lang]);

  useEffect(() => {
    if (!open) setSearch("");
  }, [open]);

  return (
    <div className="space-y-1">
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="flex-1 h-8 px-2 rounded border border-border bg-background text-left text-xs hover:bg-muted truncate"
        >
          {value
            ? `${t("builder.picker.boundTo")} ${label || value.slice(0, 8)}`
            : (emptyLabel ?? t("builder.picker.bindPost"))}
        </button>
        {value && (
          <button
            type="button"
            onClick={() => onChange(undefined)}
            className="h-8 w-8 inline-flex items-center justify-center rounded border border-border hover:bg-destructive/10 text-destructive text-xs"
            aria-label={t("builder.picker.unbindPost")}
          >
            ×
          </button>
        )}
      </div>
      {open && (
        <div className="rounded border border-border bg-popover p-2 space-y-1">
          <Input
            autoFocus
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("builder.picker.searchPosts")}
            className="h-7 text-xs"
          />
          <div className="max-h-48 overflow-y-auto space-y-0.5">
            {hits.map((p) => {
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    onChange(p.id);
                    setOpen(false);
                  }}
                  className="w-full text-left px-2 py-1 rounded text-xs hover:bg-muted truncate"
                >
                  {titleOf(p, lang)}
                </button>
              );
            })}
            {!hits.length && search.trim().length >= 2 && (
              <div className="px-2 py-1 text-[11px] text-muted-foreground">
                {t("builder.picker.noResults")}
              </div>
            )}
            {search.trim().length < 2 && (
              <div className="px-2 py-1 text-[11px] text-muted-foreground">
                {t("builder.picker.searchHint")}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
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
      const { data, error } = await supabase
        .from("posts")
        .select("id, slug, title_pl, title_en, status, deleted_at")
        .in("id", ids);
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
            const hidden = posts && (!post || post.status !== "published" || post.deleted_at);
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
      <PostPicker
        value={undefined}
        lang={lang}
        label={t("builder.picker.addPost")}
        onChange={(id) => {
          if (id && !ids.includes(id)) save([...ids, id]);
        }}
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
      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Icon aria-hidden className="h-3.5 w-3.5" />
    </button>
  );
}
