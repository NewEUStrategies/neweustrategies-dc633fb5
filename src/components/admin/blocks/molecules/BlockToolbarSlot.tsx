// Miejsce na przyciski edytora tekstu w JEDYNYM pasku bloku. Edytor tekstu
// leży w treści bloku, a pasek nad nią, stąd portal. Dotąd akapit i nagłówek
// miały po dwa paski, które w węższej kanwie zachodziły na siebie.
import { createContext, useContext, type ReactNode } from "react";
import { createPortal } from "react-dom";

const SlotContext = createContext<HTMLElement | null>(null);

export const BlockToolbarSlotProvider = SlotContext.Provider;

export function BlockToolbarControls({ children }: { children: ReactNode }) {
  const slot = useContext(SlotContext);
  if (!slot) return null;
  return createPortal(
    // Zdarzenia Reacta idą przez portal do wiersza bloku - klik w przycisk nie
    // może go zaznaczać (z Shift: rozszerzać zaznaczenia).
    <div className="contents" onClick={(e) => e.stopPropagation()}>
      {children}
    </div>,
    slot,
  );
}
