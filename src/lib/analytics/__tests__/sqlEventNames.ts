// Lustro nazw zdarzeń: funkcje agregujące mają listę `event_name IN (...)` na
// stałe w ciele, a kod ma własną stałą. Test czyta listę z NAJNOWSZEJ migracji
// definiującej funkcję, więc dopisanie zdarzenia po jednej stronie jest czerwone.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const MIGRATIONS = join(process.cwd(), "supabase/migrations");

export function sqlEventNames(fn: string): string[] {
  const definition = readdirSync(MIGRATIONS)
    .filter((name) => name.endsWith(".sql"))
    .sort()
    .map((name) => readFileSync(join(MIGRATIONS, name), "utf8"))
    .filter((sql) => sql.includes(`CREATE OR REPLACE FUNCTION public.${fn}(`))
    .at(-1);
  const list = definition
    ?.slice(definition.indexOf(`CREATE OR REPLACE FUNCTION public.${fn}(`))
    .match(/event_name IN \(([^)]*)\)/)?.[1];
  if (!list) throw new Error(`test: brak listy zdarzeń w definicji ${fn}`);
  return [...list.matchAll(/'([^']+)'/g)].map((m) => m[1]);
}
