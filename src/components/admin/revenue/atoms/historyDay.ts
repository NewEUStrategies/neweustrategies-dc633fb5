// Początek historii księgi (`data_since`) jako LOKALNY dzień `YYYY-MM-DD`.
//
// RPC huba oddają `timestamptz` („2026-08-15T10:00:00+00:00"), a ekrany liczą
// i piszą DNIEM. Pełny znacznik rozbity po myślnikach dawał `NaN` i wywracał
// zakładkę „Wskaźniki" (`RangeError: Invalid time value`), a notka
// `ProvenanceNote` milczała. Jedno sprowadzenie dla wszystkich odbiorców.
import { isLocalIsoDay } from "@/lib/revenue/search";

/** Dzień albo chwila ISO → lokalny dzień; napis spoza kalendarza → `null`. */
export function historyDayOf(value: string | null | undefined): string | null {
  if (!value) return null;
  // Jawne `boolean`: strażnik typu zawężałby resztę funkcji do `never`.
  const isDay: boolean = isLocalIsoDay(value);
  if (isDay) return value;
  // Sam dzień spoza kalendarza („2026-02-30") nie jest chwilą - bez tego
  // `new Date` przeniósłby go po cichu na 2 marca.
  if (!value.includes("T")) return null;
  const at = new Date(value);
  if (!Number.isFinite(at.getTime())) return null;
  const month = String(at.getMonth() + 1).padStart(2, "0");
  const day = String(at.getDate()).padStart(2, "0");
  return `${at.getFullYear()}-${month}-${day}`;
}
