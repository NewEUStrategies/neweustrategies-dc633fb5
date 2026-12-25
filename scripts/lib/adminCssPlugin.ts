import { Scanner } from "@tailwindcss/oxide";
import { resolve } from "node:path";
import type { Plugin } from "vite";

/** Pliki panelu. Te same wzorce wyklucza ze skanu publicznego `src/styles.css`. */
export const ADMIN_SOURCES = [
  "components/admin/**",
  "routes/admin*",
  "lib/admin/**",
  "components/clubs/organisms/{ClubElementsGallery,ClubThreadList}.tsx",
  "components/mobile/bottomBar/{BottomBarTab,MobileBottomBarView}.tsx",
  "components/molecules/{BulkActionBar,LinkedItemsCard,PresenceIndicator,ReputationMeter}.tsx",
  "components/patterns/PatternPicker.tsx",
  "components/ui/{alert,breadcrumb,datetime-picker,sheet}.tsx",
  "lib/careers/recruitmentLayer.ts",
];
const TEST_SOURCES = ["**/__tests__/**", "**/*.{test,spec}.{ts,tsx}", "test/**"];

/** Emit only utilities absent from the shared stylesheet. Both surfaces use
 * Tailwind's own scanner, so adding an admin class needs no generated allowlist.
 */
export function adminCssPlugin(): Plugin {
  let root = "";
  return {
    name: "nes:admin-css",
    enforce: "pre",
    configResolved(config) {
      root = config.root;
    },
    transform: {
      order: "pre",
      handler(source, id) {
        if (id.split("?")[0] !== resolve(root, "src/admin-styles.css")) return null;
        const base = resolve(root, "src");
        const scan = (patterns: string[], excluded: string[]) =>
          new Scanner({
            sources: [
              ...patterns.map((pattern) => ({ base, pattern, negated: false })),
              ...excluded.map((pattern) => ({ base, pattern, negated: true })),
            ],
          }).scan();
        const shared = new Set(scan(["**/*"], [...ADMIN_SOURCES, ...TEST_SOURCES]));
        const admin = scan(ADMIN_SOURCES, TEST_SOURCES).filter(
          (candidate) => !shared.has(candidate),
        );
        return source.replace('"__NES_ADMIN_UTILITIES__"', JSON.stringify(admin.join(" ")));
      },
    },
    handleHotUpdate(context) {
      const css = context.server.moduleGraph.getModuleById(resolve(root, "src/admin-styles.css"));
      if (!css || !context.file.startsWith(resolve(root, "src"))) return;
      context.server.moduleGraph.invalidateModule(css);
      return [...context.modules, css];
    },
  };
}

/** Zmienne `--tw-*`, które arkusz rejestruje przez `@property`. */
const registrations = (css: string) =>
  new Set(Array.from(css.matchAll(/@property\s+(--tw-[\w-]+)/g), (match) => match[1]));

/** Arkusz panelu bez rejestracji (i ich zapasu dla starszych przeglądarek), które niesie arkusz wspólny. */
export function dropSharedRegistrations(css: string, shared: ReadonlySet<string>): string {
  return css
    .replace(/@property\s+(--tw-[\w-]+)\s*\{[^}]*\}\s*/g, (rule, name: string) =>
      shared.has(name) ? "" : rule,
    )
    .replace(
      /(@layer properties\s*\{\s*@supports[^{]*\{[^{}]*\{)([^}]*)\}/,
      (_, head: string, body) => {
        const own = String(body)
          .split(";")
          .filter((line) => line.trim() && !shared.has(line.split(":")[0].trim()));
        return `${head}${own.join(";")}}`;
      },
    );
}

/** Panel ładuje się zawsze razem z arkuszem wspólnym, a Tailwind dokłada do KAŻDEGO arkusza
 * komplet rejestracji zmiennych użytych w jego klasach. Hook stoi między Tailwindem
 * a nadaniem nazwy pliku, więc skrót w nazwie idzie za treścią po odchudzeniu.
 */
export function adminCssRegistrationsPlugin(): Plugin {
  let root = "";
  const shared = new Map<string, Set<string>>();
  return {
    name: "nes:admin-css-registrations",
    apply: "build",
    configResolved(config) {
      root = config.root;
    },
    transform: {
      filter: { id: /[\\/]src[\\/](?:admin-)?styles\.css(?:\?|$)/ },
      async handler(css, id) {
        const [file, query] = id.split("?");
        const sharedFile = resolve(root, "src/styles.css");
        const sharedId = query ? `${sharedFile}?${query}` : sharedFile;
        const key = `${this.environment.name}:${sharedId}`;
        if (file === sharedFile) {
          shared.set(key, registrations(css));
          return null;
        }
        if (file !== resolve(root, "src/admin-styles.css")) return null;
        // Czeka, aż arkusz wspólny przejdzie przez ten sam hook.
        await this.load({ id: sharedId });
        const names = shared.get(key);
        return names ? { code: dropSharedRegistrations(css, names), map: null } : null;
      },
    },
  };
}
