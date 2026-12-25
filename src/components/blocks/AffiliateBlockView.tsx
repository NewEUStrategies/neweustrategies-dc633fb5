// Affiliate product card (Foxiz-style).
import { Star } from "lucide-react";

interface Props {
  title: string;
  description?: string;
  image?: string;
  price?: string;
  currency?: string;
  store?: string;
  ctaLabel?: string;
  ctaHref?: string;
  rating?: number;
  sponsored?: boolean;
  lang?: "pl" | "en";
}

export function AffiliateBlockView(p: Props) {
  const L =
    p.lang === "pl"
      ? { sponsored: "Sponsorowane", buy: "Sprawdź ofertę", at: "w" }
      : { sponsored: "Sponsored", buy: "Check the offer", at: "at" };
  if (![p.title, p.description, p.image, p.price, p.ctaHref].some(Boolean)) return null;
  // Ocena w granicach pola panelu (0-5).
  const rating = typeof p.rating === "number" ? Math.max(0, Math.min(5, p.rating)) : 0;
  const rel =
    p.sponsored !== false ? "noopener noreferrer sponsored nofollow" : "noopener noreferrer";

  return (
    <aside className="not-prose my-6 flex flex-wrap rounded-lg border border-border bg-card overflow-hidden">
      {p.image ? (
        <div className="bg-muted" style={{ flex: "1 0 140px" }}>
          <img
            src={p.image}
            alt={p.title}
            className="w-full h-full object-cover aspect-square sm:aspect-auto"
            loading="lazy"
          />
        </div>
      ) : null}
      <div className="min-w-0 p-4 flex flex-col gap-2" style={{ flex: "999 1 13rem" }}>
        <div className="flex items-start gap-2">
          <div className="flex-1 min-w-0">
            {p.sponsored !== false && (
              <span className="inline-block text-[10px] uppercase tracking-wider text-muted-foreground border border-border rounded-[6px] px-1.5 py-0.5 mb-1">
                {L.sponsored}
              </span>
            )}
            {p.title && <h3 className="text-base font-semibold m-0 leading-tight">{p.title}</h3>}
            {p.store && (
              <p className="text-xs text-muted-foreground mt-0.5">
                {L.at} {p.store}
              </p>
            )}
          </div>
          {p.price && (
            <div className="text-right shrink-0">
              <p className="text-lg font-bold leading-none">{p.price}</p>
              {p.currency && (
                <p className="text-[10px] uppercase text-muted-foreground">{p.currency}</p>
              )}
            </div>
          )}
        </div>
        {rating > 0 && (
          <div className="flex items-center gap-0.5">
            {[1, 2, 3, 4, 5].map((n) => (
              <Star
                key={n}
                className={`w-3.5 h-3.5 ${n <= Math.round(rating) ? "fill-brand text-brand" : "text-muted-foreground"}`}
              />
            ))}
            <span className="ml-1 text-xs text-muted-foreground">{rating.toFixed(1)}</span>
          </div>
        )}
        {p.description && (
          <p className="text-sm text-muted-foreground m-0 whitespace-pre-line">{p.description}</p>
        )}
        {p.ctaHref && (
          <a
            href={p.ctaHref}
            target="_blank"
            rel={rel}
            className="mt-1 inline-flex items-center justify-center px-4 py-2 rounded-[6px] bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90 self-start"
          >
            {p.ctaLabel || L.buy}
          </a>
        )}
      </div>
    </aside>
  );
}
