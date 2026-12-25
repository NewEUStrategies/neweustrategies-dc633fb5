// Przedziały szerokości, dla których rysunek z nazwami ma osobny układ.
//
// Serwer nie zna szerokości kolumny, a wysokość rysunku i lista numerów od niej zależą. Liczy więc
// układ dla początku każdego przedziału, a arkusz (`DiagramBox`) wybiera właściwy zapytaniem
// o szerokość kontenera. Strona ma dzięki temu tę samą wysokość przed uruchomieniem skryptu i po nim.

/** Początki przedziałów w px (ćwiartka kolumny, telefony, połowa, cała); węższe należą do pierwszego. */
export const STEPS = [110, 200, 230, 260, 320, 420, 560] as const;

export const stepOf = (width: number): number =>
  Math.max(0, STEPS.filter((from) => from <= width).length - 1);

export interface DiagramPlan {
  /** Wysokość rysunku jako wartość CSS. */
  height: string;
  /** Numery przy węzłach i lista nazw pod rysunkiem. */
  keyed: boolean;
}

/** Pismo nazw na rysunku. */
export const TEXT_SIZE = 12;
export const TEXT_WEIGHT = 500;
export const LINE_HEIGHT = 14.5;

/** Szerokość napisu, zanim zmierzy go przeglądarka. */
export const estimateText = (text: string): number => text.length * TEXT_SIZE * 0.54;
