// Review Box - Foxiz style. Score badge + criterion bars + verdict + CTA.
// Emits schema.org Review JSON-LD when title/score are present.
import { safeJsonLd } from "@/lib/seo/jsonld";
import { useCurrentPostCtx } from "@/lib/content-model/postContext";

interface Criterion {
  label: string;
  score: number;
}
interface Props {
  title?: string;
  summary?: string;
  criteria: Criterion[];
  ctaLabel?: string;
  ctaHref?: string;
  scale?: number;
  lang?: "pl" | "en";
}

function colorForScore(pct: number): string {
  if (pct >= 0.8) return "bg-emerald-500";
  if (pct >= 0.6) return "bg-lime-500";
  if (pct >= 0.4) return "bg-brand";
  if (pct >= 0.2) return "bg-orange-500";
  return "bg-red-500";
}

/** Skala w granicach pola panelu (5-10) - ten sam wynik w obu miejscach. */
function clampScale(scale: number): number {
  return Number.isFinite(scale) ? Math.max(5, Math.min(10, scale)) : 10;
}

export function ReviewBlockView({
  title,
  summary,
  criteria,
  ctaLabel,
  ctaHref,
  scale: rawScale = 10,
  lang = "pl",
}: Props) {
  const author = useCurrentPostCtx()?.author?.name;
  const scale = clampScale(rawScale);
  const L =
    lang === "pl"
      ? { verdict: "Werdykt", overall: "Ocena ogólna", cta: "Sprawdź" }
      : { verdict: "Verdict", overall: "Overall score", cta: "Check it out" };
  const valid = (criteria ?? []).filter((c) => c.label.trim());
  // Bez kryteriów nie ma oceny: średnia z niczego to nie „0,0 na 10".
  const overall = valid.length ? valid.reduce((a, c) => a + c.score, 0) / valid.length : null;
  const hasButton = ctaLabel && ctaHref;
  if (overall === null && !title && !summary && !hasButton) return null;

  const jsonLd =
    title && overall !== null
      ? {
          "@context": "https://schema.org",
          "@type": "Review",
          name: title,
          itemReviewed: { "@type": "Thing", name: title },
          ...(author ? { author: { "@type": "Person", name: author } } : {}),
          reviewRating: {
            "@type": "Rating",
            ratingValue: overall.toFixed(1),
            bestRating: scale,
            worstRating: 0,
          },
          reviewBody: summary || "",
        }
      : null;

  return (
    <section className="not-prose my-6 rounded-lg border border-border bg-card overflow-hidden">
      <div className="flex items-stretch">
        {overall !== null && (
          <div
            className={`flex flex-col items-center justify-center px-5 py-4 text-primary-foreground ${colorForScore(overall / scale)}`}
          >
            <span className="text-3xl md:text-4xl font-bold leading-none">
              {overall.toFixed(1)}
            </span>
            <span className="text-[10px] uppercase tracking-wider opacity-90 mt-1">/ {scale}</span>
          </div>
        )}
        <div className="flex-1 self-center px-4 py-3 min-w-0">
          {title && <h3 className="text-base font-semibold m-0">{title}</h3>}
          {overall !== null && (
            <p className="text-xs uppercase tracking-wider text-muted-foreground mt-0.5">
              {L.overall}
            </p>
          )}
        </div>
        {hasButton && (
          <a
            href={ctaHref}
            target="_blank"
            rel="noopener noreferrer sponsored"
            className="hidden sm:flex items-center px-5 bg-primary text-primary-foreground font-medium text-sm hover:bg-primary/90 transition"
          >
            {ctaLabel}
          </a>
        )}
      </div>
      {valid.length > 0 && (
        <div className="px-4 py-3 border-t border-border space-y-2">
          {valid.map((c, i) => {
            // Ocena spoza skali (import) nie wypycha paska poza kartę.
            const pct = Math.max(0, Math.min(100, (c.score / scale) * 100));
            return (
              <div key={i} className="text-xs">
                <div className="flex justify-between mb-0.5">
                  <span className="font-medium text-foreground">{c.label}</span>
                  <span className="tabular-nums text-muted-foreground">{c.score.toFixed(1)}</span>
                </div>
                <div className="h-1.5 rounded-full bg-foreground/10 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${colorForScore(c.score / scale)}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
      {summary && (
        <div className="px-4 py-3 border-t border-border text-sm">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1">
            {L.verdict}
          </p>
          <p className="m-0 whitespace-pre-line">{summary}</p>
        </div>
      )}
      {hasButton && (
        <a
          href={ctaHref}
          target="_blank"
          rel="noopener noreferrer sponsored"
          className="sm:hidden flex items-center justify-center px-5 py-3 bg-primary text-primary-foreground font-medium text-sm hover:bg-primary/90 transition border-t border-border"
        >
          {ctaLabel}
        </a>
      )}
      {jsonLd && (
        <script
          type="application/ld+json"
          // safeJsonLd escapes </script> breakouts - editor-authored title /
          // summary cannot terminate the element and inject live HTML.
          dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }}
        />
      )}
    </section>
  );
}
