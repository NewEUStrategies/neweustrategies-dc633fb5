// Środowisko testów BEZ DOM: czysty Node, bez kosztu tworzenia happy-dom na plik.
//
// `viteEnvironment: "client"` jak w happy-dom, a nie wbudowane `node`: tamto
// przełącza `import.meta.env.SSR` i warunki eksportów pakietów, czyli testowałoby
// inną gałąź kodu niż dotąd. Tu różnicą są WYŁĄCZNIE globalne obiekty DOM, a listę
// plików, które ich nie dotykają, daje pomiar (scripts/vitest/domProbe.ts).
import type { Environment } from "vitest/runtime";

export default {
  name: "no-dom",
  viteEnvironment: "client",
  setup: () => ({ teardown: () => undefined }),
} satisfies Environment;
