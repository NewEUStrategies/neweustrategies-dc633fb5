// Global coordinator for marketing overlays (newsletter popup, builder
// popups, footer slide-up). Previously each overlay system triggered
// independently, so a first visit could stack the consent banner + newsletter
// popup + a builder popup at once. Rules enforced here:
//
//   1. While the consent banner is deciding (visible), NO overlay may open -
//      consent always goes first (hard gate on the whole queue).
//   2. Only ONE overlay may be open at a time (single owner).
//   3. After an overlay is granted, subsequent grants wait out a short in-memory
//      cooldown, so overlays never chain back-to-back on the same page view.
//   4. Among waiting requests the highest `priority` wins (FIFO within a
//      priority), so e.g. a targeted builder popup can outrank the generic
//      newsletter popup instead of relying on arrival order.
//   5. Marketing overlays (`marketing: true`) are additionally:
//        - SUPPRESSED entirely when the visitor has explicitly rejected
//          marketing consent (not merely reordered - see setMarketingConsent),
//        - counted against a PERSISTED, cross-session interruption budget
//          (max N per calendar day, min gap between two overlays) so a reload
//          or a new tab can't immediately re-show an overlay,
//        - WSTRZYMANE do czasu, aż baner zgód w ogóle ZGŁOSI swój stan
//          (patrz `consentReported`) - inaczej nakładka wchodziła przed
//          pierwszym kontaktem odwiedzającego z banerem.
//
// Non-marketing dialogs (login popup - user-initiated, app dialogs) do not
// participate: they respond to explicit user action. Non-marketing coordinated
// entries (used by tests) skip consent-suppression and the persisted budget.
//
// BUDŻET A ZGODA (decyzja właściciela 2026-11-24). Budżet przerw zapisuje się
// SAM przy przydziale nakładki, bez działania odwiedzającego, i służy
// nakładkom marketingowym - zapis na urządzeniu (`overlay:budget:v1`) wymaga
// więc zgody marketingowej (art. 399 ust. 1 Prawa komunikacji
// elektronicznej). Bez niej budżet działa WYŁĄCZNIE w pamięci karty, z tymi
// samymi progami (3 dziennie, 20 min odstępu). Wariant „bez zgody żadnych
// nakładek" odrzucony: nakładki marketingowe poza zaproszeniem do konta i tak
// są wygaszane odmową (reguła 5), a zaproszenie do konta z decyzji P17 nie
// zależy od zgody na marketing cookies - wyłączenie go razem z budżetem
// cofałoby tamtą decyzję. Cena wariantu: bez zgody limit nie przeżywa
// przeładowania ani nowej karty; zamknięcie popupu rejestracji pamięta osobno
// jego własny limit (`nl_popup_last`). Wycofanie zgody kasuje klucz także na
// stronach bez koordynatora (`pruneConsentScopedStorage` w `consent.ts`).

import { OVERLAY_BUDGET_STORAGE_KEY } from "@/lib/consent/consentScopedStorage";

type Entry = {
  id: string;
  priority: number;
  marketing: boolean;
  invite: boolean;
  resolve: (release: () => void) => void;
};

const COOLDOWN_MS = 30_000;

// Persisted, cross-session interruption budget for marketing overlays - on the
// device ONLY with marketing consent, otherwise in tab memory (see header).
const BUDGET_KEY = OVERLAY_BUDGET_STORAGE_KEY;
const MAX_MARKETING_PER_DAY = 3;
const MIN_MARKETING_GAP_MS = 20 * 60_000; // 20 minutes between marketing overlays

type Budget = { day: string; count: number; lastTs: number };

let consentVisible = false;
// null = brak decyzji albo brak wiedzy; true = zgoda; false = wyraźna odmowa
// -> nakładki marketingowe są wygaszone. UWAGA: samo `null` NIE jest bezpieczne
// - przed pierwszym zgłoszeniem baneru znaczy „jeszcze nie zapytaliśmy", a nie
// „odwiedzający nie zdecydował". Bramę trzyma dlatego osobna flaga niżej.
let marketingConsent: boolean | null = null;
// Czy baner zgód ZGŁOSIŁ JUŻ swój stan (przez `setConsentOverlayVisible(true)`
// albo `setMarketingConsent`). Stan początkowy = niezgłoszony, bo tak wygląda
// moduł tuż po załadowaniu strony: baner jest leniwym chunkiem montowanym
// z opóźnieniem (`__root`: rAF + bezczynność), a nakładki marketingowe planują
// się niezależnie od niego. W tym oknie `consentVisible === false` plus
// `marketingConsent === null` wyglądały jak „baner nie przeszkadza, decyzji
// brak" i popup buildera z wyzwalaczem „immediate" potrafił zająć slot, zanim
// odwiedzający pierwszy raz zobaczył baner - tym łatwiej, im wolniej schodził
// większy chunk zgód (recenzja Codex, PR #382).
//
// ZAKRES: brama obejmuje WYŁĄCZNIE wpisy `marketing: true`, nie całą kolejkę.
// Reguła 1 z nagłówka mówi o banerze WIDOCZNYM (kolizja na ekranie plus
// pierwszeństwo zgody), a „jeszcze nie zgłosił" to stan niewiedzy, nie
// widoczności. Wpisy niemarketingowe z definicji nie zależą od zgody (patrz
// `pickIndex`), więc ich wstrzymanie niczego by nie chroniło, a zamieniałoby
// brak baneru w trwałe zakleszczenie obietnicy, której nikt nie rozwiąże.
//
// FAIL-CLOSED, ŚWIADOMIE: gdyby baner NIGDY nie zgłosił stanu (nie wczyta się
// jego chunk, wyjątek w komponencie, drzewo bez baneru), żadna nakładka
// marketingowa nie otworzy się do końca życia strony. Kierunek awarii jest
// właściwy - ceną jest utracona przerwa reklamowa, a nie pokazanie jej bez
// zapytania o zgodę. W przeglądarce ścieżka zgłoszenia jest bezwarunkowa:
// efekt w `ConsentBanner` stoi wprawdzie za `if (!mounted) return`, ale
// `mounted` przestawia się w `useEffect` przy KAŻDYM montażu, niezależnie od
// tego, czy baner cokolwiek rysuje (wyłączony w ustawieniach, strona admina,
// iframe podglądu) - efekt zgłaszający poprzedza wszystkie wczesne `return`
// renderu.
let consentReported = false;
let owner: string | null = null;
let cooldownUntil = 0;
let cooldownTimer: ReturnType<typeof setTimeout> | null = null;
const queue: Entry[] = [];

function dayKey(ts: number): string {
  return new Date(ts).toISOString().slice(0, 10);
}

const EMPTY_BUDGET: Budget = { day: "", count: 0, lastTs: 0 };

// Budżet tej karty - jedyny nośnik bez zgody marketingowej, a przy zgodzie
// kopia zapisu (przydział sprzed zgody nie przepada, gdy zgoda przyjdzie).
let memoryBudget: Budget = EMPTY_BUDGET;

/** Czy budżet wolno trzymać na urządzeniu - wyłącznie przy zgodzie marketingowej. */
function budgetPersisted(): boolean {
  return marketingConsent === true;
}

function readStoredBudget(): Budget {
  if (typeof window === "undefined") return EMPTY_BUDGET;
  try {
    const raw = window.localStorage.getItem(BUDGET_KEY);
    if (!raw) return EMPTY_BUDGET;
    const v = JSON.parse(raw) as Partial<Budget>;
    return {
      day: typeof v.day === "string" ? v.day : "",
      count: typeof v.count === "number" ? v.count : 0,
      lastTs: typeof v.lastTs === "number" ? v.lastTs : 0,
    };
  } catch {
    return EMPTY_BUDGET;
  }
}

/** Surowszy z dwóch budżetów: późniejszy dzień, a w tym samym dniu - więcej przerw. */
function stricter(a: Budget, b: Budget): Budget {
  if (a.day !== b.day) return a.day > b.day ? a : b;
  return { day: a.day, count: Math.max(a.count, b.count), lastTs: Math.max(a.lastTs, b.lastTs) };
}

function readBudget(): Budget {
  return budgetPersisted() ? stricter(readStoredBudget(), memoryBudget) : memoryBudget;
}

function writeBudget(b: Budget): void {
  memoryBudget = b;
  if (typeof window === "undefined" || !budgetPersisted()) return;
  try {
    window.localStorage.setItem(BUDGET_KEY, JSON.stringify(b));
  } catch {
    /* storage unavailable - budget degrades to in-memory only */
  }
}

/**
 * Zgoda marketingowa przestała obowiązywać: zapis znika z urządzenia, a jego
 * stan przechodzi do pamięci karty, żeby limit nie wyzerował się w połowie wizyty.
 */
function dropStoredBudget(): void {
  if (typeof window === "undefined") return;
  memoryBudget = stricter(readStoredBudget(), memoryBudget);
  try {
    window.localStorage.removeItem(BUDGET_KEY);
  } catch {
    /* ignore */
  }
}

/** Whether a marketing overlay may be granted now under the persisted budget. */
function marketingBudgetAllows(now: number): boolean {
  const b = readBudget();
  const today = dayKey(now);
  const countToday = b.day === today ? b.count : 0;
  if (countToday >= MAX_MARKETING_PER_DAY) return false;
  if (b.lastTs > 0 && now - b.lastTs < MIN_MARKETING_GAP_MS) return false;
  return true;
}

function recordMarketingGrant(now: number): void {
  const b = readBudget();
  const today = dayKey(now);
  const countToday = b.day === today ? b.count : 0;
  writeBudget({ day: today, count: countToday + 1, lastTs: now });
}

/**
 * True if a marketing entry is currently blocked (consent denied or budget).
 *
 * ZAPROSZENIE DO KONTA (`invite`, P17) to nie marketing cookies: odmowa zgody
 * marketingowej na banerze dotyczy śledzenia i reklam, a nie propozycji
 * założenia konta na tej stronie. Dotąd ta sama odmowa wygaszała popup
 * rejestracji na zawsze, więc czytelnik, który kliknął „odrzuć" w cookies,
 * nie dostawał już zaproszenia do konta. Zaproszenie nadal czeka, aż baner
 * zgłosi stan, i nadal liczy się do budżetu przerw.
 */
function marketingBlocked(entry: Entry, now: number): boolean {
  // Dopóki baner nie zgłosił stanu, o zgodzie nie wiemy NIC - patrz `consentReported`.
  if (!consentReported) return true;
  return (marketingConsent === false && !entry.invite) || !marketingBudgetAllows(now);
}

/** Index of the highest-priority grantable waiter (FIFO within a priority). */
function pickIndex(now: number): number {
  let best = -1;
  let bestPriority = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < queue.length; i++) {
    const e = queue[i];
    if (e.marketing && marketingBlocked(e, now)) continue;
    if (e.priority > bestPriority) {
      best = i;
      bestPriority = e.priority;
    }
  }
  return best;
}

function pump(): void {
  if (owner || consentVisible || queue.length === 0) return;
  const now = Date.now();
  if (now < cooldownUntil) {
    // Re-pump when the cooldown lapses (timer deduped).
    if (!cooldownTimer) {
      cooldownTimer = setTimeout(
        () => {
          cooldownTimer = null;
          pump();
        },
        Math.max(50, cooldownUntil - now),
      );
    }
    return;
  }
  const idx = pickIndex(now);
  if (idx < 0) return;
  const [next] = queue.splice(idx, 1);
  owner = next.id;
  cooldownUntil = Date.now() + COOLDOWN_MS;
  if (next.marketing) recordMarketingGrant(now);
  next.resolve(() => {
    if (owner === next.id) {
      owner = null;
      cooldownUntil = Date.now() + COOLDOWN_MS;
      pump();
    }
  });
}

/** ConsentBanner reports its initial-banner visibility here. */
export function setConsentOverlayVisible(visible: boolean): void {
  // Zgłoszeniem stanu jest tylko `true`: z `false` woła także sprzątanie przy
  // ODMONTOWANIU baneru (również to z podwójnego montażu w StrictMode), a
  // odmontowanie nie jest odpowiedzią na pytanie o zgodę - zdjęcie bramy
  // `consentReported` w tym miejscu otwierałoby ją w oknie, w którym baner
  // jeszcze niczego nie zdążył opublikować.
  if (visible) consentReported = true;
  consentVisible = visible;
  if (!visible) pump();
}

/**
 * ConsentBanner reports the resolved marketing-consent decision here.
 * `null` = undecided, `true` = granted, `false` = explicitly denied. When
 * denied, marketing overlays are suppressed outright (not just reordered).
 */
export function setMarketingConsent(value: boolean | null): void {
  // KAŻDE wywołanie - także z `null` - jest zgłoszeniem stanu: znaczy „baner
  // żyje i tyle wie o zgodzie". Dopiero ono zdejmuje bramę `consentReported`.
  consentReported = true;
  marketingConsent = value;
  if (value !== true) dropStoredBudget();
  // Także przy odmowie: zaproszenie do konta (`invite`, P17) nie zależy od
  // zgody marketingowej, a reszta marketingu i tak odpada w `pickIndex`.
  pump();
}

/**
 * Zgłoszenie stanu powierzchni zgód w JEDNEJ, bezpiecznej kolejności: przy
 * widocznej powierzchni brama zamyka się PRZED publikacją zgody, przy
 * niewidocznej zgoda jest publikowana PRZED otwarciem bramy - żadne `pump()`
 * nie przydzieli slotu na podstawie STAREJ zgody. Woła to interaktywny baner
 * (efekt po każdej zmianie) i - od hydratacji do montażu banera - korzeń
 * w imieniu powłoki SSR (P1.3, `__root.tsx`): powłoka jest widoczna od
 * pierwszego malowania, więc koordynator musi o niej wiedzieć od razu, a nie
 * dopiero po montażu banera po pierwszej interakcji. `visible` = brak decyzji
 * (ten sam warunek co `consentSurfaceVisible` banera przy montażu).
 */
export function reportConsentSurface(visible: boolean, marketing: boolean | null): void {
  if (visible) setConsentOverlayVisible(true);
  setMarketingConsent(marketing);
  if (!visible) setConsentOverlayVisible(false);
}

/**
 * Sloty, które są zaproszeniem do KONTA, a nie marketingiem cookies (P17).
 * `newsletter-popup` to historyczna nazwa popupu REJESTRACJI konta (newsletter
 * jest w nim tylko opcjonalnym polem) - patrz `NewsletterPopup.tsx`.
 */
const ACCOUNT_INVITE_SLOTS = new Set(["newsletter-popup"]);

export type OverlaySlotOptions = {
  /** Higher wins when several requests wait. Default 0. */
  priority?: number;
  /**
   * Marketing overlays are consent-suppressed and counted against the
   * persisted cross-session interruption budget. Default false.
   */
  marketing?: boolean;
  /**
   * Zaproszenie do konta (popup rejestracji): nakładka marketingowa w sensie
   * budżetu przerw, ale NIE wygaszana odmową zgody marketingowej (P17).
   */
  invite?: boolean;
};

/**
 * Request permission to open an overlay. Resolves with a `release` function
 * once the slot is granted (may be deferred behind the consent banner /
 * another overlay / the cooldown / the marketing budget). Call `release()`
 * when the overlay closes. Cancel a still-pending request with
 * `cancelOverlayRequest(id)`.
 */
export function requestOverlaySlot(id: string, opts: OverlaySlotOptions = {}): Promise<() => void> {
  return new Promise((resolve) => {
    queue.push({
      id,
      priority: opts.priority ?? 0,
      marketing: opts.marketing ?? false,
      invite: opts.invite ?? ACCOUNT_INVITE_SLOTS.has(id),
      resolve,
    });
    pump();
  });
}

/** Remove a not-yet-granted request (e.g. the requesting component unmounted). */
export function cancelOverlayRequest(id: string): void {
  const idx = queue.findIndex((e) => e.id === id);
  if (idx >= 0) queue.splice(idx, 1);
}

/** True while a coordinated overlay currently holds the single slot. */
export function isOverlayActive(): boolean {
  return owner !== null;
}

/** Test-only: reset module state between test cases. */
export function __resetOverlayCoordinator(): void {
  consentVisible = false;
  marketingConsent = null;
  // Prawdziwy stan początkowy to „baner jeszcze nie zgłosił stanu" - test,
  // który resetuje koordynator, musi startować z zamkniętą bramą.
  consentReported = false;
  owner = null;
  cooldownUntil = 0;
  memoryBudget = EMPTY_BUDGET;
  queue.length = 0;
  if (cooldownTimer) {
    clearTimeout(cooldownTimer);
    cooldownTimer = null;
  }
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(BUDGET_KEY);
    } catch {
      /* ignore */
    }
  }
}
