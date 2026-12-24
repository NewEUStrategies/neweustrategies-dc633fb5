// Co rola może zrobić na ekranach treści - tak samo, jak rozstrzyga RLS.
//
// Panel wpuszcza każdą rolę sztabową, a prawo zapisu mają wybrane. Autorytetem
// zostaje baza; tutaj tylko nie pokazujemy akcji, którą i tak by odrzuciła.
// W trakcie wczytywania ról akcje są widoczne, żeby nie migały redakcji.
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";

export interface ContentAccess {
  /** Administrator najemcy (rola `admin`, jak `has_role(..., 'admin')`). */
  readonly canAdminister: boolean;
  /** Administrator albo redaktor. */
  readonly canEdit: boolean;
  /** Tylko rola „autor": edytuje wyłącznie własne wiersze. */
  readonly ownOnly: boolean;
}

export function useContentAccess(): ContentAccess {
  const { loading, roles } = useAuth();
  const canAdminister = loading || roles.includes("admin");
  const canEdit = canAdminister || roles.includes("editor");
  return { canAdminister, canEdit, ownOnly: !canEdit && roles.includes("author") };
}

/**
 * Lustro `can_edit_post()`: administrator i redaktor edytują każdy wpis, autor
 * tylko swój (`posts.author_id`). `null` = jeszcze albo w ogóle nie wiadomo
 * (odczyt w toku, błąd) - wtedy nie blokujemy, rozstrzyga baza.
 */
export function useCanEditPost(postId: string | null): boolean | null {
  const { user } = useAuth();
  const { canEdit, ownOnly } = useContentAccess();
  const { data } = useQuery({
    queryKey: ["admin", "post-author", postId],
    enabled: ownOnly && Boolean(postId),
    queryFn: async (): Promise<{ authorId: string | null }> => {
      const { data: row, error } = await supabase
        .from("posts")
        .select("author_id")
        .eq("id", postId ?? "")
        .maybeSingle();
      if (error) throw error;
      return { authorId: row?.author_id ?? null };
    },
    staleTime: 60_000,
  });
  if (!ownOnly) return canEdit;
  if (!data) return null;
  return data.authorId !== null && data.authorId === user?.id;
}
