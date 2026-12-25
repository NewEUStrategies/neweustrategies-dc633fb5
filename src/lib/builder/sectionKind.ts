import type { SectionChild } from "./types";

/**
 * Ile kart osób stoi obok siebie na telefonie; 0 = zwykły wiersz, kolumny jedna
 * pod drugą. Wiersz osób to co najmniej dwie kolumny, każda z kafelkiem
 * `team-member`: same kafelki idą po trzy, a z tekstem pod spodem po dwa, bo
 * w jednej trzeciej telefonu nie mieści się dłuższe słowo. Karta profilu autora
 * niesie akapit, więc dostaje całą szerokość. Liczy się własny wiersz: sekcja
 * z sekcją zagnieżdżoną oddaje jej całą szerokość, bez dzielenia jej drugi raz.
 */
export function peoplePhoneColumns(children: SectionChild[]): number {
  const widgets = children.map((c) => (c.kind === "column" ? c.children.map((w) => w.type) : []));
  if (widgets.length < 2 || !widgets.every((types) => types.includes("team-member"))) return 0;
  const tilesOnly = widgets.every((types) => types.every((type) => type === "team-member"));
  return Math.min(tilesOnly ? 3 : 2, widgets.length);
}

/** Zmienna wiersza kolumn, z której reguła telefonu w `styles.css` bierze liczbę kolumn. */
export function peopleColsVar(children: SectionChild[]): Record<string, number> | undefined {
  const cols = peoplePhoneColumns(children);
  return cols ? { "--people-cols": cols } : undefined;
}
