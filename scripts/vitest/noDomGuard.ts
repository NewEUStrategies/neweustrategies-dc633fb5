// Plik z `noDomTests.json`, który zaczął zaglądać do okna, ma paść z instrukcją,
// a nie po cichu sprawdzać inną gałąź kodu (`typeof window` też tu wchodzi).
const NAMES = ["window", "document", "navigator", "location", "localStorage", "sessionStorage"];

for (const name of NAMES) {
  Object.defineProperty(globalThis, name, {
    configurable: true,
    get(): never {
      throw new Error(
        `Test z listy bez DOM czyta \`${name}\`. Usuń jego wpis ze scripts/vitest/noDomTests.json - wtedy pojedzie w happy-dom.`,
      );
    },
    set(value: unknown) {
      Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
    },
  });
}
