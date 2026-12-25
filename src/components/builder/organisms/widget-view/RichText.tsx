// Krótki tekst z edytora formatowania: odpowiedź akordeonu, treść zakładki, opis
// w kole, biogram. Listy, cytaty, linki i odstępy akapitów wyglądają na stronie
// tak, jak w panelu - sam `prose` ich nie daje, bo serwis nie ma wtyczki
// typografii, a preflight Tailwinda zdejmuje znaczniki list i podkreślenia.
import type { HTMLAttributes } from "react";
import { richTextHtml } from "@/lib/content-model/richTextHtml";
import { sanitizeHtml } from "@/lib/sanitize";
import { cn } from "@/lib/utils";

interface Props extends HTMLAttributes<HTMLDivElement> {
  /** Treść pola prosto z zapisu; odkażamy ją tutaj, przy samym wstawieniu. */
  html: string;
}

export function RichText({ html, className, ...rest }: Props) {
  return (
    <div
      {...rest}
      className={cn("cms-rich-content cms-widget-richtext", className)}
      dangerouslySetInnerHTML={{ __html: sanitizeHtml(richTextHtml(html)) }}
    />
  );
}
