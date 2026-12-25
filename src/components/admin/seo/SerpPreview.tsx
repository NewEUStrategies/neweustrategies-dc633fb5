// Molecule: live Google-result preview. Renders exactly what the public
// head() will emit (same resolution chain + pixel truncation), so editors see
// the real snippet, not an approximation of the form state.
import { Globe } from "@/lib/lucide-shim";
import { truncateToPx, SERP_DESCRIPTION_LIMIT_PX, SERP_TITLE_LIMIT_PX } from "@/lib/seo/serp";
import { SITE_NAME, SITE_CANONICAL_ORIGIN } from "@/lib/seo/meta";

/** Host shown in the SERP preview - always the canonical brand origin, so the
 * admin never sees a preview/sandbox URL of the hosting platform. */
const CANONICAL_HOST = SITE_CANONICAL_ORIGIN.replace(/^https?:\/\//, "");

interface SerpPreviewProps {
  /** Final, resolved document title (with suffix when applicable). */
  title: string;
  /** Final, resolved description. */
  description: string;
  /**
   * NAZWA SERWISU rysowana w linii nad niebieskim linkiem.
   *
   * Domyślnie stała marki - tak jak było - ale zakładka strony głównej
   * (/admin/seo/homepage) pozwala tę nazwę edytować, a to WŁAŚNIE ta linia
   * decyduje, czy Google zdejmie z tytułu powtórzony prefiks marki. Podgląd,
   * który pokazywałby tu stałą, ukrywałby skutek jedynego pola, dla którego
   * tamten ekran powstał.
   */
  siteName?: string;
  /** Host shown in the URL line (defaults to the canonical brand host). */
  host?: string;
  /** Path segments after the host ("blog/moj-wpis"). */
  path: string;
  noindex?: boolean;
}

export function SerpPreview({
  title,
  description,
  host,
  path,
  noindex,
  siteName,
}: SerpPreviewProps) {
  const displayHost = host ?? CANONICAL_HOST;
  const displaySiteName = siteName?.trim() || SITE_NAME;
  const crumbs = path.split("/").filter(Boolean);
  return (
    <div className="rounded-lg border border-border bg-background p-4 relative overflow-hidden">
      {noindex && (
        <div className="absolute inset-0 z-10 grid place-items-center bg-background/85 backdrop-blur-[1px]">
          <span className="text-xs font-medium text-destructive border border-destructive/40 rounded-[6px] px-3 py-1">
            noindex
          </span>
        </div>
      )}
      <div className="font-[Arial,sans-serif]">
        <div className="flex items-center gap-2">
          <span className="grid place-items-center w-7 h-7 rounded-full bg-muted border border-border">
            <Globe className="w-3.5 h-3.5 text-muted-foreground" />
          </span>
          <span className="min-w-0">
            <span className="block text-[13px] leading-4 text-foreground">{displaySiteName}</span>
            <span className="block text-xs leading-4 text-muted-foreground truncate">
              {displayHost}
              {crumbs.map((c) => ` › ${c}`).join("")}
            </span>
          </span>
        </div>
        <p className="mt-1.5 text-xl leading-6 text-[#1a0dab] dark:text-[#8ab4f8] truncate">
          {truncateToPx(title, 20, SERP_TITLE_LIMIT_PX)}
        </p>
        <p className="mt-1 text-sm leading-5 text-muted-foreground">
          {truncateToPx(description, 14, SERP_DESCRIPTION_LIMIT_PX)}
        </p>
      </div>
    </div>
  );
}
