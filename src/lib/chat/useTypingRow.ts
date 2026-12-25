// Kiedy pokazywać wiersz „pisze...". Nadawca gasi wskaźnik tuż przed wysłaniem,
// więc bez zwłoki wątek zwijałby się i zaraz rozwijał na przyjętą wiadomość.
import { useEffect, useRef, useState } from "react";

const LINGER_MS = 700;

export interface TypingPeople {
  names: readonly string[];
  avatarUrl: string | null;
}

/** Osoby do pokazania; `null`, gdy wiersza nie ma. */
export function useTypingRow(
  typing: boolean,
  people: TypingPeople,
  /** Ostatnia cudza wiadomość: jej dojście zastępuje wskaźnik w tej samej klatce. */
  lastInboundId: string | undefined,
): TypingPeople | null {
  const [seen, setSeen] = useState({ typing, lastInboundId });
  const [lingerAfter, setLingerAfter] = useState<{ id: string | undefined } | null>(null);
  const shownRef = useRef(people);

  if (seen.typing !== typing || seen.lastInboundId !== lastInboundId) {
    setSeen({ typing, lastInboundId });
    if (seen.typing !== typing) setLingerAfter(typing ? null : { id: seen.lastInboundId });
  }
  useEffect(() => {
    if (typing) shownRef.current = people;
  }, [typing, people]);
  useEffect(() => {
    if (!lingerAfter) return;
    const timer = setTimeout(() => setLingerAfter(null), LINGER_MS);
    return () => clearTimeout(timer);
  }, [lingerAfter]);

  if (typing) return people;
  return lingerAfter && lingerAfter.id === lastInboundId ? shownRef.current : null;
}
