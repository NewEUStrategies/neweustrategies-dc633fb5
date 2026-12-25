import { supabase } from "@/integrations/supabase/client";
import { STORED_SESSION_KEY_RE } from "@/integrations/supabase/sessionHint";

/** Najdłużej tyle wylogowanie czeka na każdy krok, który wymaga sieci. */
export const SIGN_OUT_STEP_LIMIT_MS = 2_000;

/**
 * Sieć, która nie odpowiada, nie może zatrzymać wylogowania na wspólnym komputerze.
 * `undefined`: krok nie zdążył albo się nie udał.
 */
export async function withinSignOutLimit<T>(step: Promise<T>): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => resolve(undefined), SIGN_OUT_STEP_LIMIT_MS);
  });
  const done = step.catch((error: unknown) => {
    console.warn("[auth] wylogowanie", error);
    return undefined;
  });
  const result = await Promise.race([done, limit]);
  clearTimeout(timer);
  return result;
}

/**
 * Zamyka sesję na serwerze, a gdy ten nie potwierdzi - przynajmniej w tej
 * przeglądarce. Samo `signOut()` zostawia wtedy sesję w magazynie i konto wraca
 * przy następnym wejściu.
 */
export async function endSession(): Promise<void> {
  const answer = await withinSignOutLimit(supabase.auth.signOut());
  if (answer && !answer.error) return;
  await withinSignOutLimit(supabase.auth.signOut({ scope: "local" }));
  // Z przeterminowanym tokenem także ten krok czeka na sieć, więc sesję usuwamy sami.
  try {
    for (const key of Object.keys(localStorage)) {
      if (STORED_SESSION_KEY_RE.test(key)) localStorage.removeItem(key);
    }
  } catch (error) {
    console.warn("[auth] magazyn sesji niedostępny", error);
  }
}
