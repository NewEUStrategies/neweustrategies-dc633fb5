import { useEffect, useState } from "react";

/**
 * `true` klatkę po zamontowaniu - paski i pierścień rosną od zera do wartości.
 * Ruch niosą klasy `motion-safe:transition-*`, więc przy ograniczonym ruchu
 * wartość pojawia się od razu.
 */
export function useEntered(): boolean {
  const [entered, setEntered] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setEntered(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  return entered;
}
