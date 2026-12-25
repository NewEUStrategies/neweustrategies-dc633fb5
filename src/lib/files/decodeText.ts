// Bajty wczytanego pliku -> tekst w kodowaniu, w którym plik naprawdę zapisano.
// Wspólne dla importu danych wykresu i map oraz importu CSV tytułów SEO.

/** Kodowanie, w którym odczytano plik tekstowy. */
export type TextEncodingName = "utf-8" | "utf-16le" | "utf-16be" | "windows-1250";

export interface DecodedText {
  text: string;
  encoding: TextEncodingName;
  /** Czy to kodowanie ZASTĘPCZE (plik nie był poprawnym UTF-8) - do zgłoszenia. */
  fallback: boolean;
}

/** UTF-16 bez BOM: tekst łaciński ma wtedy zero w co drugim bajcie. */
function utf16BezBom(bytes: Uint8Array): "utf-16le" | "utf-16be" | null {
  const n = Math.min(bytes.length, 1024) & ~1;
  if (n < 4) return null;
  let zeroEven = 0;
  let zeroOdd = 0;
  for (let i = 0; i < n; i += 2) {
    if (bytes[i] === 0) zeroEven += 1;
    if (bytes[i + 1] === 0) zeroOdd += 1;
  }
  const half = n / 2;
  if (zeroOdd / half > 0.4 && zeroEven / half < 0.05) return "utf-16le";
  if (zeroEven / half > 0.4 && zeroOdd / half < 0.05) return "utf-16be";
  return null;
}

/** Tekst z BOM (UTF-8, UTF-16LE, UTF-16BE) albo `null`, gdy BOM-u nie ma. */
function zBom(bytes: Uint8Array): DecodedText | null {
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return {
      text: new TextDecoder("utf-8").decode(bytes.subarray(3)),
      encoding: "utf-8",
      fallback: false,
    };
  }
  if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    return {
      text: new TextDecoder("utf-16le").decode(bytes.subarray(2)),
      encoding: "utf-16le",
      fallback: false,
    };
  }
  if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    return {
      text: new TextDecoder("utf-16be").decode(bytes.subarray(2)),
      encoding: "utf-16be",
      fallback: false,
    };
  }
  return null;
}

/** ŚCISŁY UTF-8 (`fatal`), a gdy ten odmówi - Windows-1250 jako kodowanie zastępcze. */
function utf8AlboZastepcze(bytes: Uint8Array): DecodedText {
  try {
    return {
      text: new TextDecoder("utf-8", { fatal: true }).decode(bytes),
      encoding: "utf-8",
      fallback: false,
    };
  } catch {
    try {
      return {
        text: new TextDecoder("windows-1250").decode(bytes),
        encoding: "windows-1250",
        fallback: true,
      };
    } catch {
      return { text: new TextDecoder("utf-8").decode(bytes), encoding: "utf-8", fallback: false };
    }
  }
}

/**
 * Bajty pliku tekstowego -> tekst.
 *
 * `file.text()` zakładało UTF-8, a polski Excel zapisuje „CSV (rozdzielany
 * przecinkami)" w Windows-1250, „Tekst Unicode" zaś w UTF-16LE. Oba kończyły
 * się znakami zastępczymi w etykietach - i rozpoznawanie krajów po polskiej
 * nazwie („Węgry") przestawało działać, bez słowa.
 *
 * Kolejność: BOM (UTF-8, UTF-16LE, UTF-16BE), UTF-16 rozpoznany po zerach,
 * ŚCISŁY UTF-8 (`fatal`), a dopiero gdy ten odmówi - Windows-1250, zgłaszany
 * jako kodowanie zastępcze.
 */
export function decodeTextBytes(bytes: Uint8Array): DecodedText {
  const bom = zBom(bytes);
  if (bom !== null) return bom;
  const utf16 = utf16BezBom(bytes);
  if (utf16 !== null)
    return { text: new TextDecoder(utf16).decode(bytes), encoding: utf16, fallback: false };
  return utf8AlboZastepcze(bytes);
}

/**
 * Kodowanie zadeklarowane na początku strony HTML - `<meta charset=...>` albo
 * `<meta http-equiv=Content-Type content="text/html; charset=...">` - w nazwie
 * kanonicznej `TextDecoder`. `null`, gdy deklaracji nie ma, nazwy nikt nie
 * zna albo deklaruje UTF-16 (bez BOM-u to fałsz - przeglądarka też go wtedy
 * nie słucha).
 */
function kodowanieStrony(bytes: Uint8Array): string | null {
  const head = new TextDecoder("utf-8").decode(bytes.subarray(0, 4096));
  const m = /<meta\b[^>]*?charset\s*=\s*["']?\s*([A-Za-z0-9_:.-]+)/i.exec(head);
  if (m === null) return null;
  try {
    const encoding = new TextDecoder(m[1]).encoding;
    return encoding === "utf-16le" || encoding === "utf-16be" ? null : encoding;
  } catch {
    return null;
  }
}

/**
 * Bajty strony HTML -> tekst. Polski Excel zapisuje „Stronę sieci Web"
 * w Windows-1250 i mówi o tym w `<meta>`; proces arkuszy czytał te bajty jako
 * UTF-8, więc „Wartość" wracało jako „Warto��" - bez żadnego zgłoszenia.
 *
 * Kolejność: BOM, kodowanie zadeklarowane w `<meta>` (deklaracja to nie
 * zgadywanie, więc bez zgłoszenia), ŚCISŁY UTF-8, a gdy ten odmówi -
 * Windows-1250 jako kodowanie zastępcze (`fallback`, do zgłoszenia).
 */
export function decodeHtmlBytes(bytes: Uint8Array): { text: string; fallback: boolean } {
  const bom = zBom(bytes);
  if (bom !== null) return { text: bom.text, fallback: false };
  const declared = kodowanieStrony(bytes);
  if (declared !== null && declared !== "utf-8") {
    return { text: new TextDecoder(declared).decode(bytes), fallback: false };
  }
  const { text, fallback } = utf8AlboZastepcze(bytes);
  return { text, fallback };
}
