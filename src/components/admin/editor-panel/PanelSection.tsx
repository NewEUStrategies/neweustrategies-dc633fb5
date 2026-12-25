// Zwijana grupa opcji. Jedna budowa dla całego panelu zamiast ramek w ramkach:
// przy 320 px szerokości każda ramka zabierała polom po kilkanaście pikseli.
//
// Grupy rzadziej używane są domyślnie zwinięte (`defaultOpen={false}`), a kropka
// przy tytule mówi, że w środku jest ustawienie inne niż domyślne - zwinięcie
// nie może ukryć przyczyny tego, jak element wygląda.
import { useId, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-editor-panel";
import { ChevronDown, ChevronRight } from "lucide-react";
import { setPanelSectionOpen, usePanelSectionOpen } from "./panelSections";

interface Props {
  /** Stały klucz grupy - po nim panel pamięta, czy jest rozwinięta. */
  id: string;
  title: ReactNode;
  /** Krótkie wyjaśnienie pod tytułem. */
  hint?: ReactNode;
  /** Kontrolka w wierszu tytułu (np. przełącznik trybu). */
  aside?: ReactNode;
  defaultOpen?: boolean;
  /** W grupie jest wartość inna niż domyślna. */
  modified?: boolean;
  children: ReactNode;
}

export function PanelSection({
  id,
  title,
  hint,
  aside,
  defaultOpen = true,
  modified = false,
  children,
}: Props) {
  const { t } = useTranslation();
  const open = usePanelSectionOpen(id, defaultOpen);
  const bodyId = useId();
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <section data-panel-section={id} className="border-b border-border last:border-b-0">
      <div className="flex min-h-9 items-center gap-2 pr-3">
        <h3 className="min-w-0 flex-1 !text-[12px] !leading-tight">
          <button
            type="button"
            aria-expanded={open}
            aria-controls={open ? bodyId : undefined}
            onClick={() => setPanelSectionOpen(id, !open)}
            className="flex min-h-9 w-full items-center gap-1.5 pl-3 text-left font-semibold hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          >
            <Chevron aria-hidden className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            <span className="min-w-0 text-[12px]">{title}</span>
            {modified ? (
              <span
                role="img"
                aria-label={t("editorPanel.options.modified")}
                title={t("editorPanel.options.modified")}
                className="h-1.5 w-1.5 shrink-0 rounded-full bg-brand"
              />
            ) : null}
          </button>
        </h3>
        {aside}
      </div>
      {open ? (
        <div id={bodyId} className="space-y-3 px-3 pb-3.5">
          {hint ? <p className="!text-[11px] text-muted-foreground">{hint}</p> : null}
          {children}
        </div>
      ) : null}
    </section>
  );
}
