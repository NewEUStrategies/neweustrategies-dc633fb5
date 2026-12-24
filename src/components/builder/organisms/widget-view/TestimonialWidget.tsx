// Widget "Opinia". Cytat pochodzi z edytora tekstu sformatowanego, więc jest
// HTML-em i wymaga sanitizeHtml (DOMPurify) - stąd własny, leniwy chunk zamiast
// gałęzi w SimpleWidgets, które jadą w chunku wejściowym każdej strony.
import type { WidgetContent } from "@/lib/builder/types";
import { AuthorByline } from "@/components/molecules/AuthorByline";
import {
  authorDisplayWithoutTitle,
  hasAuthorByline,
  resolveAuthorDisplay,
  widgetAuthorDisplayDefaults,
} from "@/lib/builder/authorDisplay";
import { pickI18n } from "@/lib/content-model/contentValue";
import { Quote, Star } from "@/lib/lucide-shim";
import { htmlToPlainText, safeImageUrl, sanitizeHtml } from "@/lib/sanitize";
import { getNum, getStr, type Lang } from "./frame";

/** Cudzysłów wewnątrz skrajnych akapitów, żeby nie wypadał do osobnej linii. */
function inQuotes(html: string): string {
  return html.replace(/^(\s*<p[^>]*>)?/, '$1"').replace(/(<\/p>\s*)?$/, '"$1');
}

export function TestimonialWidget({ content: c, lang }: { content: WidgetContent; lang: Lang }) {
  const quote = pickI18n(c, "quote", lang);
  const author = getStr(c, "author");
  const role = pickI18n(c, "role", lang);
  const avatar = safeImageUrl(getStr(c, "avatar"));
  const rating = getNum(c, "rating", 0);
  const variant = getStr(c, "variant") || "card";
  // Cytat nie ma tytułu: autor bierze rozmiar z panelu (już w HTML-u
  // z serwera), a nie z nagłówka sąsiedniego widgetu.
  const authorDisplay = authorDisplayWithoutTitle(
    resolveAuthorDisplay(c, lang, widgetAuthorDisplayDefaults("testimonial", c)),
  );
  const showAuthor = hasAuthorByline(author, authorDisplay);
  const containerCls =
    variant === "minimal"
      ? "space-y-3"
      : variant === "quote"
        ? "relative pl-10 space-y-3"
        : variant === "centered"
          ? "text-center space-y-4 max-w-xl mx-auto"
          : "bg-muted/30 rounded-lg p-6 space-y-4";
  const stars = rating > 0 && (
    <div className={`flex gap-0.5 text-brand ${variant === "centered" ? "justify-center" : ""}`}>
      {Array.from({ length: 5 }).map((_, i) => (
        <Star key={i} size={14} fill={i < rating ? "currentColor" : "none"} />
      ))}
    </div>
  );
  return (
    <figure className={containerCls}>
      {variant === "quote" && <Quote className="absolute left-0 top-0 w-7 h-7 text-brand/40" />}
      {stars}
      {htmlToPlainText(quote) && (
        <blockquote
          className="cms-post-excerpt italic [&_p+p]:mt-3"
          dangerouslySetInnerHTML={{ __html: sanitizeHtml(inQuotes(quote)) }}
        />
      )}
      {(showAuthor || role) && (
        <figcaption
          className={`flex flex-wrap items-center gap-3 ${variant === "centered" ? "justify-center" : ""}`}
        >
          {showAuthor && (
            <AuthorByline
              name={author}
              avatarUrl={avatar}
              display={authorDisplay}
              nameClassName="min-w-0"
            />
          )}
          {role && <div className="cms-meta text-muted-foreground">{role}</div>}
        </figcaption>
      )}
    </figure>
  );
}
