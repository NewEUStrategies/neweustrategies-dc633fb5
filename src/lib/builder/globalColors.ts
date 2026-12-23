// Global Colors - strukturyzowana paleta odwzorowująca sekcje z motywu Foxiz.
// Każdy slot ma wartość dla trybu jasnego (`light`) i ciemnego (`dark`).
// Jest renderowana do CSS jako zmienne `--gc-<slug>` na :root oraz .dark,
// a wybrane sloty nadpisują semantyczne tokeny shadcn (`--primary`, `--background`,
// `--ring`, `--card`, itd.) - dzięki temu kolor zmieniony w admin panelu
// natychmiast wpływa na wygląd całej strony produkcyjnej (przyciski, linki,
// tło, ramki, itd.).
import { readableForeground } from "../a11y/contrast";
import { safeWidgetColor } from "./cssColor";
import { EMPTY_GLOBAL_COLORS, type GlobalColorsValue } from "./globalColorsValue";

export interface GlobalColorSlot {
  /** Stabilny identyfikator. */
  key: string;
  label: string;
  description: string;
  hasDark?: boolean;
  hoverable?: boolean;
  /** Czy slot reprezentuje element tekstowy z edytowalnym fontem i rozmiarem. */
  typography?: boolean;
  defaultFontFamily?: string;
  defaultFontSize?: string;
  defaultLight?: string;
  defaultDark?: string;
  defaultHoverLight?: string;
  defaultHoverDark?: string;
  overrides?: string[];
}

export interface GlobalColorGroup {
  id: string;
  label: string;
  /** Kategoria nadrzędna grupująca powiązane sekcje w panelu. */
  category?: string;
  slots: GlobalColorSlot[];
}

/** Kolejność kategorii w panelu Global Colors. */
export const GLOBAL_COLOR_CATEGORIES: { id: string; label: string }[] = [
  { id: "globals", label: "Globalne" },
  { id: "typography", label: "Typografia" },
  { id: "header-nav", label: "Nagłówek i nawigacja" },
  { id: "forms", label: "Formularze i przyciski" },
  { id: "widgets", label: "Widgety treści" },
];

/** Pełna definicja paneli - odpowiada zakładce "Global Colors" w Foxiz. */
export const GLOBAL_COLOR_GROUPS: GlobalColorGroup[] = [
  {
    id: "header",
    category: "header-nav",
    label: "Header - Icons & Menu",
    slots: [
      {
        key: "header-icon",
        label: "Header Icons & Menu Color",
        description: "Kolor ikon (search, theme, social, account) oraz linków menu w nagłówku.",
        hasDark: true,
        defaultLight: "#374151",
        defaultDark: "#e5e7eb",
        typography: true,
        defaultFontFamily: '"Red Hat Display", "Red Hat Display Fallback", system-ui, sans-serif',
        defaultFontSize: "14px",
      },
      {
        key: "header-icon-hover",
        label: "Header Icons & Menu - Hover",
        description: "Kolor ikon i linków menu po najechaniu.",
        hasDark: true,
        defaultLight: "#141414",
        defaultDark: "#ffffff",
      },
    ],
  },
  {
    id: "highlight",
    category: "globals",
    label: "Highlight Elements",
    slots: [
      {
        key: "highlight",
        label: "Global Highlight Color",
        description: "Linki, menu, akcenty kategorii, główne elementy interaktywne.",
        hasDark: true,
        defaultLight: "#FA9346",
        defaultDark: "#FA9346",
        overrides: ["--ring", "--brand"],
      },
      {
        key: "highlight-hover",
        label: "Highlight - Hover",
        description: "Kolor highlight po najechaniu kursorem.",
        hasDark: true,
        defaultLight: "#FA9346",
        defaultDark: "#FA9346",
      },
    ],
  },
  {
    id: "icons",
    category: "globals",
    label: "Icons (SVG)",
    slots: [
      {
        key: "icon",
        label: "Global Icon - Inactive",
        description: "Domyślny kolor ikon SVG (stan nieaktywny). Stosowany w treści strony.",
        hasDark: true,
        defaultLight: "#6b7280",
        defaultDark: "#9ca3af",
      },
      {
        key: "icon-hover",
        label: "Global Icon - Hover",
        description: "Kolor ikon SVG po najechaniu kursorem (bez kliknięcia).",
        hasDark: true,
        defaultLight: "#FA9346",
        defaultDark: "#FA9346",
      },
      {
        key: "icon-active",
        label: "Global Icon - Active",
        description:
          "Kolor wybranej ikony - po najechaniu i kliknięciu (zaznaczona/aktywna pozycja, np. bieżąca zakładka, włączony toggle).",
        hasDark: true,
        defaultLight: "#FA9346",
        defaultDark: "#FA9346",
      },
    ],
  },

  {
    id: "dark-accent",
    category: "globals",
    label: "Dark Accent",
    slots: [
      {
        key: "dark-accent",
        label: "Dark Accent Color",
        description:
          "Wiodący ciemny kolor - tła sekcji nagłówkowych, gradienty, ORAZ kolor tekstu (nagłówki, akapity, tytuły kart) w trybie jasnym.",
        hasDark: true,
        defaultLight: "#141414",
        defaultDark: "#141414",
        overrides: ["--accent"],
      },
    ],
  },
  {
    id: "body",
    category: "globals",
    label: "Tła motywu",
    slots: [
      {
        key: "body-bg",
        label: "Body Background",
        description: "Główne tło strony (light / dark).",
        hasDark: true,
        defaultLight: "#F8F7F3",
        defaultDark: "#141414",
        overrides: ["--background"],
      },
      {
        key: "body-bg-single",
        label: "Body Background (Single Post)",
        description: "Tło dla pojedynczych wpisów. Pusto = używa Body Background.",
        hasDark: true,
        defaultLight: "#ffffff",
        defaultDark: "#141414",
      },
      {
        key: "surface-bg",
        label: "Surface / Card Background",
        description: "Tło kart, popoverów, sidebarów - delikatnie ciemniejszy odcień tła.",
        hasDark: true,
        defaultLight: "#ffffff",
        defaultDark: "#0f0f0f",
        overrides: ["--card", "--popover", "--muted", "--sidebar"],
      },
      {
        key: "surface-secondary-bg",
        label: "Secondary Surface",
        description: "Tło drugorzędnych powierzchni (pola, hover stany).",
        hasDark: true,
        defaultLight: "#f4f4ef",
        defaultDark: "#1f1f1f",
        overrides: ["--secondary"],
      },
    ],
  },

  {
    id: "button",
    category: "forms",
    label: "Button",
    slots: [
      {
        key: "btn-bg",
        label: "Primary Color (Background)",
        description: "Tło przycisków.",
        defaultLight: "#FA9346",
        defaultDark: "#FA9346",
        overrides: ["--primary"],
      },
      {
        key: "btn-text",
        label: "Accent Color (Text)",
        description: "Kolor tekstu przycisków.",
        defaultLight: "#141414",
        defaultDark: "#141414",
        overrides: ["--primary-foreground"],
        typography: true,
        defaultFontFamily: '"Red Hat Display", "Red Hat Display Fallback", system-ui, sans-serif',
        defaultFontSize: "14px",
      },
      {
        key: "btn-hover-bg",
        label: "Hover - Primary Color",
        description: "Tło przycisków po najechaniu.",
        defaultLight: "#FA9346",
        defaultDark: "#FA9346",
      },
      {
        key: "btn-hover-text",
        label: "Hover - Accent Color",
        description: "Tekst przycisków po najechaniu.",
      },
    ],
  },
  {
    id: "switcher",
    category: "header-nav",
    label: "Mode Switcher",
    slots: [
      {
        key: "switcher-light-icon",
        label: "Light Switcher - Icon",
        description: "Kolor ikony słońca.",
      },
      {
        key: "switcher-light-bg",
        label: "Light Switcher - Icon BG",
        description: "Tło ikony słońca.",
      },
      {
        key: "switcher-dark-icon",
        label: "Dark Switcher - Icon",
        description: "Kolor ikony księżyca.",
      },
      {
        key: "switcher-dark-bg",
        label: "Dark Switcher - Icon BG",
        description: "Tło ikony księżyca.",
      },
    ],
  },
  {
    id: "bookmark",
    category: "widgets",
    label: "Bookmark Hovering",
    slots: [
      {
        key: "bookmark-hover",
        label: "Bookmark Hover Color",
        description: "Kolor zakładki po najechaniu.",
        hasDark: true,
      },
    ],
  },
  {
    id: "review",
    category: "widgets",
    label: "Review Stars",
    slots: [
      {
        key: "review-bg",
        label: "Background Color",
        description: "Tło dla gwiazdek recenzji.",
        hasDark: true,
        defaultLight: "#ffc300",
      },
      {
        key: "review-icon",
        label: "Icon Color",
        description: "Kolor ikony gwiazdki.",
        hasDark: true,
        defaultLight: "#ffffff",
      },
    ],
  },
  {
    id: "sponsor",
    category: "widgets",
    label: "Sponsor Label",
    slots: [
      {
        key: "sponsor-label",
        label: "Sponsor Label Color",
        description: "Kolor etykiety „sponsored”.",
        hasDark: true,
        typography: true,
        defaultFontFamily: '"Red Hat Display", "Red Hat Display Fallback", system-ui, sans-serif',
        defaultFontSize: "12px",
      },
    ],
  },
  {
    id: "popular",
    category: "widgets",
    label: "Popular Counter",
    slots: [
      {
        key: "popular-counter",
        label: "Popular Counter Color",
        description: "Kolor licznika popularnych wpisów.",
        hasDark: true,
        typography: true,
        defaultFontFamily: '"Red Hat Display", "Red Hat Display Fallback", system-ui, sans-serif',
        defaultFontSize: "14px",
      },
    ],
  },
  {
    id: "live",
    category: "widgets",
    label: "Live Blogging",
    slots: [
      { key: "live-blog", label: "Color", description: "Kolor ikon live-blogging.", hasDark: true },
    ],
  },
  {
    id: "toc",
    category: "widgets",
    label: "TOC, Left Shares & Inline Related",
    slots: [
      {
        key: "toc-bg",
        label: "Background",
        description: "Tło table-of-contents i share-bara.",
        hasDark: true,
        overrides: ["--muted"],
      },
    ],
  },
  {
    id: "verified",
    category: "widgets",
    label: "Verified Tick",
    slots: [
      {
        key: "verified-tick",
        label: "Color",
        description: "Kolor odznaki „zweryfikowany autor”.",
        hasDark: true,
        defaultLight: "#FA9346",
      },
    ],
  },
  {
    id: "sidebar",
    category: "header-nav",
    label: "Sidebar",
    slots: [
      {
        key: "sidebar-bg",
        label: "Sidebar Background",
        description: "Tło sidebaru (panel boczny).",
        hasDark: true,
        defaultLight: "#f8f6f4",
        defaultDark: "#141414",
        overrides: ["--sidebar-background", "--sidebar"],
      },
      {
        key: "sidebar-text",
        label: "Sidebar Text",
        description: "Kolor tekstu/linków w sidebarze.",
        hasDark: true,
        defaultLight: "#1f1f1f",
        defaultDark: "#e5e7eb",
        overrides: ["--sidebar-foreground"],
        typography: true,
        defaultFontFamily: '"Red Hat Display", "Red Hat Display Fallback", system-ui, sans-serif',
        defaultFontSize: "14px",
      },
      {
        key: "sidebar-btn-bg",
        label: "Sidebar Button - Background",
        description: "Tło przycisków / aktywnych elementów w sidebarze.",
        hasDark: true,
        defaultLight: "#FA9346",
        defaultDark: "#FA9346",
        overrides: ["--sidebar-primary", "--sidebar-accent"],
      },
      {
        key: "sidebar-btn-text",
        label: "Sidebar Button - Text",
        description: "Kolor tekstu przycisków / aktywnych elementów w sidebarze.",
        hasDark: true,
        defaultLight: "#ffffff",
        defaultDark: "#ffffff",
        overrides: ["--sidebar-primary-foreground", "--sidebar-accent-foreground"],
        typography: true,
        defaultFontFamily: '"Red Hat Display", "Red Hat Display Fallback", system-ui, sans-serif',
        defaultFontSize: "14px",
      },
      {
        key: "sidebar-btn-hover-bg",
        label: "Sidebar Button - Hover BG",
        description: "Tło przycisków sidebaru po najechaniu.",
        hasDark: true,
        defaultLight: "#FA9346",
        defaultDark: "#FA9346",
      },
      {
        key: "sidebar-btn-hover-text",
        label: "Sidebar Button - Hover Text",
        description: "Tekst przycisków sidebaru po najechaniu.",
        hasDark: true,
        defaultLight: "#ffffff",
        defaultDark: "#ffffff",
      },
      {
        key: "sidebar-border",
        label: "Sidebar Border",
        description: "Kolor obramowania sidebaru i separatorów.",
        hasDark: true,
        defaultLight: "#e5e7eb",
        defaultDark: "#1f1f1f",
        overrides: ["--sidebar-border"],
      },
      {
        key: "sidebar-title",
        label: "Sidebar Title (Menu / Section)",
        description:
          "Tytuł sekcji w sidebarze (np. Menu, Ustawienia) - z osobnym kolorem dla trybu jasnego i ciemnego.",
        hasDark: true,
        defaultLight: "#6b7280",
        defaultDark: "#9ca3af",
        typography: true,
        defaultFontFamily: '"Red Hat Display", "Red Hat Display Fallback", system-ui, sans-serif',
        defaultFontSize: "12px",
      },
      {
        key: "sidebar-subtitle",
        label: "Sidebar Subtitle (Nawigacja / Podsekcja)",
        description:
          "Podtytuł / nagłówek podsekcji w sidebarze (np. Nawigacja) - z osobnym kolorem dla trybu jasnego i ciemnego.",
        hasDark: true,
        defaultLight: "#374151",
        defaultDark: "#d1d5db",
        typography: true,
        defaultFontFamily: '"Red Hat Display", "Red Hat Display Fallback", system-ui, sans-serif',
        defaultFontSize: "13px",
      },
      {
        key: "sidebar-icon",
        label: "Sidebar Icon - Inactive",
        description: "Kolor ikon w sidebarze (stan nieaktywny / domyślny).",
        hasDark: true,
        defaultLight: "#6b7280",
        defaultDark: "#9ca3af",
        hoverable: false,
      },
      {
        key: "sidebar-icon-hover",
        label: "Sidebar Icon - Hover",
        description: "Kolor ikon po najechaniu (bez kliknięcia) na nieaktywny element.",
        hasDark: true,
        defaultLight: "#1f1f1f",
        defaultDark: "#ffffff",
        hoverable: false,
      },
      {
        key: "sidebar-icon-active",
        label: "Sidebar Icon - Active",
        description: "Kolor ikony aktualnie aktywnego elementu sidebaru.",
        hasDark: true,
        defaultLight: "#ffffff",
        defaultDark: "#ffffff",
        hoverable: false,
      },
    ],
  },
  {
    id: "input",
    category: "forms",
    label: "Inputs / Text Fields",
    slots: [
      {
        key: "input-bg",
        label: "Input Background",
        description: "Tło pól tekstowych.",
        hasDark: true,
        defaultLight: "#ffffff",
        defaultDark: "#141414",
        overrides: ["--input-background"],
      },
      {
        key: "input-text",
        label: "Input Text",
        description: "Kolor wpisywanego tekstu.",
        hasDark: true,
        defaultLight: "#141414",
        defaultDark: "#f1f5f9",
        typography: true,
        defaultFontFamily: '"Red Hat Display", "Red Hat Display Fallback", system-ui, sans-serif',
        defaultFontSize: "14px",
      },
      {
        key: "input-placeholder",
        label: "Placeholder Text",
        description: "Kolor placeholdera.",
        hasDark: true,
        defaultLight: "#94a3b8",
        defaultDark: "#64748b",
        typography: true,
        defaultFontFamily: '"Red Hat Display", "Red Hat Display Fallback", system-ui, sans-serif',
        defaultFontSize: "14px",
      },
      {
        key: "input-border",
        label: "Input Border",
        description: "Kolor obramowania.",
        hasDark: true,
        defaultLight: "#e2e8f0",
        defaultDark: "#1f1f1f",
        overrides: ["--input"],
      },
      {
        key: "input-hover-bg",
        label: "Hover - Background",
        description: "Tło pola po najechaniu.",
        hasDark: true,
        defaultLight: "#f8fafc",
        defaultDark: "#1f1f1f",
      },
      {
        key: "input-hover-border",
        label: "Hover - Border",
        description: "Obramowanie pola po najechaniu.",
        hasDark: true,
        defaultLight: "#cbd5e1",
        defaultDark: "#334155",
      },
      {
        key: "input-focus-border",
        label: "Focus - Border / Ring",
        description: "Obramowanie i ring po fokusie.",
        hasDark: true,
        defaultLight: "#FA9346",
        defaultDark: "#FA9346",
      },
    ],
  },
  {
    id: "headings",
    category: "typography",
    label: "Headings (H1–H6)",
    slots: [
      {
        key: "h1",
        label: "H1 Color",
        description: "Kolor nagłówków H1.",
        hasDark: true,
        defaultLight: "#141414",
        defaultDark: "#ffffff",
        typography: true,
        defaultFontFamily: '"Red Hat Display", "Red Hat Display Fallback", system-ui, sans-serif',
        defaultFontSize: "32px",
      },
      {
        key: "h2",
        label: "H2 Color",
        description: "Kolor nagłówków H2.",
        hasDark: true,
        defaultLight: "#141414",
        defaultDark: "#ffffff",
        typography: true,
        defaultFontFamily: '"Red Hat Display", "Red Hat Display Fallback", system-ui, sans-serif',
        defaultFontSize: "26px",
      },
      {
        key: "h3",
        label: "H3 Color",
        description: "Kolor nagłówków H3.",
        hasDark: true,
        defaultLight: "#141414",
        defaultDark: "#f3f4f6",
        typography: true,
        defaultFontFamily: '"Red Hat Display", "Red Hat Display Fallback", system-ui, sans-serif',
        defaultFontSize: "22px",
      },
      {
        key: "h4",
        label: "H4 Color",
        description: "Kolor nagłówków H4.",
        hasDark: true,
        defaultLight: "#141414",
        defaultDark: "#f3f4f6",
        typography: true,
        defaultFontFamily: '"Red Hat Display", "Red Hat Display Fallback", system-ui, sans-serif',
        defaultFontSize: "18px",
      },
      {
        key: "h5",
        label: "H5 Color",
        description: "Kolor nagłówków H5.",
        hasDark: true,
        defaultLight: "#141414",
        defaultDark: "#e5e7eb",
        typography: true,
        defaultFontFamily: '"Red Hat Display", "Red Hat Display Fallback", system-ui, sans-serif',
        defaultFontSize: "16px",
      },
      {
        key: "h6",
        label: "H6 Color",
        description: "Kolor nagłówków H6.",
        hasDark: true,
        defaultLight: "#141414",
        defaultDark: "#e5e7eb",
        typography: true,
        defaultFontFamily: '"Red Hat Display", "Red Hat Display Fallback", system-ui, sans-serif',
        defaultFontSize: "14px",
      },
    ],
  },
  {
    id: "body-text",
    category: "typography",
    label: "Body Text",
    slots: [
      {
        key: "body-text",
        label: "Body Text Color",
        description: "Kolor podstawowego tekstu (akapity, listy).",
        hasDark: true,
        defaultLight: "#374151",
        // WARTOŚĆ MUSI BYĆ TA SAMA, CO W ARKUSZU (blok `.dark`, `--foreground`).
        //
        // Ten slot nadpisuje `--foreground` BEZWARUNKOWO - `globalColorsToCss`
        // emituje `defaultDark` także wtedy, gdy tenant nigdy nic tu nie
        // ustawił - a reguła leci z `DesignTokensStyle` po arkuszu, w tej samej
        // specyficzności (`.dark`). Wartość z arkusza jest więc wyłącznie
        // fallbackiem PRZED hydracją, a to, co czytelnik widzi, pochodzi
        // z tego pola.
        //
        // Wcześniej było tu `#d1d5db`: chłodna szarość o 13,01:1 na płycie,
        // podczas gdy arkusz mówił `#f8f8f8` (18,05:1). Dwie różne wartości
        // jednego tokena, z których widoczna była ta gorzej udokumentowana -
        // i żadna bramka tego nie widziała, bo każda patrzyła na swoje źródło.
        // Teraz obie są `#ede9e7` (15,89:1), a bramka
        // `src/lib/__tests__/darkForeground.test.ts` porównuje je wprost.
        defaultDark: "#ede9e7",
        overrides: ["--foreground"],
        typography: true,
        defaultFontFamily: '"Red Hat Display", "Red Hat Display Fallback", system-ui, sans-serif',
        defaultFontSize: "14px",
      },
      {
        key: "body-text-muted",
        label: "Muted Text Color",
        description: "Kolor tekstu drugorzędnego (podpisy, meta).",
        hasDark: true,
        // Ten sam odcień co wcześniejsze `#6b7280`, o ton ciemniejszy: na szarym tle
        // etykiet, inicjałów i kalendarza tamten miał od 4,11:1 do 4,43:1.
        defaultLight: "#646b78",
        defaultDark: "#9ca3af",
        overrides: ["--muted-foreground"],
        typography: true,
        defaultFontFamily: '"Red Hat Display", "Red Hat Display Fallback", system-ui, sans-serif',
        defaultFontSize: "14px",
      },
    ],
  },
  {
    id: "links",
    category: "typography",
    label: "Links",
    slots: [
      {
        key: "link",
        label: "Link Color",
        description: "Kolor linków w treści.",
        hasDark: true,
        defaultLight: "#FA9346",
        defaultDark: "#FA9346",
        typography: true,
        defaultFontFamily: '"Red Hat Display", "Red Hat Display Fallback", system-ui, sans-serif',
        defaultFontSize: "14px",
      },
      {
        key: "link-hover",
        label: "Link Hover Color",
        description: "Kolor linków po najechaniu.",
        hasDark: true,
        defaultLight: "#141414",
        defaultDark: "#ffffff",
      },
      {
        key: "link-active",
        label: "Link Active Color",
        description: "Kolor aktywnych linków (np. zaznaczona pozycja menu, bieżąca strona).",
        hasDark: true,
        defaultLight: "#FA9346",
        defaultDark: "#FA9346",
      },
    ],
  },
  {
    id: "footnotes",
    category: "typography",
    label: "Footnotes (Przypisy [fn])",
    slots: [
      {
        key: "fn-ref",
        label: "Inline Marker [N]",
        description: "Kolor i typografia oznacznika przypisu w treści, np. [1].",
        hasDark: true,
        defaultLight: "#FA9346",
        defaultDark: "#FA9346",
        typography: true,
        defaultFontFamily: '"Red Hat Display", "Red Hat Display Fallback", system-ui, sans-serif',
        defaultFontSize: "12px",
      },
      {
        key: "fn-list-title",
        label: "List Title",
        description: 'Nagłówek listy „Przypisy źródłowe:".',
        hasDark: true,
        defaultLight: "#141414",
        defaultDark: "#ffffff",
        typography: true,
        defaultFontFamily: '"Red Hat Display", "Red Hat Display Fallback", system-ui, sans-serif',
        defaultFontSize: "20px",
      },
      {
        key: "fn-list-text",
        label: "List Item Text",
        description: "Kolor i typografia tekstu poszczególnych przypisów.",
        hasDark: true,
        defaultLight: "#374151",
        defaultDark: "#d1d5db",
        typography: true,
        defaultFontFamily: '"Red Hat Display", "Red Hat Display Fallback", system-ui, sans-serif',
        defaultFontSize: "14px",
      },
      {
        key: "fn-list-marker",
        label: "List Marker [N]",
        description: "Numerek [N] na początku każdego przypisu w liście.",
        hasDark: true,
        defaultLight: "#141414",
        defaultDark: "#f3f4f6",
        typography: true,
        defaultFontFamily: '"Red Hat Display", "Red Hat Display Fallback", system-ui, sans-serif',
        defaultFontSize: "14px",
      },
      {
        key: "fn-backlink",
        label: "Back Link (↩)",
        description: "Kolor strzałki powrotu do odsyłacza.",
        hasDark: true,
        defaultLight: "#FA9346",
        defaultDark: "#FA9346",
      },
      {
        key: "fn-tooltip-bg",
        label: "Tooltip Background",
        description: "Tło tooltipa pokazywanego po najechaniu na [N].",
        hasDark: true,
        defaultLight: "#ffffff",
        defaultDark: "#1f1f1f",
      },
      {
        key: "fn-tooltip-text",
        label: "Tooltip Text",
        description: "Kolor i typografia tekstu w tooltipie przypisu.",
        hasDark: true,
        defaultLight: "#141414",
        defaultDark: "#f1f5f9",
        typography: true,
        defaultFontFamily: '"Red Hat Display", "Red Hat Display Fallback", system-ui, sans-serif',
        defaultFontSize: "13px",
      },
    ],
  },
];

// Kształt wartości i pusty domyślny żyją w `globalColorsValue.ts` (lekki moduł
// dla hooka zapytania i loadera korzenia - uzasadnienie w jego nagłówku);
// re-eksport trzyma dotychczasowy kontrakt tego modułu i jedną tożsamość stałej.
export { EMPTY_GLOBAL_COLORS };
export type { GlobalColorsValue };

/**
 * Czy dany slot powinien mieć dodatkową parę pickerów Hover (light + dark).
 * Domyślnie TAK - pomijamy tylko sloty, które same są wariantem hover
 * (klucz kończy się na `-hover`) lub mają już siostrzany slot `<key>-hover`
 * w tej samej grupie, albo zostały jawnie wyłączone (`hoverable: false`).
 */
export function isSlotHoverable(slot: GlobalColorSlot, group: GlobalColorGroup): boolean {
  if (slot.hoverable === false) return false;
  if (slot.hoverable === true) return true;
  if (slot.key.endsWith("-hover")) return false;
  const keys = new Set(group.slots.map((s) => s.key));
  if (keys.has(`${slot.key}-hover`)) return false;
  // Sloty z dedykowanymi parami hover w obrębie grupy (button / input / sidebar btn).
  const exempt = new Set([
    "btn-bg",
    "btn-text",
    "input-bg",
    "input-text",
    "input-placeholder",
    "input-border",
    "sidebar-btn-bg",
    "sidebar-btn-text",
  ]);
  return !exempt.has(slot.key);
}

// WARTOŚCI TYPOGRAFII to nie kolory, więc whitelist kolorów ich nie obejmuje
// (rodzina fontów z cudzysłowami i przecinkami, `clamp(...)` w rozmiarze), ale
// stoją w tym samym bloku deklaracji. Przepuszczamy napis, w którym poza
// zamkniętymi cudzysłowami nie ma nic, co kończy deklarację lub regułę
// (`;`, `{`, `}`), otwiera znacznik albo ucieczkę (`<`, `>`, `\`). Cudzysłów
// MUSI się zamknąć: arkusz jest jednowierszowy, więc niezamknięty napis
// połykałby wszystkie kolejne zmienne.
const TYPOGRAPHY_VALUE_RE = /^(?:[^"'\\;{}<>\n\r]|"[^"\\;{}<>\n\r]*"|'[^'\\;{}<>\n\r]*')*$/;

const CLOSING_BRACKET: Readonly<Record<string, string>> = { "(": ")", "[": "]" };

/**
 * Czy `(` i `[` poza cudzysłowami domykają się we właściwej kolejności. Z tego
 * samego powodu co cudzysłów: niezamknięta funkcja (`clamp(1rem, 2vw`) albo
 * `[` połyka według CSS Syntax każdy kolejny `;` i `}` do końca arkusza.
 * Cudzysłowy są już domknięte (sprawdza je `TYPOGRAPHY_VALUE_RE`).
 */
function hasBalancedBrackets(value: string): boolean {
  const open: string[] = [];
  for (let i = 0; i < value.length; i += 1) {
    const ch = value[i]!;
    if (ch === '"' || ch === "'") {
      i = value.indexOf(ch, i + 1);
      // Bezpiecznik: `-1` zawróciłby pętlę na początek napisu.
      if (i < 0) return false;
    } else if (ch === "(" || ch === "[") {
      open.push(CLOSING_BRACKET[ch]!);
    } else if ((ch === ")" || ch === "]") && open.pop() !== ch) {
      return false;
    }
  }
  return open.length === 0;
}

/** Wartość typografii bezpieczna dla deklaracji albo `""` (= brak ustawienia). */
function safeTypographyValue(raw: unknown): string {
  // Liczba z JSON-a (np. `fontWeight: 700`) była dotąd emitowana wprost - zostaje.
  if (typeof raw === "number") return Number.isFinite(raw) ? String(raw) : "";
  if (typeof raw !== "string") return "";
  const value = raw.trim();
  if (!value || !TYPOGRAPHY_VALUE_RE.test(value) || !hasBalancedBrackets(value)) return "";
  // Komentarz otwarty w wartości zakomentowałby resztę bloku; `url(` nie ma
  // czego szukać w foncie ani w rozmiarze.
  if (value.includes("/*") || /url\s*\(/i.test(value)) return "";
  return value;
}

/**
 * Tekst na tle `--accent` (podświetlona pozycja listy i menu, najechany
 * przycisk). Slot „Dark Accent" podmienia samo tło, a kolor tekstu z arkusza
 * jest w jasnym motywie prawie czarny - domyślne #141414 dawało więc czarne
 * litery na czarnym tle. Wartości, której jasności nie umiemy policzyć
 * (np. `var(...)`), nie zgadujemy: zostaje kolor z arkusza.
 */
function accentInk(background: string): string {
  return readableForeground(background, "var(--accent-foreground)");
}

/**
 * Buduje CSS dla globalnych kolorów - emituje:
 *  1) `--gc-<key>` na :root (light) i .dark (dark),
 *  2) `--gc-<key>-hover` dla slotów hoverable,
 *  3) nadpisania semantycznych tokenów shadcn (np. --primary, --background).
 *
 * Wartości zapisane przez najemcę przechodzą przez wspólny whitelist kolorów
 * (`safeWidgetColor`, ten sam co w rendererach widgetów): `hardenStyleCss`
 * chroni tylko przed wyjściem z `<style>`, a `;` albo `}` w wartości rozcinał
 * deklarację i psuł kolejne zmienne całej strony. Odrzucona wartość znaczy to
 * samo, co jej brak - slot spada na wartość domyślną.
 */
export function globalColorsToCss(value: GlobalColorsValue): string {
  const rootLines: string[] = [];
  const darkLines: string[] = [];

  for (const group of GLOBAL_COLOR_GROUPS) {
    for (const slot of group.slots) {
      const v = value[slot.key];
      const light = safeWidgetColor(v?.light) || slot.defaultLight;
      const dark = (slot.hasDark ? safeWidgetColor(v?.dark) : "") || slot.defaultDark;
      if (light) {
        rootLines.push(`--gc-${slot.key}: ${light};`);
        for (const o of slot.overrides ?? []) rootLines.push(`${o}: ${light};`);
        if (slot.key === "dark-accent") rootLines.push(`--accent-ink: ${accentInk(light)};`);
      }
      if (dark) {
        darkLines.push(`--gc-${slot.key}: ${dark};`);
        for (const o of slot.overrides ?? []) darkLines.push(`${o}: ${dark};`);
        if (slot.key === "dark-accent") darkLines.push(`--accent-ink: ${accentInk(dark)};`);
      }
      if (isSlotHoverable(slot, group)) {
        const hLight = safeWidgetColor(v?.hoverLight) || slot.defaultHoverLight || light;
        const hDark = safeWidgetColor(v?.hoverDark) || slot.defaultHoverDark || dark || hLight;
        if (hLight) rootLines.push(`--gc-${slot.key}-hover: ${hLight};`);
        if (hDark) darkLines.push(`--gc-${slot.key}-hover: ${hDark};`);
      }
      if (slot.typography) {
        // Only emit typography vars when the user explicitly set them.
        // Falling back to slot defaults here would force-override Tailwind
        // utilities (e.g. text-base on a card h2) once the header loads.
        const ff = safeTypographyValue(v?.fontFamily);
        const fs = safeTypographyValue(v?.fontSize);
        const fw = safeTypographyValue(v?.fontWeight);
        const fst = safeTypographyValue(v?.fontStyle);
        const ftd = safeTypographyValue(v?.textDecoration);
        if (ff) rootLines.push(`--gc-${slot.key}-font: ${ff};`);
        if (fs) rootLines.push(`--gc-${slot.key}-size: ${fs};`);
        if (fw) rootLines.push(`--gc-${slot.key}-weight: ${fw};`);
        if (fst) rootLines.push(`--gc-${slot.key}-style: ${fst};`);
        if (ftd) rootLines.push(`--gc-${slot.key}-decoration: ${ftd};`);
      }
    }
  }

  const parts: string[] = [];
  if (rootLines.length) parts.push(`:root,.light{${rootLines.join("")}}`);
  if (darkLines.length) parts.push(`.dark{${darkLines.join("")}}`);

  // Widget bridge: map global colors to widget elements with specificity 0
  // (via :where()), so any explicit per-widget color always wins.
  parts.push(GLOBAL_COLORS_BRIDGE_CSS);

  return parts.join("");
}

// MOST WIDGETÓW dla `globalColorsToCss` (komentarz przy wywołaniu wyżej).
//
// STAŁA MODUŁU, NIE NAPIS SKŁADANY W FUNKCJI (P3.7a, fala 3). Literał jest
// statyczny - identyczny dla każdej strony i każdego najemcy - więc wyrażenie
// regularne na ~19 KB napisu biegnie raz przy ewaluacji modułu, a nie przy
// każdym wywołaniu `globalColorsToCss` (SSR na żądanie, podglądy edytora).
// Komentarz przed backtickiem to znacznik wtyczki builda
// `scripts/lib/staticCssPlugin.ts`: w buildzie literał przychodzi już bez
// komentarzy i wcięć (ten sam wynik w bundlu klienta i SSR), a w dev i testach
// zostaje źródłowy, więc wynik `replace/trim` jest tam taki jak przed P3.7a
// (bez reguł paska bocznego - akapit niżej).
//
// BEZ REGUŁ `[data-sidebar]` (P3.7a, S3). Pasek boczny renderują wyłącznie
// komponenty `src/components/admin/*` pod trasą `/admin`, która ładuje
// `src/admin-styles.css` - reguły stoją na końcu tego arkusza (te same
// selektory, deklaracje i kolejność), a strony publiczne nie niosą już ok.
// 3,6 KB martwego CSS-u w każdym dokumencie. Zmienne `--gc-sidebar-*` dalej
// emituje `globalColorsToCss` (`:root,.light` / `.dark`), więc kolory paska
// z panelu działają bez zmian.
const GLOBAL_COLORS_BRIDGE_CSS = /* @nes-static-css */ `
    :where(.rl-wrap .rl-num){color:var(--gc-highlight, currentColor);}
    :where(.rl-wrap .rl-cat){color:var(--gc-highlight, currentColor);}
    :where(.rl-wrap .rl-title:hover){color:var(--gc-highlight, currentColor);}
    :where(.rl-wrap .rl-format){color:var(--gc-highlight, currentColor);}
    :where(.rl-wrap .rl-bookmark){color:var(--gc-bookmark-hover, currentColor);}
    :where(.rl-wrap .rl-read-more){color:var(--gc-highlight, currentColor);}
    :where(.article-body a:not(.btn):not([class*="button"]):not([class*="bg-brand"]):not([class*="bg-gradient"]):not([data-slot="button"]), .prose a:not(.btn):not([class*="button"]):not([class*="bg-brand"]):not([class*="bg-gradient"]):not([data-slot="button"]), [data-cms-prose] a:not(.btn):not([class*="button"]):not([class*="bg-brand"]):not([class*="bg-gradient"]):not([data-slot="button"])){color:var(--gc-highlight, inherit);}
    :where(.review-star-bg){background:var(--gc-review-bg, transparent);}
    :where(.review-star-icon){color:var(--gc-review-icon, currentColor);}
    :where(.sponsor-label){color:var(--gc-sponsor-label, currentColor);font-family:var(--gc-sponsor-label-font, inherit);font-size:var(--gc-sponsor-label-size, inherit);font-weight:var(--gc-sponsor-label-weight, inherit);font-style:var(--gc-sponsor-label-style, inherit);text-decoration:var(--gc-sponsor-label-decoration, inherit);}
    :where(.popular-counter){color:var(--gc-popular-counter, currentColor);font-family:var(--gc-popular-counter-font, inherit);font-size:var(--gc-popular-counter-size, inherit);font-weight:var(--gc-popular-counter-weight, inherit);font-style:var(--gc-popular-counter-style, inherit);text-decoration:var(--gc-popular-counter-decoration, inherit);}
    :where(.live-blog-dot){color:var(--gc-live-blog, currentColor);background:var(--gc-live-blog, transparent);}
    :where(.toc-wrap, .share-bar){background:var(--gc-toc-bg, transparent);}
    :where(.verified-tick){color:var(--gc-verified-tick, currentColor);}
    :where(.mode-switcher-light){color:var(--gc-switcher-light-icon, currentColor);background:var(--gc-switcher-light-bg, transparent);}
    :where(.mode-switcher-dark){color:var(--gc-switcher-dark-icon, currentColor);background:var(--gc-switcher-dark-bg, transparent);}
    :where(button.btn-primary, .btn-primary, button.bg-primary, .bg-primary){background:var(--gc-btn-bg, var(--primary));color:var(--gc-btn-text, var(--primary-foreground));font-family:var(--gc-btn-text-font, inherit);font-size:var(--gc-btn-text-size, inherit);font-weight:var(--gc-btn-text-weight, inherit);font-style:var(--gc-btn-text-style, inherit);text-decoration:var(--gc-btn-text-decoration, inherit);}
    :where(button.btn-primary:hover, .btn-primary:hover, button.bg-primary:hover, .bg-primary:hover){background:var(--gc-btn-hover-bg, var(--gc-btn-bg, var(--primary)));color:var(--gc-btn-hover-text, var(--gc-btn-text, var(--primary-foreground)));}
    @layer utilities {
      :where(main svg, article svg, .content svg, .card svg, [class*="card"] svg, [data-card] svg){color:var(--own-color, var(--gc-icon, var(--gc-highlight, currentColor)));}
      :where(main a:hover svg, article a:hover svg, .content a:hover svg, main button:hover svg, article button:hover svg, .card a:hover svg, [class*="card"] a:hover svg){color:var(--own-color, var(--gc-icon-hover, var(--gc-icon, var(--gc-highlight, currentColor))));}
      :where([data-active="true"] svg, [aria-current="page"] svg, .active > svg, a.active svg, button.active svg, [data-state="active"] svg, [data-state="on"] svg){color:var(--gc-icon-active, var(--gc-icon-hover, var(--gc-icon, currentColor)));}
      /* Wypełnione przyciski (CTA): ikona ZAWSZE w kolorze tekstu - w spoczynku,
         po najechaniu i kliknięciu. Bez tego globalny kolor ikon hover (marka)
         zlewał ikonę z tłem przycisku w tym samym kolorze i ikona znikała. */
      :where(.btn-bubbly svg, .btn-primary svg, .bg-primary svg, [class*="bg-brand"] svg, [class*="bg-gradient"] svg, [data-icon-inherit] svg){color:inherit;}
    }
    /* Header link styling is wrapped in @layer utilities so Tailwind utility
       classes used inside widgets (text-xs, font-bold, tracking-wider, ...)
       still win on the public site. Without the layer wrapper these unlayered
       rules would trump every Tailwind class because unlayered CSS beats any
       cascade layer regardless of specificity - that was the root cause of
       the menu rendering with a different font/size on the public site than
       in the CMS canvas (which has no <header> wrapper, so the rule never
       applied there). */
    @layer utilities {
      :where(header svg){color:var(--gc-header-icon, currentColor);}
      :where(header a, header button){color:var(--gc-header-icon, inherit);font-family:var(--gc-header-icon-font, inherit);font-size:var(--gc-header-icon-size, inherit);font-weight:var(--gc-header-icon-weight, inherit);font-style:var(--gc-header-icon-style, inherit);text-decoration:var(--gc-header-icon-decoration, inherit);}
      :where(header a:hover, header button:hover, header a:hover svg, header button:hover svg){color:var(--gc-header-icon-hover, var(--gc-header-icon, inherit));}
      /* Przyciski z ciemnym tłem dopiero pod kursorem (ghost, outline): ta sama
         zasada co przy wypełnionych, inaczej ikona znika w czarnym kwadracie. */
      :where([class~="hover:bg-accent"]:hover svg){color:inherit;}
    }
    /* "Dark accent" intentionally NOT applied to article prose - titles,
       paragraphs and list items inside posts must keep the regular
       foreground color. Only true hyperlinks (<a href>) get the accent,
       handled by the link rules above. */

    /* Typography bridge - wrapped in @layer utilities so :where() (0,0,0)
       loses to Tailwind utilities like text-base / text-xl (0,1,0) that
       live in the same cascade layer. Without this layer, the inline
       <style> rules would sit outside any layer and win over utilities
       regardless of specificity, growing card titles to --gc-h2-size after
       the header finished hydrating. The section-label title (h2.cms-sl)
       keeps the look of its former span, so the H2 bridge (and its hover
       rule below) skips it. */
    @layer utilities {
      :where(main h1, article h1){color:var(--own-heading, var(--gc-h1, inherit));font-family:var(--gc-h1-font, inherit);font-size:var(--gc-h1-size, inherit);font-weight:var(--gc-h1-weight, inherit);font-style:var(--gc-h1-style, inherit);text-decoration:var(--gc-h1-decoration, inherit);}
      :where(main h2:not(.cms-sl), article h2:not(.cms-sl)){color:var(--own-heading, var(--gc-h2, inherit));font-family:var(--gc-h2-font, inherit);font-size:var(--gc-h2-size, inherit);font-weight:var(--gc-h2-weight, inherit);font-style:var(--gc-h2-style, inherit);text-decoration:var(--gc-h2-decoration, inherit);}
      :where(main h3, article h3){color:var(--own-heading, var(--gc-h3, inherit));font-family:var(--gc-h3-font, inherit);font-size:var(--gc-h3-size, inherit);font-weight:var(--gc-h3-weight, inherit);font-style:var(--gc-h3-style, inherit);text-decoration:var(--gc-h3-decoration, inherit);}
      :where(main h4, article h4){color:var(--own-heading, var(--gc-h4, inherit));font-family:var(--gc-h4-font, inherit);font-size:var(--gc-h4-size, inherit);font-weight:var(--gc-h4-weight, inherit);font-style:var(--gc-h4-style, inherit);text-decoration:var(--gc-h4-decoration, inherit);}
      :where(main h5, article h5){color:var(--own-heading, var(--gc-h5, inherit));font-family:var(--gc-h5-font, inherit);font-size:var(--gc-h5-size, inherit);font-weight:var(--gc-h5-weight, inherit);font-style:var(--gc-h5-style, inherit);text-decoration:var(--gc-h5-decoration, inherit);}
      :where(main h6, article h6){color:var(--own-heading, var(--gc-h6, inherit));font-family:var(--gc-h6-font, inherit);font-size:var(--gc-h6-size, inherit);font-weight:var(--gc-h6-weight, inherit);font-style:var(--gc-h6-style, inherit);text-decoration:var(--gc-h6-decoration, inherit);}
      :where(main p, article p, main li, article li){color:var(--own-color, var(--gc-body-text, inherit));font-family:var(--gc-body-text-font, inherit);font-size:var(--gc-body-text-size, inherit);font-weight:var(--gc-body-text-weight, inherit);font-style:var(--gc-body-text-style, inherit);text-decoration:var(--gc-body-text-decoration, inherit);}
      :where(main small, article small, .text-muted, .muted){color:var(--own-muted, var(--gc-body-text-muted, inherit));font-family:var(--gc-body-text-muted-font, inherit);font-size:var(--gc-body-text-muted-size, inherit);font-weight:var(--gc-body-text-muted-weight, inherit);font-style:var(--gc-body-text-muted-style, inherit);text-decoration:var(--gc-body-text-muted-decoration, inherit);}
      /* Link styling is scoped to CMS prose only (article/post body),
         so links inside widgets, cards, navigation and chrome render as
         plain text and inherit the surrounding color. */
      :where(.article-body a:not(.btn):not([class*="button"]), [data-cms-prose] a:not(.btn):not([class*="button"])){color:var(--own-color, var(--gc-link, var(--gc-highlight, inherit)));font-family:var(--gc-link-font, inherit);font-size:var(--gc-link-size, inherit);font-weight:var(--gc-link-weight, inherit);font-style:var(--gc-link-style, inherit);text-decoration:var(--gc-link-decoration, inherit);}
      :where(.article-body a:not(.btn):not([class*="button"]):hover, [data-cms-prose] a:not(.btn):not([class*="button"]):hover){color:var(--own-color, var(--gc-link-hover, var(--gc-link, inherit)));}
      :where(.article-body a:not(.btn):not([class*="button"])[aria-current="page"], .article-body a:not(.btn):not([class*="button"]).active, [data-cms-prose] a:not(.btn):not([class*="button"])[aria-current="page"], [data-cms-prose] a:not(.btn):not([class*="button"]).active){color:var(--gc-link-active, var(--gc-link-hover, var(--gc-link, inherit)));}
    }
    :where(.highlight, .text-brand, [data-highlight]){color:var(--gc-highlight, inherit);}
    :where(.highlight:hover, .text-brand:hover, [data-highlight]:hover){color:var(--gc-highlight-hover, var(--gc-highlight, inherit));}
    :where(input:not([type="color"]):not([type="checkbox"]):not([type="radio"]):not([type="range"]), textarea, select){background:var(--gc-input-bg, transparent);color:var(--gc-input-text, inherit);border-color:var(--gc-input-border, currentColor);font-family:var(--gc-input-text-font, inherit);font-size:var(--gc-input-text-size, inherit);font-weight:var(--gc-input-text-weight, inherit);font-style:var(--gc-input-text-style, inherit);text-decoration:var(--gc-input-text-decoration, inherit);}
    :where(input:not([type="color"]):not([type="checkbox"]):not([type="radio"]):not([type="range"])::placeholder, textarea::placeholder){color:var(--gc-input-placeholder, currentColor);font-family:var(--gc-input-placeholder-font, inherit);font-size:var(--gc-input-placeholder-size, inherit);font-weight:var(--gc-input-placeholder-weight, inherit);font-style:var(--gc-input-placeholder-style, inherit);text-decoration:var(--gc-input-placeholder-decoration, inherit);}
    :where(input:not([type="color"]):not([type="checkbox"]):not([type="radio"]):not([type="range"]):hover, textarea:hover, select:hover){background:var(--gc-input-hover-bg, var(--gc-input-bg, transparent));border-color:var(--gc-input-hover-border, var(--gc-input-border, currentColor));}
    :where(input:not([type="color"]):not([type="checkbox"]):not([type="radio"]):not([type="range"]):focus, input:not([type="color"]):not([type="checkbox"]):not([type="radio"]):not([type="range"]):focus-visible, textarea:focus, textarea:focus-visible, select:focus, select:focus-visible){border-color:var(--gc-input-focus-border, var(--gc-highlight, currentColor));outline-color:var(--gc-input-focus-border, var(--gc-highlight, currentColor));}

    /* Per-element hover (auto z isSlotHoverable).
       Gradient headings (.text-gradient-brand / .bg-clip-text) must stay
       transparent on hover, otherwise the solid hover color would hide
       the gradient behind an opaque foreground.
       Text rules sit in the same layer as the resting ones: outside it they
       repainted text with its own utility color (white on a photo turned
       dark under the cursor). */
    @layer utilities {
      :where(main h1:hover:not(.text-gradient-brand):not(.bg-clip-text), article h1:hover:not(.text-gradient-brand):not(.bg-clip-text)){color:var(--own-heading, var(--gc-h1-hover, var(--gc-h1, inherit)));}
      :where(main h2:hover:not(.text-gradient-brand):not(.bg-clip-text):not(.cms-sl), article h2:hover:not(.text-gradient-brand):not(.bg-clip-text):not(.cms-sl)){color:var(--own-heading, var(--gc-h2-hover, var(--gc-h2, inherit)));}
      :where(main h3:hover:not(.text-gradient-brand):not(.bg-clip-text), article h3:hover:not(.text-gradient-brand):not(.bg-clip-text)){color:var(--own-heading, var(--gc-h3-hover, var(--gc-h3, inherit)));}
      :where(main h4:hover:not(.text-gradient-brand):not(.bg-clip-text), article h4:hover:not(.text-gradient-brand):not(.bg-clip-text)){color:var(--own-heading, var(--gc-h4-hover, var(--gc-h4, inherit)));}
      :where(main h5:hover:not(.text-gradient-brand):not(.bg-clip-text), article h5:hover:not(.text-gradient-brand):not(.bg-clip-text)){color:var(--own-heading, var(--gc-h5-hover, var(--gc-h5, inherit)));}
      :where(main h6:hover:not(.text-gradient-brand):not(.bg-clip-text), article h6:hover:not(.text-gradient-brand):not(.bg-clip-text)){color:var(--own-heading, var(--gc-h6-hover, var(--gc-h6, inherit)));}
      :where(main p:hover, article p:hover, main li:hover, article li:hover){color:var(--own-color, var(--gc-body-text-hover, var(--gc-body-text, inherit)));}
      :where(main small:hover, article small:hover, section small:hover, .text-muted:hover, .muted:hover){color:var(--own-muted, var(--gc-body-text-muted-hover, var(--gc-body-text-muted, inherit)));}
    }
    :where(.sponsor-label:hover){color:var(--gc-sponsor-label-hover, var(--gc-sponsor-label, currentColor));}
    :where(.popular-counter:hover){color:var(--gc-popular-counter-hover, var(--gc-popular-counter, currentColor));}
    :where(.live-blog-dot:hover){color:var(--gc-live-blog-hover, var(--gc-live-blog, currentColor));background:var(--gc-live-blog-hover, var(--gc-live-blog, transparent));}
    :where(.verified-tick:hover){color:var(--gc-verified-tick-hover, var(--gc-verified-tick, currentColor));}
    :where(.toc-wrap:hover, .share-bar:hover){background:var(--gc-toc-bg-hover, var(--gc-toc-bg, transparent));}
    :where(.review-star-bg:hover){background:var(--gc-review-bg-hover, var(--gc-review-bg, transparent));}
    :where(.review-star-icon:hover){color:var(--gc-review-icon-hover, var(--gc-review-icon, currentColor));}
    :where(.mode-switcher-light:hover){color:var(--gc-switcher-light-icon-hover, var(--gc-switcher-light-icon, currentColor));background:var(--gc-switcher-light-bg-hover, var(--gc-switcher-light-bg, transparent));}
    :where(.mode-switcher-dark:hover){color:var(--gc-switcher-dark-icon-hover, var(--gc-switcher-dark-icon, currentColor));background:var(--gc-switcher-dark-bg-hover, var(--gc-switcher-dark-bg, transparent));}
    :where(body:hover){background:var(--gc-body-bg-hover, var(--gc-body-bg, transparent));}
    :where([data-single-post]:hover){background:var(--gc-body-bg-single-hover, var(--gc-body-bg-single, var(--gc-body-bg, transparent)));}
    :where([data-dark-accent]:hover){background:var(--gc-dark-accent-hover, var(--gc-dark-accent, transparent));}
    :where(.bookmark-icon:hover){color:var(--gc-bookmark-hover-hover, var(--gc-bookmark-hover, currentColor));}
    :where(sup.fn-ref, sup.fn-ref a){color:var(--gc-fn-ref, inherit);font-family:var(--gc-fn-ref-font, inherit);font-size:var(--gc-fn-ref-size, inherit);font-weight:var(--gc-fn-ref-weight, inherit);font-style:var(--gc-fn-ref-style, inherit);text-decoration:var(--gc-fn-ref-decoration, none);}
    :where([data-footnotes-title]){color:var(--gc-fn-list-title, inherit);font-family:var(--gc-fn-list-title-font, inherit);font-size:var(--gc-fn-list-title-size, inherit);font-weight:var(--gc-fn-list-title-weight, inherit);font-style:var(--gc-fn-list-title-style, inherit);text-decoration:var(--gc-fn-list-title-decoration, inherit);}
    :where([data-footnotes-list] li){color:var(--gc-fn-list-text, inherit);font-family:var(--gc-fn-list-text-font, inherit);font-size:var(--gc-fn-list-text-size, inherit);font-weight:var(--gc-fn-list-text-weight, inherit);font-style:var(--gc-fn-list-text-style, inherit);text-decoration:var(--gc-fn-list-text-decoration, inherit);}
    :where([data-footnotes-list] [data-fn-marker]){color:var(--gc-fn-list-marker, inherit);font-family:var(--gc-fn-list-marker-font, inherit);font-size:var(--gc-fn-list-marker-size, inherit);font-weight:var(--gc-fn-list-marker-weight, inherit);font-style:var(--gc-fn-list-marker-style, inherit);text-decoration:var(--gc-fn-list-marker-decoration, inherit);}
    :where([data-footnote-backlink]){color:var(--gc-fn-backlink, inherit);}
    :where([data-footnote-tooltip]){background:var(--gc-fn-tooltip-bg, inherit);color:var(--gc-fn-tooltip-text, inherit);font-family:var(--gc-fn-tooltip-text-font, inherit);font-size:var(--gc-fn-tooltip-text-size, inherit);font-weight:var(--gc-fn-tooltip-text-weight, inherit);font-style:var(--gc-fn-tooltip-text-style, inherit);text-decoration:var(--gc-fn-tooltip-text-decoration, inherit);}
  `
  .replace(/\s+/g, " ")
  .trim();
