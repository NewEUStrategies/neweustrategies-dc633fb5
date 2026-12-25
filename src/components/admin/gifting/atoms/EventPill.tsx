// Atom: pigulka typu zdarzenia w audycie.
import { EVENT_PILL_CLS, isKnownEventType } from "../model";

/** Nieznane typy zdarzen dostaja neutralna tonacje zamiast wysypywac render. */
export function EventPill({ type, label }: { type: string; label: string }) {
  const cls = isKnownEventType(type) ? EVENT_PILL_CLS[type] : EVENT_PILL_CLS.expired;
  return (
    <span
      className={`inline-flex h-6 items-center justify-center whitespace-nowrap rounded-[6px] border px-2 text-[11px] font-semibold leading-none ${cls}`}
    >
      {label}
    </span>
  );
}
