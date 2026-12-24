// Inwariant CI: FUNKCJA SERWEROWA PANELU SPRAWDZA DRUGI SKŁADNIK.
//
// ── PRZYCZYNA ŹRÓDŁOWA ──────────────────────────────────────────────────────
// Kontrola `aal2` mieszka w `roleMiddleware` (`require-staff.ts`). Funkcja,
// która staje na samym `requireSupabaseAuth` i sprawdza rolę ręcznie, wygląda
// przy przeglądzie na zabezpieczoną, a przepuszcza sesję `aal1` administratora
// z włączonym MFA - czyli kogoś, kto zna tylko hasło. Tak powstało konto
// administratora z hasłem tymczasowym oddanym do przeglądarki. Ani typy, ani
// lint, ani test handlera (harness nie uruchamia middleware) tego nie widzą.
//
// ── CO MIERZY ───────────────────────────────────────────────────────────────
// Każde `createServerFn` w `src/`: jego middleware oraz to, czy ciało nosi
// ŚLAD ADMINISTRACYJNY (ręczna kontrola roli, RPC `admin_*`, położenie w
// `src/lib/admin/`, import w ekranie panelu). Ślad bez kontroli drugiego
// składnika to naruszenie. Import liczy się, bo część funkcji oddaje decyzję
// o roli bazie (RLS, RPC) i w kodzie nie ma po niej śladu.
// Pomocnicy z tego samego pliku są rozwijani, bo rolę sprawdza zwykle lokalna
// `assertStaff(...)`, a nie sam handler.
//
// ── CZEGO NIE MIERZY ────────────────────────────────────────────────────────
// Funkcji bez śladu (konto członka, płatności, formularze publiczne) - tam
// drugi składnik nie jest wymagany. Analiza czyta tekst, nie typy: rola
// sprawdzana w INNYM module pod nazwą bez `assert/require...Admin|Staff|Editor`
// pozostanie niewidoczna. Moduł jest czysty; pliki czyta test-bramka.
import { maskComments } from "./i18nKeyUsage";

/** Jedno `createServerFn` z pliku źródłowego. */
export interface ServerFnDecl {
  readonly file: string;
  readonly name: string;
  readonly line: number;
  readonly middleware: readonly string[];
  /** Pierwszy ślad administracyjny albo `null`. */
  readonly adminSignal: string | null;
  /** Czym funkcja sprawdza drugi składnik albo `null`. */
  readonly mfaEvidence: string | null;
}

/** Bramki z `require-staff.ts`: wszystko z `roleMiddleware` i `stepUpMiddleware`. */
export function mfaMiddlewareNames(requireStaffSource: string): ReadonlySet<string> {
  const code = maskComments(requireStaffSource);
  return new Set(
    [...code.matchAll(/export const (\w+) = (?:role|stepUp)Middleware\(/g)].map(
      (match) => match[1],
    ),
  );
}

/** Bramki rozliczeń: rola ORAZ drugi składnik w jednym wywołaniu. */
const BILLING_GATE_MODULE = "@/lib/billing/diagnostics.server";
const BILLING_GATES = /\b(assertAdmin|assertAdminWithTenant|assertSuperAdmin)\s*\(/;
const STEP_UP_CALL = /\bassertMfaStepUp\s*\(/;

const ADMIN_SIGNALS: readonly RegExp[] = [
  /\b(?:has_role|is_super_admin|is_staff|is_admin)\b/,
  /\.rpc\(\s*["'`]admin_\w+/,
  /\.from\(\s*["'`]user_roles["'`]\s*\)/,
  /\b(?:assert|require|ensure)\w*(?:Admin|Staff|Editor)\w*\s*\(/,
];

interface TopLevelBlock {
  readonly name: string;
  readonly start: number;
  readonly end: number;
}

/** Deklaracje z kolumny zerowej; blok kończy się tam, gdzie zaczyna następna. */
function topLevelBlocks(code: string): TopLevelBlock[] {
  const starts = [
    ...code.matchAll(
      /^(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:const|let|function|class|interface|type|import)\b[^\S\n]*(\w*)/gm,
    ),
  ];
  return starts.map((match, index) => ({
    name: match[1] ?? "",
    start: match.index,
    end: starts[index + 1]?.index ?? code.length,
  }));
}

/** Ciało bloku razem z lokalnymi pomocnikami, których używa (przechodnio). */
function withLocalHelpers(code: string, blocks: readonly TopLevelBlock[], root: TopLevelBlock) {
  const byName = new Map(blocks.filter((block) => block.name).map((block) => [block.name, block]));
  const seen = new Set<string>([root.name]);
  const queue = [root];
  let text = "";
  for (let block = queue.shift(); block; block = queue.shift()) {
    const body = code.slice(block.start, block.end);
    text += `${body}\n`;
    for (const [identifier] of body.matchAll(/\b[A-Za-z_]\w*\b/g)) {
      const helper = byName.get(identifier);
      if (!helper || seen.has(identifier) || isServerFn(code, helper)) continue;
      seen.add(identifier);
      queue.push(helper);
    }
  }
  return text;
}

function isServerFn(code: string, block: TopLevelBlock): boolean {
  return /=\s*createServerFn\(/.test(code.slice(block.start, block.end));
}

/** Nazwy importowane przez plik (ekran panelu) - bez wzmianek w komentarzach. */
export function importedNames(source: string): string[] {
  return [...maskComments(source).matchAll(/\bimport\s*\{([^}]*)\}\s*from\b/g)].flatMap((match) =>
    match[1]
      .split(",")
      .map((name) => name.trim().split(/\s+as\s+/)[0])
      .filter((name) => /^\w+$/.test(name)),
  );
}

export interface ScanContext {
  /** Bramki sprawdzające `aal2` (`mfaMiddlewareNames`). */
  readonly mfaMiddleware: ReadonlySet<string>;
  /** Nazwy importowane w ekranach panelu (`importedNames`). */
  readonly panelImports: ReadonlySet<string>;
}

/** Wszystkie funkcje serwerowe pliku z werdyktem śladu i drugiego składnika. */
export function scanServerFns(
  file: string,
  source: string,
  { mfaMiddleware, panelImports }: ScanContext,
): ServerFnDecl[] {
  if (!source.includes("createServerFn(")) return [];
  const code = maskComments(source);
  const blocks = topLevelBlocks(code);
  const usesBillingGate = code.includes(BILLING_GATE_MODULE);

  return blocks
    .filter((block) => isServerFn(code, block))
    .map((block) => {
      const own = code.slice(block.start, block.end);
      const middleware = (/\.middleware\(\s*\[([^\]]*)\]/.exec(own)?.[1] ?? "")
        .split(",")
        .map((name) => name.trim())
        .filter(Boolean);
      const text = withLocalHelpers(code, blocks, block);
      const signal =
        ADMIN_SIGNALS.map((pattern) => pattern.exec(text)?.[0]).find(Boolean) ??
        (/^src\/lib\/admin\//.test(file) ? "src/lib/admin/" : null) ??
        (panelImports.has(block.name) ? "import w ekranie panelu" : null);
      const evidence =
        middleware.find((name) => mfaMiddleware.has(name)) ??
        STEP_UP_CALL.exec(text)?.[0] ??
        (usesBillingGate ? BILLING_GATES.exec(text)?.[0] : undefined) ??
        null;
      return {
        file,
        name: block.name,
        line: code.slice(0, block.start).split("\n").length,
        middleware,
        adminSignal: signal?.replace(/\s+/g, " ").replace(/\s*\($/, "") ?? null,
        mfaEvidence: evidence?.replace(/\s*\($/, "") ?? null,
      };
    });
}

/** Klucz listy długu: para plik + nazwa, bo zgoda dotyczy jednej funkcji. */
export function serverFnKey(decl: Pick<ServerFnDecl, "file" | "name">): string {
  return `${decl.file}#${decl.name}`;
}
