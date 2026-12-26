// SONDA: czy plik testowy w ogóle dotyka DOM. Zwykłe happy-dom, w którym każdy
// globalny obiekt okna zapisuje, że ktoś go odczytał (`typeof window` też).
// Wynik na plik idzie do NES_DOM_PROBE_DIR; zbiera go scripts/vitest/no-dom-tests.ts.
import { appendFileSync } from "node:fs";
import { join } from "node:path";
import { builtinEnvironments, type Environment } from "vitest/runtime";

const directory = process.env.NES_DOM_PROBE_DIR ?? "";

/** Standard sieciowy, który Node ma natywnie - odczyt nie oznacza potrzeby DOM. */
const NATIVE = new Set([
  "URL",
  "URLSearchParams",
  "AbortController",
  "AbortSignal",
  "Headers",
  "Request",
  "Response",
  "FormData",
  "fetch",
]);

/** `expect` sam pyta o te dwie klasy, żeby ładnie wypisać węzeł DOM. */
function readByMatcher(key: string): boolean {
  if (key !== "Node" && key !== "DOMTokenList") return false;
  // [0] nagłówek, [1] ta funkcja, [2] getter, [3] miejsce odczytu.
  return /node_modules\/(@vitest|vitest|chai)\//.test(new Error().stack?.split("\n")[3] ?? "");
}

export default {
  name: "dom-probe",
  viteEnvironment: "client",
  async setup(global, options) {
    const before = new Map(
      Reflect.ownKeys(global).map((key) => [key, Object.getOwnPropertyDescriptor(global, key)]),
    );
    const environment = await builtinEnvironments["happy-dom"].setup(global, options);
    const touched = new Set<string>();
    // Do uzbrojenia (po vitest.setup.ts) odczyty się nie liczą, a `document` jest
    // schowany: setup idzie wtedy gałęzią bez DOM, więc moduły Testing Library
    // i Reacta wczytuje dopiero sam test - i ich odczyty też widać.
    let probedFile: string | null = null;
    for (const key of Reflect.ownKeys(global)) {
      if (typeof key !== "string" || NATIVE.has(key)) continue;
      const now = Object.getOwnPropertyDescriptor(global, key);
      const old = before.get(key);
      // Tego klucza happy-dom nie zmienił.
      if (!now?.configurable || (old && old.get === now.get && old.value === now.value)) continue;
      if (old && "value" in old && now.get && old.value === now.get.call(global)) continue;
      let value: unknown = now.value;
      Object.defineProperty(global, key, {
        configurable: true,
        enumerable: now.enumerable ?? false,
        get() {
          if (probedFile === null) {
            if (key === "document") return undefined;
          } else if (!readByMatcher(key)) touched.add(key);
          return now.get ? now.get.call(global) : value;
        },
        set(next: unknown) {
          if (probedFile !== null) touched.add(key);
          if (now.set) now.set.call(global, next);
          else value = next;
        },
      });
    }
    // Woła scripts/vitest/domProbeSetup.ts, już po vitest.setup.ts.
    Reflect.set(global, "__nesArmDomProbe", (file: string) => {
      probedFile = file;
    });
    return {
      async teardown(teardownGlobal) {
        const seen = [...touched].join(" ");
        await environment.teardown(teardownGlobal);
        appendFileSync(join(directory, `${process.pid}.txt`), `${probedFile}\t${seen}\n`);
      },
    };
  },
} satisfies Environment;
