import { toCanonicalPublicUrl } from "@/lib/http/host";
import type * as React from "react";
// Floating reading rail - sticky left-side rail on long-form content.
// Combines: reading progress ring + interactive article ToC (scrollspy + jump)
// + social share actions. Desktop only (>= lg). Uses semantic tokens.
import { XIcon } from "@/components/atoms/XIcon";
import { useEffect, useMemo, useRef, useState } from "react";
import { useFocusTrap } from "@/lib/a11y/useFocusTrap";
import {
  // Twitter removed
  Facebook,
  Linkedin,
  Mail,
  Copy,
  Share2,
  Printer,
  List,
  X,
  BookOpen,
} from "@/lib/lucide-shim";
import { BrandIcon } from "@/components/atoms/BrandIcon";
import { BRAND_TILE_CLASS, brandTileStyle } from "@/components/common/brandTile";
import { useTranslation } from "react-i18next";
// Słownik paska udostępniania - import jako efekt uboczny trzyma go w chunku,
// który go czyta (wzorzec `i18n-post-experience.ts`).
import "@/lib/i18n-share";
import { toast } from "sonner";
import { SaveArticleButton } from "@/components/atoms/SaveArticleButton";
import type { BookmarkEntityType } from "@/hooks/useBookmarks";
import { getAnchorScrollOffset, smoothScrollToAnchor } from "@/lib/smoothAnchorScroll";
import { rafThrottle } from "@/lib/rafThrottle";
import type { ReadingPanelSettings, SocialKey } from "@/lib/sidebarBuilder/types";
import { DEFAULT_READING_PANEL_SETTINGS } from "@/lib/sidebarBuilder/types";
import { SidebarListenCard } from "@/components/audio/SidebarListenCard";
import { AuthorBusinessCard } from "@/components/post/AuthorBusinessCard";
// Skanowanie nagłówków + kotwice: wspólny moduł (lib/content/anchorScan),
// żeby pływający spis treści liczył identyfikatory tą samą funkcją co silniki
// richtext i bloków - inaczej `#kotwica` z serwera i z klienta się rozjeżdżają.
import { getArticleRoot, scanHeadings, type ScannedHeading } from "@/lib/content/anchorScan";

type Lang = "pl" | "en";

const enc = encodeURIComponent;

interface Props {
  title: string;
  /** Absolute URL of the post. When empty we use window.location at runtime. */
  url?: string;
  /** Post/page id - when present, a signed-in user's "Save for later" persists
   *  to their account (user_bookmarks) instead of only device localStorage. */
  entityId?: string;
  entityType?: BookmarkEntityType;
  lang: Lang;
  /** Hide automatically until user scrolls past N px from top. Default 240. */
  showAfter?: number;
  /**
   * "rail"    - fixed floating panel on the left (default, classic).
   * "sidebar" - sticky inline panel rendered inside the right sidebar slot.
   *             Always visible (no scroll-gated reveal) and full sidebar width.
   */
  variant?: "rail" | "sidebar";
  /** CMS-driven config: which sub-features and social platforms to show. */
  settings?: Partial<ReadingPanelSettings>;
  /** Włącza widget odsłuchu (TTS) nad Spisem Treści. Tylko dla wpisów tekstowych. */
  listen?: {
    postId: string;
    title: string;
    author?: string | null;
    authorId?: string | null;
    authorHref?: string | null;
    authorAvatarUrl?: string | null;
    authorJobTitle?: string | null;
    authorCompany?: string | null;
    authorBio?: string | null;
    authorEmail?: string | null;
    authorXUrl?: string | null;
    authorLinkedinUrl?: string | null;
    authorFacebookUrl?: string | null;
    authorInstagramUrl?: string | null;
    authorWebsiteUrl?: string | null;
    authorSpotifyUrl?: string | null;
    authorCustomSocials?: Array<{ label: string; url: string; iconUrl?: string }> | null;
    readMinutes?: number | null;
    /** Wgrany MP3 dla bieżącego języka - gdy podany, TTS jest pomijany. */
    audioUrl?: string | null;
    /**
     * `false` = bez karty odsłuchu (treść na hasło albo za paywallem: TTS
     * odmawia, a narracja wydałaby treść spoza bramki). Wizytówka autora,
     * którą niesie ten sam obiekt, zostaje. Brak pola = odsłuch dostępny.
     */
    playable?: boolean;
  } | null;
}

/** Pozycja pływającego spisu treści - kształt zwracany przez `scanHeadings`. */
type TocItem = ScannedHeading;

export function FloatingShareBar({
  title,
  url,
  entityId,
  entityType = "post",
  lang,
  showAfter = 240,
  variant = "rail",
  settings,
  listen,
}: Props) {
  const cfg: ReadingPanelSettings = useMemo(
    () => ({
      ...DEFAULT_READING_PANEL_SETTINGS,
      ...(settings ?? {}),
      social: { ...DEFAULT_READING_PANEL_SETTINGS.social, ...(settings?.social ?? {}) },
    }),
    [settings],
  );
  const isSidebar = variant === "sidebar";
  const [visible, setVisible] = useState(false);
  const [href, setHref] = useState(url ?? "");
  const [progress, setProgress] = useState(0);
  const [items, setItems] = useState<TocItem[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const activeRef = useRef<string | null>(null);

  const railRef = useRef<HTMLElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  useFocusTrap(sheetRef, mobileOpen);
  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobileOpen]);
  // Napisy w języku ARTYKUŁU (`lang`), nie interfejsu - udostępniany jest TEN
  // tekst, więc etykieta kanału musi mówić jego językiem. Stąd jawne `lng`.
  //
  // KLUCZ PODAJEMY W CAŁOŚCI przy każdym wywołaniu. Skrócenie go przez wrapper
  // doklejający prefiks (`t("share.bar.share")` -> `share.bar.share`) jest wygodne
  // i BŁĘDNE: bramka `i18nKeyDrift` skanuje kod STATYCZNIE i widzi wtedy klucz
  // `bar.share`, którego nie ma w żadnym słowniku - a to znaczy, że przestaje
  // pilnować rozjazdu kod <-> słownik dla całej tej powierzchni. Sprawdzone:
  // wrapper wywalił bramkę na 28 kluczach.
  const { t: translate } = useTranslation();
  const t = useMemo(() => (key: string) => translate(key, { lng: lang }), [translate, lang]);

  // Re-read the URL when the article changes (entityId/title), not only on
  // mount - the post subtree is reused on client-side post->post navigation, so
  // a mount-only capture would keep sharing/saving the previous article's URL.
  useEffect(() => {
    // Nigdy nie udostępniamy hosta podglądu/hostingu - zawsze domena marki.
    if (!url && typeof window !== "undefined") setHref(toCanonicalPublicUrl(window.location.href));
  }, [url, entityId, title]);

  // Scan headings (h1-h5) within the article body. Assign IDs when missing.
  useEffect(() => {
    const scan = (): void => {
      const root = getArticleRoot();
      if (!root) {
        setItems([]);
        return;
      }
      setItems(scanHeadings(root));
    };
    scan();
    // Re-scan if content lazy-mounts (related posts, ads, etc.).
    const obs = new MutationObserver(() => scan());
    const root = getArticleRoot();
    if (root) obs.observe(root, { childList: true, subtree: true });
    return () => obs.disconnect();
  }, []);

  // Reading progress + visibility. rAF-throttle: getBoundingClientRect (odczyt
  // layoutu) + dwa setState odpalają raz na klatkę, nie raz na zdarzenie -
  // to najgorętszy handler strony artykułu (INP/TBT).
  useEffect(() => {
    const onScroll = rafThrottle((): void => {
      const y = window.scrollY;
      const nextVisible = y > showAfter;
      setVisible((current) => (current === nextVisible ? current : nextVisible));
      const root = getArticleRoot();
      if (root) {
        const rect = root.getBoundingClientRect();
        const start = window.scrollY + rect.top;
        const end = start + rect.height - window.innerHeight;
        const pct = end > start ? (window.scrollY - start) / (end - start) : 0;
        const nextProgress = Math.min(1, Math.max(0, pct));
        setProgress((current) =>
          Math.abs(current - nextProgress) < 0.001 ? current : nextProgress,
        );
      }
    });
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      onScroll.cancel();
    };
  }, [showAfter]);

  // Scrollspy for active heading.
  useEffect(() => {
    if (items.length === 0) return;
    const els = items
      .map((i) => document.getElementById(i.id))
      .filter((e): e is HTMLElement => !!e);
    if (els.length === 0) return;
    // IntersectionObserver potrafił pominąć sekcję przy szybkim scrollu, bo
    // obserwował wąski pas ekranu. Pozycję wyliczamy raz na klatkę na podstawie
    // wszystkich nagłówków - bez migotania i bez przeskoku o kilka pozycji.
    const updateActive = rafThrottle((): void => {
      const activationLine = getAnchorScrollOffset() + 24;
      let next = els[0]?.id ?? null;
      for (const heading of els) {
        if (heading.getBoundingClientRect().top <= activationLine) next = heading.id;
        else break;
      }
      if (next !== activeRef.current) {
        activeRef.current = next;
        setActive(next);
      }
    });
    updateActive();
    window.addEventListener("scroll", updateActive, { passive: true });
    window.addEventListener("resize", updateActive, { passive: true });
    return () => {
      window.removeEventListener("scroll", updateActive);
      window.removeEventListener("resize", updateActive);
      updateActive.cancel();
    };
  }, [items]);

  const u = href || "";
  const links = useMemo(() => {
    const all: {
      id: SocialKey;
      label: string;
      icon: React.ComponentType<{ className?: string }>;
      href: string;
    }[] = [
      {
        id: "x",
        label: t("share.channel.x"),
        icon: XIcon,
        href: `https://twitter.com/intent/tweet?url=${enc(u)}&text=${enc(title)}`,
      },
      {
        id: "facebook",
        label: t("share.channel.facebook"),
        icon: Facebook,
        href: `https://www.facebook.com/sharer/sharer.php?u=${enc(u)}`,
      },
      {
        id: "linkedin",
        label: t("share.channel.linkedin"),
        icon: Linkedin,
        href: `https://www.linkedin.com/sharing/share-offsite/?url=${enc(u)}`,
      },
      {
        id: "mail",
        label: t("share.channel.mail"),
        icon: Mail,
        href: `mailto:?subject=${enc(title)}&body=${enc(u)}`,
      },
      {
        id: "whatsapp",
        label: t("share.channel.whatsapp"),
        icon: Share2,
        href: `https://wa.me/?text=${enc(title + " " + u)}`,
      },
      {
        id: "telegram",
        label: t("share.channel.telegram"),
        icon: Share2,
        href: `https://t.me/share/url?url=${enc(u)}&text=${enc(title)}`,
      },
      {
        id: "reddit",
        label: t("share.channel.reddit"),
        icon: Share2,
        href: `https://www.reddit.com/submit?url=${enc(u)}&title=${enc(title)}`,
      },
    ];
    return all.filter((l) => cfg.social[l.id]);
  }, [u, title, t, cfg.social]);

  const onCopy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(u);
      toast.success(t("share.bar.copied"));
    } catch {
      // Clipboard may be blocked (insecure context, permission); fall back silently.
    }
  };

  // One action for print AND PDF: both ran window.print() anyway (the browser
  // print dialog offers "Save as PDF"), so two differently-labeled buttons -
  // "PDF" suggesting a download - were misleading. Shown when the CMS config
  // enables either showPrint or showPdf.
  const onPrintPdf = (): void => {
    window.print();
  };

  // "Save for later" mieszka w atomie SaveArticleButton (jeden przycisk, jeden
  // stan zapisu dla panelu, arkusza mobilnego i paska czytania). Sam zapis
  // rozstrzyga useSaveArticle: zalogowany -> konto (user_bookmarks, widoczne w
  // /reading-list i /profile/bookmarks), gość -> localStorage albo popup
  // logowania, zgodnie z ustawieniami personalizacji.

  const jumpTo = (id: string): void => {
    const el = document.getElementById(id);
    if (!el) return;
    setMobileOpen(false);
    activeRef.current = id;
    setActive(id);
    smoothScrollToAnchor(id);
  };

  // SVG ring geometry
  const ringSize = 44;
  const ringStroke = 3;
  const r = (ringSize - ringStroke) / 2;
  const c = 2 * Math.PI * r;
  const dash = c * progress;

  const hasToc = cfg.showToc && items.length > 0;
  const activeIdx = items.findIndex((i) => i.id === active);
  const currentNum = activeIdx >= 0 ? activeIdx + 1 : hasToc ? 1 : 0;
  const currentTitle = items[activeIdx]?.text ?? items[0]?.text ?? "";
  const pct = Math.round(progress * 100);

  return (
    <>
      {isSidebar && listen && (
        // Sidebar startuje równo z paskiem akcji wpisu ("30 min czytania /
        // Udostępnij pełny artykuł") - bez dodatkowego offsetu u góry.
        // Na mobile odsłuch renderuje się w głównej kolumnie artykułu,
        // bezpośrednio pod sekcją "Share article + Recommend us", żeby nie
        // wędrował na sam dół sidebara na wąskich ekranach.
        <>
          {listen.playable !== false && (
            <div className="hidden lg:block">
              <SidebarListenCard
                postId={listen.postId}
                lang={lang}
                title={listen.title}
                author={listen.author ?? null}
                authorHref={listen.authorHref ?? null}
                readMinutes={listen.readMinutes ?? null}
                audioUrl={listen.audioUrl ?? null}
                postHref={href || undefined}
              />
            </div>
          )}
          {listen.author && (
            <div>
              <AuthorBusinessCard
                lang={lang}
                name={listen.author}
                authorId={listen.authorId ?? null}
                avatarUrl={listen.authorAvatarUrl}
                href={listen.authorHref}
                jobTitle={listen.authorJobTitle}
                company={listen.authorCompany}
                bio={listen.authorBio}
                email={listen.authorEmail}
                xUrl={listen.authorXUrl}
                linkedinUrl={listen.authorLinkedinUrl}
                facebookUrl={listen.authorFacebookUrl}
                instagramUrl={listen.authorInstagramUrl}
                websiteUrl={listen.authorWebsiteUrl}
                spotifyUrl={listen.authorSpotifyUrl}
                customSocials={listen.authorCustomSocials}
              />
            </div>
          )}
        </>
      )}
      <aside
        ref={railRef}
        data-floating-share
        data-variant={variant}
        aria-label={t("share.bar.share")}
        className={[
          "hidden lg:flex flex-col",
          isSidebar
            ? "sticky top-24 w-full max-h-[calc(100vh-7rem)]"
            : "fixed left-5 top-1/2 -translate-y-1/2 z-40 w-[248px] max-h-[min(86vh,720px)]",
          "rounded-[5px] border border-border/70 bg-background/95 backdrop-blur-xl",
          "shadow-[0_10px_40px_-12px_rgba(0,0,0,0.25)] overflow-hidden",
          "transition-all duration-300 ease-out",
          isSidebar
            ? "opacity-100"
            : visible
              ? "opacity-100 translate-x-0"
              : "opacity-0 -translate-x-4 pointer-events-none",
        ].join(" ")}
      >
        {/* Top progress bar */}
        {cfg.showProgress && (
          <div className="h-1 w-full bg-muted/60" aria-hidden>
            <div
              className="h-full origin-left bg-brand will-change-transform transition-transform duration-100 ease-linear motion-reduce:transition-none"
              style={{ transform: `scaleX(${progress})` }}
            />
          </div>
        )}

        {/* Header row: book icon + title + counter */}
        <div className="flex items-center gap-2.5 px-3 pt-3 pb-2">
          <span className="shrink-0 h-8 w-8 rounded-full bg-brand/10 grid place-items-center">
            <BookOpen className="w-4 h-4 text-brand" />
          </span>
          <span className="cms-widget-kicker font-extrabold tracking-[0.18em] text-foreground flex-1 truncate">
            {t("share.bar.tocTitle")}
          </span>
          {hasToc && (
            <span className="cms-toc-index font-semibold text-muted-foreground tabular-nums shrink-0">
              {currentNum}/{items.length}
            </span>
          )}
        </div>

        {/* Interactive ToC list */}
        {hasToc && (
          <nav aria-label={t("share.bar.toc")} className="overflow-y-auto flex-1 min-h-0 px-2 pb-2">
            <ul className="flex flex-col gap-0.5">
              {items.map((it) => {
                const isActive = active === it.id;
                return (
                  <li key={it.id}>
                    <button
                      type="button"
                      onClick={() => jumpTo(it.id)}
                      aria-current={isActive ? "true" : undefined}
                      title={it.text}
                      className={[
                        "group relative w-full text-left flex items-start py-2 pr-2 rounded-[5px] transition-[color,background-color] duration-200 ease-out motion-reduce:transition-none",
                        it.level === 1
                          ? "pl-3"
                          : it.level === 2
                            ? "pl-4"
                            : it.level === 3
                              ? "pl-6"
                              : it.level === 4
                                ? "pl-8"
                                : "pl-10",
                        isActive
                          ? "bg-muted text-foreground"
                          : "text-muted-foreground hover:text-foreground hover:bg-muted/40",
                      ].join(" ")}
                    >
                      {/* Active left bar */}
                      <span
                        aria-hidden
                        className={[
                          "absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-[5px] bg-brand",
                          "origin-center transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none",
                          isActive ? "opacity-100 scale-y-100" : "opacity-0 scale-y-50",
                        ].join(" ")}
                      />
                      <span
                        className={[
                          "cms-toc-item block tracking-tight line-clamp-2",
                          isActive ? "font-semibold" : "font-medium",
                        ].join(" ")}
                      >
                        {it.text}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>
        )}

        {/* Share + Actions card - visually distinct, premium */}
        <div className="rounded-[5px] border border-border/70 bg-gradient-to-b from-muted/40 to-muted/10 p-2.5 m-3 mt-2">
          <span className="cms-widget-note font-bold tracking-widest uppercase text-muted-foreground inline-flex items-center gap-1.5 mb-2 px-0.5">
            <Share2 className="w-3 h-3" /> {t("share.bar.share")}
          </span>

          {/* Social row - to samo zachowanie kafelka co pasek social w nagłówku/stopce */}
          <div className="grid grid-cols-5 gap-1">
            {links.map((l) => {
              const Icon = l.icon;
              return (
                <a
                  key={l.id}
                  href={l.href}
                  target={l.id === "mail" ? "_self" : "_blank"}
                  rel="noopener noreferrer"
                  aria-label={l.label}
                  title={l.label}
                  style={brandTileStyle(l.id)}
                  className={`${BRAND_TILE_CLASS} h-9 w-full text-muted-foreground`}
                >
                  <BrandIcon
                    name={l.id}
                    fallback={Icon}
                    alt={l.label}
                    className="w-[15px] h-[15px]"
                  />
                </a>
              );
            })}
            {cfg.social.copy && (
              <button
                type="button"
                onClick={onCopy}
                aria-label={t("share.bar.copy")}
                title={t("share.bar.copy")}
                style={brandTileStyle("website")}
                className={`${BRAND_TILE_CLASS} h-9 w-full text-muted-foreground`}
              >
                <Copy className="w-[15px] h-[15px]" />
              </button>
            )}
          </div>

          {/* Divider */}
          <div className="my-2 h-px bg-border/60" />

          {/* Save-later + Print/PDF - labeled action buttons */}
          {cfg.showSaveLater && (
            <SaveArticleButton
              title={title}
              lang={lang}
              entityId={entityId}
              entityType={entityType}
              url={href || undefined}
              variant="labelled"
              className="cms-widget-kicker mb-1.5 h-9"
            />
          )}
          {(cfg.showPdf || cfg.showPrint) && (
            <div className="grid gap-1.5 grid-cols-1">
              <button
                type="button"
                onClick={onPrintPdf}
                aria-label={t("share.bar.printPdf")}
                title={t("share.bar.printPdf")}
                className="cms-widget-kicker inline-flex items-center justify-center gap-1.5 h-9 rounded-[5px] bg-brand text-brand-foreground font-semibold tracking-tight hover:opacity-90 active:scale-[0.98] transition shadow-sm"
              >
                <Printer
                  className="w-[14px] h-[14px] [&_*]:stroke-current"
                  style={{ color: "currentColor" }}
                />
                {t("share.bar.printPdf")}
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile floating progress FAB - bottom-left */}
      <button
        type="button"
        onClick={() => setMobileOpen(true)}
        aria-label={t("share.bar.toc")}
        aria-expanded={mobileOpen}
        data-floating-share-fab
        className={[
          "lg:hidden fixed left-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-40",
          "h-14 w-14 rounded-full grid place-items-center",
          "bg-background/95 border border-border/70 backdrop-blur-xl",
          "shadow-[0_10px_30px_-8px_rgba(0,0,0,0.35)] active:scale-95",
          "transition-all duration-300 ease-out",
          visible && !mobileOpen
            ? "opacity-100 translate-y-0"
            : "opacity-0 translate-y-6 pointer-events-none",
        ].join(" ")}
      >
        <span
          className="relative grid place-items-center"
          style={{ width: ringSize, height: ringSize }}
        >
          <svg width={ringSize} height={ringSize} className="-rotate-90 absolute inset-0">
            <circle
              cx={ringSize / 2}
              cy={ringSize / 2}
              r={r}
              fill="none"
              stroke="currentColor"
              strokeWidth={ringStroke}
              className="text-border"
            />
            <circle
              cx={ringSize / 2}
              cy={ringSize / 2}
              r={r}
              fill="none"
              stroke="currentColor"
              strokeWidth={ringStroke}
              strokeLinecap="round"
              strokeDasharray={`${dash} ${c}`}
              className="text-brand"
            />
          </svg>
          <List className="w-4 h-4 text-foreground" />
        </span>
      </button>

      {/* Mobile bottom sheet */}
      <div
        className={[
          "lg:hidden fixed inset-0 z-50 transition-opacity duration-200",
          mobileOpen ? "opacity-100" : "opacity-0 pointer-events-none",
        ].join(" ")}
        aria-hidden={!mobileOpen}
      >
        <div
          tabIndex={-1}
          aria-hidden="true"
          className="absolute inset-0 bg-black/50 backdrop-blur-sm"
          onClick={() => setMobileOpen(false)}
        />
        <div
          ref={sheetRef}
          role="dialog"
          aria-modal={mobileOpen}
          aria-label={t("share.bar.toc")}
          className={[
            "absolute left-0 right-0 bottom-0",
            "max-h-[85vh] flex flex-col",
            "rounded-t-[5px] border-t border-border/70 bg-background",
            "shadow-[0_-10px_40px_-12px_rgba(0,0,0,0.4)]",
            "transition-transform duration-300 ease-out",
            mobileOpen ? "translate-y-0" : "translate-y-full",
            "pb-[max(0.75rem,env(safe-area-inset-bottom))]",
          ].join(" ")}
        >
          {/* grab handle */}
          <div className="pt-2 pb-1.5 flex justify-center">
            <span className="h-1.5 w-10 rounded-full bg-border" />
          </div>

          {/* Top progress bar */}
          <div className="h-1 w-full bg-muted/60" aria-hidden>
            <div
              className="h-full origin-left bg-brand will-change-transform transition-transform duration-100 ease-linear motion-reduce:transition-none"
              style={{ transform: `scaleX(${progress})` }}
            />
          </div>

          {/* Header row */}
          <div className="flex items-center gap-2.5 px-4 pt-3 pb-2">
            <span className="shrink-0 h-9 w-9 rounded-full bg-brand/10 grid place-items-center">
              <BookOpen className="w-[18px] h-[18px] text-brand" />
            </span>
            <span className="cms-widget-label font-extrabold tracking-[0.18em] text-foreground flex-1 truncate">
              {t("share.bar.tocTitle")}
            </span>
            {hasToc && (
              <span className="cms-widget-label font-semibold text-muted-foreground tabular-nums shrink-0">
                {currentNum}/{items.length}
              </span>
            )}
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label={translate("common.close", { lng: lang })}
              className="shrink-0 h-9 w-9 rounded-[5px] grid place-items-center text-muted-foreground hover:text-foreground hover:bg-muted transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* ToC */}
          {hasToc && (
            <nav
              aria-label={t("share.bar.toc")}
              className="overflow-y-auto px-2 py-1 flex-1 min-h-0"
            >
              <ul className="flex flex-col gap-0.5">
                {items.map((it) => {
                  const isActive = active === it.id;
                  return (
                    <li key={it.id}>
                      <button
                        type="button"
                        onClick={() => jumpTo(it.id)}
                        aria-current={isActive ? "true" : undefined}
                        className={[
                          "group relative w-full text-left flex items-start py-2.5 pr-3 rounded-[5px] transition-[color,background-color] duration-200 ease-out motion-reduce:transition-none",
                          it.level === 1
                            ? "pl-4"
                            : it.level === 2
                              ? "pl-5"
                              : it.level === 3
                                ? "pl-8"
                                : it.level === 4
                                  ? "pl-11"
                                  : "pl-14",
                          isActive
                            ? "bg-muted text-foreground"
                            : "text-muted-foreground active:bg-muted/40",
                        ].join(" ")}
                      >
                        <span
                          aria-hidden
                          className={[
                            "absolute left-0 top-2 bottom-2 w-[3px] rounded-r-[5px] bg-brand",
                            "origin-center transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none",
                            isActive ? "opacity-100 scale-y-100" : "opacity-0 scale-y-50",
                          ].join(" ")}
                        />
                        <span
                          className={[
                            "cms-widget-title block tracking-tight line-clamp-2",
                            isActive ? "font-semibold" : "font-medium",
                          ].join(" ")}
                        >
                          {it.text}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </nav>
          )}

          {/* Bottom status: % read + current section */}
          {hasToc && (
            <div className="border-t border-border/60 px-4 py-2.5 bg-muted/30">
              <div className="flex items-baseline justify-between gap-2 mb-1.5">
                <span className="cms-widget-label font-semibold text-foreground tabular-nums shrink-0">
                  {pct}%{" "}
                  <span className="text-muted-foreground font-normal">{t("share.bar.read")}</span>
                </span>
                <span className="cms-widget-label text-muted-foreground truncate text-right min-w-0">
                  {currentTitle}
                </span>
              </div>
              <div className="h-[3px] w-full bg-muted rounded-full overflow-hidden">
                <div
                  className="h-full origin-left bg-brand will-change-transform transition-transform duration-100 ease-linear motion-reduce:transition-none"
                  style={{ transform: `scaleX(${progress})` }}
                />
              </div>
            </div>
          )}

          {/* Share + actions */}
          <div className="px-4 pt-3 border-t border-border/60">
            <span className="cms-widget-note font-bold tracking-widest uppercase text-muted-foreground inline-flex items-center gap-1.5 mb-2">
              <Share2 className="w-3 h-3" /> {t("share.bar.share")}
            </span>
            <div className="grid grid-cols-5 gap-1.5">
              {links.map((l) => {
                const Icon = l.icon;
                return (
                  <a
                    key={l.id}
                    href={l.href}
                    target={l.id === "mail" ? "_self" : "_blank"}
                    rel="noopener noreferrer"
                    aria-label={l.label}
                    className="inline-flex items-center justify-center h-11 rounded-[5px] border border-border/60 text-muted-foreground active:text-brand active:bg-muted transition"
                  >
                    <BrandIcon
                      name={l.id}
                      fallback={Icon}
                      alt={l.label}
                      className="w-[17px] h-[17px]"
                    />
                  </a>
                );
              })}
              {cfg.social.copy && (
                <button
                  type="button"
                  onClick={onCopy}
                  aria-label={t("share.bar.copy")}
                  title={t("share.bar.copy")}
                  className="inline-flex items-center justify-center h-11 rounded-[5px] border border-border/60 text-muted-foreground active:text-brand active:bg-muted transition"
                >
                  <Copy className="w-[17px] h-[17px]" />
                </button>
              )}
            </div>
            {cfg.showSaveLater && (
              <SaveArticleButton
                title={title}
                lang={lang}
                entityId={entityId}
                entityType={entityType}
                url={href || undefined}
                variant="labelled"
                className="mt-2.5"
              />
            )}
            {/* Same CMS config as the desktop rail - the sheet must not show
                actions the settings turned off. */}
            {(cfg.showPdf || cfg.showPrint) && (
              <div className="grid grid-cols-1 gap-2 mt-2.5">
                <button
                  type="button"
                  onClick={onPrintPdf}
                  aria-label={t("share.bar.printPdf")}
                  title={t("share.bar.printPdf")}
                  className="cms-widget-label inline-flex items-center justify-center gap-1.5 h-11 rounded-[5px] bg-brand text-brand-foreground font-semibold tracking-tight active:scale-[0.98] transition shadow-sm"
                >
                  <Printer className="w-[15px] h-[15px]" />
                  {t("share.bar.printPdf")}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
