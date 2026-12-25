// Przycisk otwierający okienko z formularzem newslettera. Wcześniej był to
// odnośnik do `#newsletter`, a takiego miejsca nie ma na żadnej zwykłej stronie.
import { useState, type CSSProperties, type ReactNode } from "react";
import { NewsletterDialog } from "./lazyWidgets";
import type { NewsletterDialogProps } from "./NewsletterDialog";

export function NewsletterTrigger({
  className,
  style,
  iconOnly = false,
  children,
  ...dialog
}: Omit<NewsletterDialogProps, "open" | "onOpenChange"> & {
  className: string;
  style?: CSSProperties;
  /** Sama ikona: nazwę przycisku niesie `aria-label`. */
  iconOnly?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  // Okienko montuje się przy pierwszym otwarciu i zostaje: zamknięcie ma
  // animację i oddaje fokus przyciskowi.
  const [mounted, setMounted] = useState(false);
  return (
    <>
      <button
        type="button"
        className={`${className} cursor-pointer`}
        style={style}
        title={dialog.title}
        aria-label={iconOnly ? dialog.title : undefined}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          setMounted(true);
          setOpen(true);
        }}
      >
        {children}
      </button>
      {mounted ? <NewsletterDialog {...dialog} open={open} onOpenChange={setOpen} /> : null}
    </>
  );
}
