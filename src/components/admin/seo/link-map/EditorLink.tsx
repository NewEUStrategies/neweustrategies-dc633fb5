// Atom: tytuł treści prowadzący do jej edytora.
import { Link } from "@tanstack/react-router";
import type { ContentItem } from "@/lib/seo/contentScores";

export function EditorLink({ item, lang }: { item: ContentItem; lang: "pl" | "en" }) {
  return (
    <Link
      to={item.kind === "post" ? "/admin/posts/$slug" : "/admin/pages/$slug"}
      params={{ slug: item.slug }}
      className="font-medium hover:underline"
    >
      {item.title[lang] || item.title.pl || item.slug}
    </Link>
  );
}
