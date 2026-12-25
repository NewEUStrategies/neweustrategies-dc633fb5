// Ścieżka treści z BIEŻĄCEGO slugu formularza i zapisanej ścieżki strony nadrzędnej.
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export interface ContentPathInput {
  kind: "post" | "page";
  slug: string;
  /** Wpis: strona bloga, strona: rodzic w drzewie. */
  pathSourcePageId: string | null;
  homepage: boolean;
}

/** Ścieżka bez ukośnika na początku; `known: false`, dopóki nie wczytano rodzica. */
export function useContentPath({ kind, slug, pathSourcePageId, homepage }: ContentPathInput): {
  path: string;
  known: boolean;
} {
  const { data: basePath } = useQuery({
    queryKey: ["seo-panel-path", kind, pathSourcePageId],
    enabled: !!pathSourcePageId,
    staleTime: 60_000,
    queryFn: async (): Promise<string | null> => {
      if (!pathSourcePageId) return null;
      const { data } = await supabase.rpc("page_full_path", { _page_id: pathSourcePageId });
      return typeof data === "string" ? data : null;
    },
  });
  // Strona główna siedzi pod samym originem (`/`, `/en`) - jej własny slug
  // (`/main`) to tylko przekierowanie 301 i tego adresu Google nie indeksuje.
  if (kind === "page" && homepage) return { path: "", known: true };
  if (kind === "post") return { path: `${basePath ?? "…"}/${slug}`, known: Boolean(basePath) };
  if (!pathSourcePageId) return { path: slug, known: true };
  return { path: basePath ? `${basePath}/${slug}` : slug, known: Boolean(basePath) };
}
