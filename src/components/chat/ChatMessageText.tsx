// Atom: treść wiadomości z klikalnymi adresami.
//
// JEDYNE miejsce, w którym tekst wiadomości staje się węzłami - kolejne
// rodzaje segmentów (np. wzmianki) dochodzą w `splitMessageLinks` i tutaj.
// Zwraca fragment, więc akapit i jego styl należą do wywołującego. Zero
// `dangerouslySetInnerHTML`. Bez podglądów kart: wysyłałyby adresy z prywatnej
// rozmowy do usługi pobierającej strony.
import { Fragment, useMemo, type CSSProperties, type SyntheticEvent } from "react";
import { useTranslation } from "react-i18next";
import { AppLink, toClientHref } from "@/components/atoms/AppLink";
import { splitMessageLinks } from "@/lib/chat/messageLinks";

// Kolor dymka + zawsze widoczne podkreślenie: kontrast linku jest wtedy równy
// kontrastowi treści na obu dymkach i w obu motywach.
const LINK_CLASS =
  "underline underline-offset-2 [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-current";

/** Trasa tej witryny do otwarcia w tej samej karcie; `/api/` i pliki nią nie są. */
function appRoute(href: string): string | null {
  const path = toClientHref(href);
  if (!path || path.startsWith("/api/")) return null;
  return /\.[a-z0-9]+$/i.test(path.replace(/[?#].*$/, "")) ? null : path;
}

// Na linku ma działać menu przeglądarki (kopiuj, otwórz), nie menu wiadomości.
// Radix otwiera swoje także z `pointerdown` (przytrzymanie palca) i wyłącza na
// dymku systemowe menu iOS, a to ustawienie się dziedziczy.
const keepLinkMenu = (event: SyntheticEvent) => event.stopPropagation();
const LINK_PROPS = {
  className: LINK_CLASS,
  style: { WebkitTouchCallout: "default" } satisfies CSSProperties,
  onContextMenu: keepLinkMenu,
  onPointerDown: keepLinkMenu,
};

function MessageLink({ href, raw }: { href: string; raw: string }) {
  const { t } = useTranslation();
  if (appRoute(href)) {
    return (
      <AppLink href={href} preload="none" {...LINK_PROPS}>
        {raw}
      </AppLink>
    );
  }
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer nofollow ugc"
      aria-label={`${raw} (${t("chat.linkNewTab")})`}
      {...LINK_PROPS}
    >
      {raw}
    </a>
  );
}

export function ChatMessageText({ text }: { text: string }) {
  const segments = useMemo(() => splitMessageLinks(text), [text]);
  return segments.map((segment, index) =>
    segment.kind === "text" ? (
      <Fragment key={index}>{segment.text}</Fragment>
    ) : (
      <MessageLink key={index} href={segment.href} raw={segment.raw} />
    ),
  );
}
