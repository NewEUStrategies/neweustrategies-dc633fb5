// Widget "Team member" - kafelek osoby (portret + etykieta programu + imię +
// stanowisko) z modalem po kliknięciu (bio, kontakt, social media). Ikony
// social pobierane są z biblioteki (icon_library) z fallbackiem do Lucide.
import { useRef, useState, type CSSProperties } from "react";
import type { WidgetNode, WidgetContent } from "@/lib/builder/types";
import { safeImageUrl, safeUrl } from "@/lib/sanitize";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { AppLink } from "@/components/atoms/AppLink";
import { BrandIcon } from "@/components/atoms/BrandIcon";
import { XIcon } from "@/components/atoms/XIcon";
import { Facebook, Linkedin, Globe, User as UserIcon, Instagram, Youtube } from "@/lib/lucide-shim";
import { profileHref } from "@/lib/profile/profileHref";
import { localizedPath } from "@/lib/i18n/localePath";
import { asNum, asStr, pickI18n } from "@/lib/content-model/contentValue";
import { getStr, type Lang } from "./frame";
import { RichText } from "./RichText";

type SocialKey = "x" | "facebook" | "linkedin" | "instagram" | "youtube" | "website";

const SOCIAL_FALLBACK: Record<SocialKey, React.ComponentType<{ className?: string }>> = {
  x: XIcon,
  facebook: Facebook,
  linkedin: Linkedin,
  instagram: Instagram,
  youtube: Youtube,
  website: Globe,
};

const SOCIAL_LABEL: Record<SocialKey, string> = {
  x: "X",
  facebook: "Facebook",
  linkedin: "LinkedIn",
  instagram: "Instagram",
  youtube: "YouTube",
  website: "Website",
};

/**
 * Kafelek dobiera treść do WŁASNEJ szerokości, nie do szerokości okna: karta na
 * całą szerokość telefonu pokazuje tyle samo co karta w kolumnie na komputerze.
 * Ekran dotykowy nie ma najechania, więc podpis stoi na nim od razu.
 */
const CARD_CSS =
  ".cms-team-member{container-type:inline-size}" +
  "@container (width<12rem){.cms-team-member [data-more]{display:none}" +
  ".cms-team-member [data-who]{padding:6px 4px}" +
  ".cms-team-member [data-who]>*{text-transform:none;letter-spacing:0;overflow-wrap:anywhere}}" +
  "@media (hover:none){.cms-team-member [data-who]{opacity:1;translate:none;background:linear-gradient(transparent,rgb(0 0 0/.75))}}";

function localized(c: Record<string, unknown>, key: string, lang: Lang): string {
  // Klucz bez języka to najstarsze zapisy; pola dwujęzyczne mają pierwszeństwo,
  // także wyczyszczone.
  return c[`${key}_pl`] === undefined && c[`${key}_en`] === undefined
    ? asStr(c[key])
    : pickI18n(c, key, lang);
}

export function TeamMemberWidget({
  node,
  lang,
  editable,
}: {
  node: WidgetNode;
  lang: Lang;
  editable?: boolean;
}) {
  const c = (node.content ?? {}) as WidgetContent;
  const cRaw = c as unknown as Record<string, unknown>;
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const photo = safeImageUrl(getStr(c, "photo") || getStr(c, "image"));
  const name = getStr(c, "name");
  const cardName = name || (lang === "pl" ? "Członek zespołu" : "Team member");
  const position = localized(cRaw, "position", lang);
  const programLabel = localized(cRaw, "programLabel", lang);
  const bio = localized(cRaw, "bio", lang);
  const email = getStr(c, "email");
  const phone = getStr(c, "phone");
  const authorSlug = getStr(c, "authorSlug");
  const overlayAlpha = Math.min(1, Math.max(0, asNum(cRaw.overlayAlpha, 0.55)));
  const accent = getStr(c, "accentColor") || "var(--brand)";

  const socials: Array<{ key: SocialKey; url: string }> = (
    ["x", "facebook", "linkedin", "instagram", "youtube", "website"] as SocialKey[]
  )
    .map((key) => {
      const raw = getStr(c, key).trim();
      if (!raw) return { key, url: "" };
      const url = safeUrl(raw, "");
      return { key, url: url && url !== "#" ? url : "" };
    })
    .filter((s) => Boolean(s.url));

  const cardMaxWidthRaw = Number(cRaw.cardMaxWidth);
  const cardMaxWidth =
    Number.isFinite(cardMaxWidthRaw) && cardMaxWidthRaw > 0 ? cardMaxWidthRaw : undefined;

  const cardStyle: CSSProperties = {
    backgroundImage: photo ? `url("${photo}")` : undefined,
    backgroundSize: "cover",
    backgroundPosition: "center",
    ...(cardMaxWidth ? { maxWidth: `${cardMaxWidth}px`, marginInline: "auto" } : {}),
  };

  const openModal = () => {
    if (editable) return; // podczas edycji nie otwieramy modala – właściwości ustawia się z boku
    setOpen(true);
  };

  return (
    <>
      <style>{CARD_CSS}</style>
      <button
        ref={triggerRef}
        type="button"
        onClick={openModal}
        aria-label={cardName}
        className="cms-team-member group relative block w-full overflow-hidden rounded-xl border border-border/40 bg-[color:var(--surface-2,#0b1220)] text-white text-left aspect-[3/4] transition-transform hover:-translate-y-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--brand)]/60"
        style={cardStyle}
        data-team-member-id={node.id}
      >
        {/* Base gradient - subtle, guarantees legibility of the top program label */}
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 transition-opacity duration-300 group-hover:opacity-0 group-focus-visible:opacity-0"
          style={{
            background: `linear-gradient(180deg, rgba(0,0,0,${overlayAlpha * 0.45}) 0%, rgba(0,0,0,0) 45%, rgba(0,0,0,0) 100%)`,
          }}
        />
        {/* Hover overlay - reveals identity on interaction */}
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100 group-focus-visible:opacity-100"
          style={{
            background: `linear-gradient(180deg, rgba(0,0,0,${Math.min(1, overlayAlpha + 0.25)}) 0%, rgba(0,0,0,${Math.min(1, overlayAlpha + 0.15)}) 100%)`,
          }}
        />
        {!photo && (
          <span
            aria-hidden
            data-icon-inherit=""
            className="absolute inset-0 flex items-center justify-center text-white/30"
          >
            <UserIcon className="h-16 w-16" />
          </span>
        )}
        {programLabel && (
          <span
            data-more
            className="absolute inset-x-0 top-4 px-2 text-center text-[10px] font-semibold uppercase tracking-[0.18em] text-white/85"
          >
            {programLabel}
          </span>
        )}
        {/* Podpis: imię, stanowisko, ikony profili - po najechaniu, a na ekranie dotykowym zawsze. */}
        <span
          data-who
          className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center gap-2 p-4 text-center opacity-0 translate-y-2 transition-all duration-300 group-hover:opacity-100 group-hover:translate-y-0 group-focus-visible:opacity-100 group-focus-visible:translate-y-0"
        >
          {name && (
            <span
              className="block font-display font-bold uppercase leading-tight tracking-wide"
              style={{ fontSize: "clamp(10px, 8cqi, 18px)" }}
            >
              {name}
            </span>
          )}
          {position && (
            <span
              data-more
              className="text-xs font-semibold uppercase tracking-widest"
              style={{ color: accent }}
            >
              {position}
            </span>
          )}
          {socials.length > 0 && (
            <span data-more className="mt-1 flex flex-wrap items-center justify-center gap-1.5">
              {socials.map(({ key }) => {
                const Fallback = SOCIAL_FALLBACK[key];
                return (
                  <span
                    key={key}
                    aria-hidden
                    data-icon-inherit=""
                    className="inline-flex h-7 w-7 items-center justify-center rounded-[6px] bg-white/15 backdrop-blur-sm text-white"
                  >
                    <BrandIcon
                      name={key}
                      fallback={Fallback}
                      className="h-3.5 w-3.5"
                      alt={SOCIAL_LABEL[key]}
                    />
                  </span>
                );
              })}
            </span>
          )}
        </span>
      </button>

      {/* Escape i klik poza kartą zamyka sam Radix (`onOpenChange`). Własne
          `onPointerDownOutside`/`onInteractOutside` z `setOpen(false)` omijały
          jego decyzję - karta znikała np. przy prawym kliku na tle. */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          className="max-w-3xl gap-0 overflow-hidden p-0"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            triggerRef.current?.focus();
          }}
        >
          <DialogTitle className="sr-only">{cardName}</DialogTitle>
          <DialogDescription className="sr-only">
            {position || (lang === "pl" ? "Karta osoby" : "Team member card")}
          </DialogDescription>
          <div className="grid gap-0 md:grid-cols-[minmax(220px,300px)_1fr]">
            <div
              className="relative aspect-[3/4] w-full bg-[color:var(--surface-2,#0b1220)] text-white"
              style={cardStyle}
            >
              <span
                aria-hidden
                className="pointer-events-none absolute inset-0"
                style={{
                  background: `linear-gradient(180deg, rgba(0,0,0,0.25) 0%, rgba(0,0,0,0) 40%, rgba(0,0,0,${overlayAlpha}) 100%)`,
                }}
              />
              {programLabel && (
                <span className="absolute inset-x-0 top-4 text-center text-[10px] font-semibold uppercase tracking-[0.18em] text-white/85">
                  {programLabel}
                </span>
              )}
              <span className="absolute inset-x-0 bottom-0 p-4 text-center">
                {name && (
                  <span className="block font-display text-lg font-bold uppercase leading-tight tracking-wide">
                    {name}
                  </span>
                )}
                {position && (
                  <span
                    className="mt-1 block text-xs font-semibold uppercase tracking-widest"
                    style={{ color: accent }}
                  >
                    {position}
                  </span>
                )}
              </span>
            </div>
            <div className="flex flex-col gap-4 p-6">
              <header>
                <h2 className="cms-block-heading text-foreground">{name}</h2>
                {position && <p className="cms-meta mt-1">{position}</p>}
              </header>

              {(phone || email) && (
                <dl className="grid gap-2 text-sm">
                  {phone && (
                    <div className="flex items-center gap-3">
                      <dt className="cms-meta w-16">{lang === "pl" ? "Telefon" : "Phone"}:</dt>
                      <dd>
                        <a href={`tel:${phone}`} className="hover:text-[color:var(--brand)]">
                          {phone}
                        </a>
                      </dd>
                    </div>
                  )}
                  {email && (
                    <div className="flex items-center gap-3">
                      <dt className="cms-meta w-16">Email:</dt>
                      <dd>
                        <a href={`mailto:${email}`} className="hover:text-[color:var(--brand)]">
                          {email}
                        </a>
                      </dd>
                    </div>
                  )}
                </dl>
              )}

              {socials.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  {socials.map(({ key, url }) => {
                    const Fallback = SOCIAL_FALLBACK[key];
                    return (
                      <a
                        key={key}
                        href={url}
                        target="_blank"
                        rel="noreferrer noopener"
                        aria-label={SOCIAL_LABEL[key]}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-[6px] border border-border bg-muted/60 text-foreground/80 transition-colors hover:border-[color:var(--brand)]/50 hover:text-[color:var(--brand)]"
                      >
                        <BrandIcon
                          name={key}
                          fallback={Fallback}
                          className="h-4 w-4"
                          alt={SOCIAL_LABEL[key]}
                        />
                      </a>
                    );
                  })}
                </div>
              )}

              {bio && (
                <RichText
                  html={bio}
                  className="cms-post-content prose prose-sm max-w-none text-foreground/90"
                />
              )}

              {authorSlug && (
                // Ścieżka z tych samych pomocników co reszta aplikacji: zakodowany
                // slug i prefiks języka; AppLink trzyma nawigację w routerze.
                <AppLink
                  href={localizedPath(profileHref({ slug: authorSlug, isAuthor: true }), lang)}
                  className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-[color:var(--brand)] hover:underline"
                >
                  {lang === "pl" ? "Zobacz pełny profil eksperta →" : "View full expert profile →"}
                </AppLink>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
