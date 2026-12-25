// Link, gdy jest dokąd prowadzić; w przeciwnym razie ten sam wygląd bez linku.
//
// `<a href="#">` skacze na górę strony, a czytnik ekranu ogłasza link donikąd.
import type { AnchorHTMLAttributes } from "react";
import { AppLink } from "@/components/atoms/AppLink";

type Props = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
  /** Wynik `realHref` - pusty oznacza brak adresu. */
  href: string;
  /** Znacznik zastępczy; `div`, gdy w środku stoją elementy blokowe. */
  as?: "span" | "div";
};

export function LinkOrText({ href, as: Tag = "span", target, rel, ...props }: Props) {
  if (!href)
    return <Tag className={props.className} style={props.style} children={props.children} />;
  // Bez nowej karty nie dokładamy `noreferrer`: partner, do którego prowadzi
  // link, ma widzieć w statystykach, że ruch przyszedł z tego serwisu.
  return (
    <AppLink
      {...props}
      href={href}
      target={target}
      rel={rel ?? (target === "_blank" ? "noopener noreferrer" : undefined)}
    />
  );
}
