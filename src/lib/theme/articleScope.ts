/**
 * Zawęża regułę odstępu do tekstu artykułu. Blok z własnym układem (`cms-composed`: karta, hero,
 * formularz) sam rozstawia tytuł i opis - odstęp przed śródtytułem dokładał w nim do 118 px pustego
 * miejsca. Tekst formatowany w takim bloku (`.prose`) zostaje tekstem artykułu.
 *
 * Osobny plik, bo czyta go `ContentAreaStyle` ze ścieżki startowej: import z `fontSizes.ts`
 * ciągnąłby tam schemat i generator rozmiarów czcionek.
 */
export const ARTICLE_TEXT_ONLY = ":where(:not(.cms-composed *),.cms-composed .prose *)";
