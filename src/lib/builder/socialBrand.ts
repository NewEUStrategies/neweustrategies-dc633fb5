// Jedno źródło prawdy dla kolorystyki widgetu „Ikony social".
//
// Czyta je renderer - ten sam komponent w edytorze i na stronie publicznej.
//
// To są kolory MAREK ZEWNĘTRZNYCH - świadomie nie są tokenami naszego motywu.

export type SocialPlatformKey =
  "facebook" | "x" | "youtube" | "instagram" | "linkedin" | "spotify" | "newsletter";

/** Oficjalne kolory marek (bazowe, „surowe"). */
export const SOCIAL_OFFICIAL_COLOR: Record<string, string> = {
  facebook: "#1877F2",
  x: "#000000",
  youtube: "#FF0000",
  instagram: "#E4405F",
  linkedin: "#0A66C2",
  spotify: "#1DB954",
};

/** Stopnie gradientu hoveru per platforma (od / do). */
export const SOCIAL_HOVER_GRADIENT: Record<string, { from: string; to: string }> = {
  facebook: { from: "#1877F2", to: "#0C5FD1" },
  x: { from: "#1A1A1A", to: "#000000" },
  youtube: { from: "#FF3B30", to: "#CC0000" },
  instagram: { from: "#F58529", to: "#8134AF" },
  linkedin: { from: "#0A66C2", to: "#004182" },
  spotify: { from: "#1ED760", to: "#14833B" },
  newsletter: {
    from: "color-mix(in oklab, var(--brand) 64%, #17110C)",
    to: "color-mix(in oklab, var(--brand) 16%, #0B0B10)",
  },
};

/** Ikona i tekst na hover: biel w OBU trybach - tak samo w builderze i public. */
export const SOCIAL_HOVER_ICON_COLOR = "#FFFFFF";
export const SOCIAL_HOVER_TEXT_COLOR = "#FFFFFF";

/**
 * Klucz platformy pochodzi z `content` widgetu (import, migracja, ręczny JSON),
 * więc katalogi czytamy WYŁĄCZNIE po kluczach własnych: „constructor" czy
 * „toString" z prototypu `Object` nie mogą udawać platformy.
 */
const ownEntry = <T>(catalog: Record<string, T>, key: string): T | undefined =>
  Object.hasOwn(catalog, key) ? catalog[key] : undefined;

/** Gotowy CSS gradientu marki dla danej platformy. */
export function socialBrandGradient(key: string): string | undefined {
  const stops = ownEntry(SOCIAL_HOVER_GRADIENT, key);
  if (!stops) return undefined;
  if (key === "instagram") {
    return "linear-gradient(135deg, #F58529 0%, #DD2A7B 55%, #8134AF 100%)";
  }
  if (key === "newsletter") {
    return `linear-gradient(135deg, ${stops.from} 0%, color-mix(in oklab, var(--brand) 40%, #0F0C0A) 52%, ${stops.to} 100%)`;
  }
  return `linear-gradient(135deg, ${stops.from} 0%, ${stops.to} 100%)`;
}
