// Ciało podglądu dokumentu - ładowane leniwie z popupu.
//
// TU MIESZKA CAŁA WAGA: mammoth, xlsx i czytnik archiwów (`fflate`) wchodzą
// do grafu dopiero po otwarciu podglądu, bo ten moduł jest jedynym miejscem,
// które ich dotyka.
//
// KAŻDY FORMAT MA WŁASNĄ ŚCIEŻKĘ, ale wspólny kontrakt: dostaje podpisany
// adres i metadane, a zwraca gotowy widok albo komunikat. Nie ma tu żadnego
// pobierania uprawnień - popup pokazuje to, do czego wywołujący już ma URL.
//
// DECYZJE MIESZKAJĄ POZA RENDEREM (od 18.08.2026). Sekwencja „stary format? ->
// błąd? -> jeszcze mielimy? -> pusto? -> pokaż" była wcześniej przepisana
// wewnątrz JSX-a w trzech czytnikach osobno i nie dawała się sprawdzić inaczej
// niż pełnym renderem z fetchem i parserem naraz - stąd zero pokrycia całej
// funkcjonalności w audycie. Teraz reguła jest w `lib/files/viewerState`
// (czysta, 100% pokrycia), a czytniki są jej cienką kompozycją.
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { FileWarning } from "lucide-react";
import { cn } from "@/lib/utils";
import { extensionOf, viewerKindFor, type ViewerKind } from "@/lib/files/fileKinds";
import {
  activeSheetIndex,
  clampText,
  csvRows,
  officePanel,
  textPanel,
  VIEWER_LABEL_KEYS,
} from "@/lib/files/viewerState";
import { ViewerFrame, ViewerNotice } from "./atoms/ViewerNotice";
import {
  parseDocx,
  parsePptx,
  parseSpreadsheet,
  type SheetResult,
  type SlideResult,
} from "@/lib/files/officeParse";

export interface ViewerSource {
  url: string;
  name: string;
  mime: string;
}

/** Pobranie zawartości do pamięci - wspólne dla formatów parsowanych lokalnie. */
function useArrayBuffer(url: string, enabled: boolean) {
  const [state, setState] = useState<{
    buffer: ArrayBuffer | null;
    error: boolean;
    loading: boolean;
  }>({ buffer: null, error: false, loading: enabled });

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const controller = new AbortController();
    setState({ buffer: null, error: false, loading: true });
    fetch(url, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error(String(response.status));
        return response.arrayBuffer();
      })
      .then((buffer) => {
        if (alive) setState({ buffer, error: false, loading: false });
      })
      .catch(() => {
        if (alive) setState({ buffer: null, error: true, loading: false });
      });
    return () => {
      alive = false;
      controller.abort();
    };
  }, [url, enabled]);

  return state;
}

function DocxView({ source }: { source: ViewerSource }) {
  // Stary format Office rozstrzyga się z NAZWY, więc pliku nie ma po co
  // pobierać - `useArrayBuffer` dostaje `enabled: false`. Wcześniej hook
  // startował bezwarunkowo i ściągał kilkanaście megabajtów .doc tylko po to,
  // żeby chwilę później pokazać „pobierz plik, aby otworzyć go lokalnie".
  const isLegacy = extensionOf(source.name) === "doc";
  const { buffer, error, loading } = useArrayBuffer(source.url, !isLegacy);
  const [html, setHtml] = useState<string | null>(null);
  const [parseError, setParseError] = useState(false);

  useEffect(() => {
    if (buffer === null) return;
    let alive = true;
    parseDocx(buffer)
      .then((result) => {
        if (alive) setHtml(result.html);
      })
      .catch(() => {
        if (alive) setParseError(true);
      });
    return () => {
      alive = false;
    };
  }, [buffer]);

  const panel = officePanel({
    fileName: source.name,
    legacyExtension: "doc",
    fetchFailed: error,
    parseFailed: parseError,
    loading,
    hasContent: html !== null,
    isEmpty: (html ?? "").trim() === "",
    // Tylko czytnik Worda podaje podpowiedź - dla arkusza i prezentacji
    // „plik może być zaszyfrowany lub uszkodzony" byłoby zgadywaniem.
    failureHintKey: VIEWER_LABEL_KEYS.protectedHint,
  });
  if (panel.kind !== "ready") return <ViewerNotice panel={panel} />;

  return (
    <div className="flex justify-center bg-muted/40 p-4 sm:p-8">
      <article
        className="w-full max-w-3xl rounded-lg bg-background px-6 py-8 shadow-sm sm:px-10 sm:py-12"
        // Treść przeszła przez DOMPurify w warstwie parsowania - to jedyne
        // miejsce, w którym dokument użytkownika staje się DOM-em.
        dangerouslySetInnerHTML={{ __html: html ?? "" }}
        data-testid="file-viewer-docx"
      />
    </div>
  );
}

function SheetView({ source }: { source: ViewerSource }) {
  // Stary format Office rozstrzyga się z NAZWY, więc pliku nie ma po co
  // pobierać - `useArrayBuffer` dostaje `enabled: false`. Wcześniej hook
  // startował bezwarunkowo i ściągał kilkanaście megabajtów .xls tylko po to,
  // żeby chwilę później pokazać „pobierz plik, aby otworzyć go lokalnie".
  const isLegacy = extensionOf(source.name) === "xls";
  const { t } = useTranslation();
  const { buffer, error, loading } = useArrayBuffer(source.url, !isLegacy);
  const [sheets, setSheets] = useState<SheetResult[] | null>(null);
  const [active, setActive] = useState(0);
  const [parseError, setParseError] = useState(false);

  useEffect(() => {
    if (buffer === null) return;
    let alive = true;
    const controller = new AbortController();
    setSheets(null);
    setParseError(false);
    parseSpreadsheet(buffer, controller.signal)
      .then((result) => {
        if (alive) setSheets(result);
      })
      .catch(() => {
        if (alive) setParseError(true);
      });
    return () => {
      alive = false;
      controller.abort();
    };
  }, [buffer]);

  const panel = officePanel({
    fileName: source.name,
    legacyExtension: "xls",
    fetchFailed: error,
    parseFailed: parseError,
    loading,
    hasContent: sheets !== null,
    isEmpty: (sheets ?? []).length === 0,
  });
  if (panel.kind !== "ready") return <ViewerNotice panel={panel} />;

  const list = sheets ?? [];
  const current = list[activeSheetIndex(active, list.length)]!;

  return (
    <div className="flex h-full min-h-0 flex-col">
      {list.length > 1 ? (
        <div
          role="tablist"
          aria-label={t("fileViewer.sheet")}
          className="flex shrink-0 gap-1 overflow-x-auto border-b border-border bg-muted/40 px-3 py-2"
        >
          {list.map((sheet, index) => (
            <button
              key={sheet.name}
              type="button"
              role="tab"
              aria-selected={index === active}
              onClick={() => setActive(index)}
              className={cn(
                "shrink-0 rounded-[6px] px-3 py-1.5 text-xs font-medium transition-colors",
                index === active
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-muted",
              )}
            >
              {sheet.name}
            </button>
          ))}
        </div>
      ) : null}
      <div className="min-h-0 flex-1 overflow-auto p-3 sm:p-5">
        <div
          className="cms-sheet-preview text-sm"
          dangerouslySetInnerHTML={{ __html: current.html }}
          data-testid="file-viewer-sheet"
        />
        <p className="mt-3 text-xs text-muted-foreground">
          {t("fileViewer.rows", { count: current.rows })}
        </p>
      </div>
    </div>
  );
}

function SlidesView({ source }: { source: ViewerSource }) {
  // Stary format Office rozstrzyga się z NAZWY, więc pliku nie ma po co
  // pobierać - `useArrayBuffer` dostaje `enabled: false`. Wcześniej hook
  // startował bezwarunkowo i ściągał kilkanaście megabajtów .ppt tylko po to,
  // żeby chwilę później pokazać „pobierz plik, aby otworzyć go lokalnie".
  const isLegacy = extensionOf(source.name) === "ppt";
  const { t } = useTranslation();
  const { buffer, error, loading } = useArrayBuffer(source.url, !isLegacy);
  const [slides, setSlides] = useState<SlideResult[] | null>(null);
  const [parseError, setParseError] = useState(false);

  useEffect(() => {
    if (buffer === null) return;
    let alive = true;
    parsePptx(buffer)
      .then((result) => {
        if (alive) setSlides(result);
      })
      .catch(() => {
        if (alive) setParseError(true);
      });
    return () => {
      alive = false;
    };
  }, [buffer]);

  // Obrazy slajdów żyją jako obiekty URL - bez zwolnienia zostawiłyby
  // zablokowane bloby na czas życia karty.
  useEffect(
    () => () => {
      for (const slide of slides ?? []) for (const url of slide.images) URL.revokeObjectURL(url);
    },
    [slides],
  );

  const panel = officePanel({
    fileName: source.name,
    legacyExtension: "ppt",
    fetchFailed: error,
    parseFailed: parseError,
    loading,
    hasContent: slides !== null,
    isEmpty: (slides ?? []).length === 0,
  });
  if (panel.kind !== "ready") return <ViewerNotice panel={panel} />;

  return (
    <div className="space-y-5 bg-muted/40 p-4 sm:p-6" data-testid="file-viewer-slides">
      {(slides ?? []).map((slide) => (
        <section
          key={slide.index}
          className="mx-auto w-full max-w-3xl overflow-hidden rounded-xl border border-border bg-background shadow-sm"
        >
          <header className="border-b border-border/70 px-5 py-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            {t("fileViewer.slide", { index: slide.index })}
          </header>
          <div className="space-y-3 px-5 py-5">
            {slide.title !== null ? (
              <h3 className="text-lg font-semibold leading-snug">{slide.title}</h3>
            ) : null}
            {slide.paragraphs.length > 0 ? (
              <ul className="list-disc space-y-1.5 pl-5 text-sm text-foreground/90">
                {slide.paragraphs.map((line, index) => (
                  <li key={`${slide.index}-${index}`}>{line}</li>
                ))}
              </ul>
            ) : null}
            {slide.images.length > 0 ? (
              <div className="grid gap-2 sm:grid-cols-2">
                {slide.images.map((url) => (
                  <img
                    key={url}
                    src={url}
                    alt=""
                    className="w-full rounded-lg border border-border/60 object-contain"
                  />
                ))}
              </div>
            ) : null}
            {slide.notes !== null ? (
              <p className="rounded-lg bg-muted/70 px-3 py-2 text-xs text-muted-foreground">
                <span className="font-medium">{t("fileViewer.notes")}: </span>
                {slide.notes}
              </p>
            ) : null}
          </div>
        </section>
      ))}
    </div>
  );
}

function TextView({ source, kind }: { source: ViewerSource; kind: ViewerKind }) {
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let alive = true;
    fetch(source.url)
      .then((response) => {
        if (!response.ok) throw new Error(String(response.status));
        return response.text();
      })
      .then((value) => {
        if (alive) setText(clampText(value));
      })
      .catch(() => {
        if (alive) setError(true);
      });
    return () => {
      alive = false;
    };
  }, [source.url]);

  const rows = useMemo(
    () => (kind === "csv" && text !== null ? csvRows(text) : null),
    [kind, text],
  );

  const panel = textPanel({ fetchFailed: error, hasText: text !== null });
  if (panel.kind !== "ready") return <ViewerNotice panel={panel} />;

  if (rows !== null) {
    return (
      <div className="overflow-auto p-3 sm:p-5">
        <table className="w-full border-collapse text-sm" data-testid="file-viewer-csv">
          <tbody>
            {rows.map((cells, rowIndex) => (
              <tr key={rowIndex} className={rowIndex === 0 ? "bg-muted/60 font-medium" : undefined}>
                {cells.map((cell, cellIndex) => (
                  <td
                    key={cellIndex}
                    className="whitespace-pre border border-border/60 px-2.5 py-1.5"
                  >
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <pre
      className="overflow-auto whitespace-pre-wrap break-words p-4 font-mono text-[13px] leading-relaxed sm:p-6"
      data-testid="file-viewer-text"
    >
      {text}
    </pre>
  );
}

export function DocumentViewerBody({ source }: { source: ViewerSource }) {
  const { t } = useTranslation();
  const kind = viewerKindFor(source.mime, source.name);

  if (kind === "pdf") {
    return (
      <object
        data={source.url}
        type="application/pdf"
        className="h-full min-h-[70vh] w-full"
        aria-label={source.name}
        data-testid="file-viewer-pdf"
      >
        <ViewerFrame>
          <FileWarning className="h-6 w-6" aria-hidden="true" />
          {t(VIEWER_LABEL_KEYS.unsupported)}
        </ViewerFrame>
      </object>
    );
  }
  if (kind === "image") {
    return (
      <div className="flex min-h-[50vh] items-center justify-center bg-black/85 p-3">
        <img
          src={source.url}
          alt={source.name}
          className="max-h-[78vh] w-auto max-w-full object-contain"
          data-testid="file-viewer-image"
        />
      </div>
    );
  }
  if (kind === "video") {
    return (
      <div className="bg-black">
        {/* DŁUG DOSTĘPNOŚCI: materiał wgrany przez członka nie ma ścieżki napisów
            (`<track kind="captions">`) - przesyłający podaje sam plik. Dawny
            `eslint-disable` był tu MARTWY: reguła `jsx-a11y/media-has-caption`
            nie jest w tym repo skonfigurowana, więc niczego nie wyciszał, tylko
            wywracał lint odwołaniem do nieistniejącej reguły. */}
        <video src={source.url} controls preload="metadata" className="max-h-[78vh] w-full" />
      </div>
    );
  }
  if (kind === "audio") {
    return (
      <div className="flex min-h-[30vh] items-center justify-center p-8">
        {/* DŁUG DOSTĘPNOŚCI: jak wyżej - nagranie audio bez transkrypcji. */}
        <audio src={source.url} controls className="w-full max-w-xl" />
      </div>
    );
  }
  if (kind === "docx") return <DocxView source={source} />;
  if (kind === "xlsx") return <SheetView source={source} />;
  if (kind === "pptx") return <SlidesView source={source} />;
  if (kind === "text" || kind === "markdown" || kind === "csv")
    return <TextView source={source} kind={kind} />;

  return (
    <ViewerFrame>
      <FileWarning className="h-6 w-6" aria-hidden="true" />
      {t(VIEWER_LABEL_KEYS.unsupported)}
    </ViewerFrame>
  );
}

export default DocumentViewerBody;
