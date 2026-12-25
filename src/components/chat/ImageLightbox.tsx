// Zdjęcia rozmowy na cały ekran: przesuwanie palcem, szczypanie, podwójne
// stuknięcie, kółko, klawiatura, obrót i pobranie. Wczytują się tylko oglądane
// zdjęcie i jego sąsiedzi, więc paczka 30 zdjęć nie obciąża telefonu.
import { useEffect, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Maximize2,
  RefreshCw,
  RotateCw,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import "@/lib/i18n-chat";
import {
  LIGHTBOX_MAX_ZOOM,
  LIGHTBOX_MIN_ZOOM,
  LIGHTBOX_ZOOM_STEP,
  clampLightboxIndex,
  lightboxKeyIntent,
  shouldZoomOnWheel,
  wheelZoomDelta,
  wrapLightboxIndex,
  type PhotoView,
} from "@/lib/chat/attachmentPresentation";
import { attachmentDownloadUrl, useAttachmentUrl } from "@/lib/chat/attachments";
import { usePhotoGestures } from "@/lib/chat/usePhotoGestures";
import { cn } from "@/lib/utils";

const TOOL =
  "flex h-9 w-9 shrink-0 items-center justify-center rounded-[6px] text-white/85 transition-colors hover:bg-white/15 hover:text-white focus-visible:outline-2 focus-visible:outline-white disabled:pointer-events-none disabled:opacity-40 pointer-coarse:min-h-11 pointer-coarse:min-w-11";

const ARROW =
  "absolute top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-[6px] bg-black/50 text-white transition-colors hover:bg-black/70 focus-visible:outline-2 focus-visible:outline-white";

export interface LightboxPhoto {
  /** Ścieżka w magazynie albo lokalny podgląd (`blob:`, `data:image/`). */
  readonly path: string;
  readonly name: string;
}

export interface ImageLightboxProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  photos: readonly LightboxPhoto[];
  index: number;
  onIndexChange: (next: number) => void;
}

export function ImageLightbox({ open, onOpenChange, ...gallery }: ImageLightboxProps) {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        // Pasek ma własne „Zamknij"; wbudowane stało na przycisku pobierania.
        className="left-0 top-0 flex h-dvh w-screen max-w-none translate-x-0 translate-y-0 flex-col gap-0 border-none bg-black p-0 text-white shadow-none outline-none data-[state=closed]:animate-none motion-reduce:animate-none sm:rounded-none [&>button]:hidden"
        aria-label={t("chat.preview.title")}
        aria-describedby={undefined}
        // Fokus na zdjęciu, nie na pierwszym przycisku: spacja nie ma powiększać.
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          if (event.currentTarget instanceof HTMLElement) event.currentTarget.focus();
        }}
        data-icon-inherit
      >
        <Gallery {...gallery} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function Gallery({
  photos,
  index,
  onIndexChange,
  onClose,
}: Pick<ImageLightboxProps, "photos" | "index" | "onIndexChange"> & { onClose: () => void }) {
  const { t } = useTranslation();
  const total = photos.length;
  const current = clampLightboxIndex(index, total);
  const photo = photos[current];
  const step = (delta: -1 | 1) => onIndexChange(wrapLightboxIndex(current, delta, total));
  const { stageRef, view, swipe, dragging, zoom, rotate, reset, handlers } = usePhotoGestures(
    photo?.path ?? "",
    total > 1 ? step : null,
  );
  const url = useAttachmentUrl(photo?.path ?? null).data;
  const name = photo?.name || t("chat.photo");

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const intent = lightboxKeyIntent(event.key);
      if (intent === "none" || event.ctrlKey || event.metaKey) return;
      event.preventDefault();
      if (intent === "next" || intent === "prev") {
        if (total > 1) step(intent === "next" ? 1 : -1);
      } else if (intent === "zoom-in") zoom(LIGHTBOX_ZOOM_STEP);
      else if (intent === "zoom-out") zoom(-LIGHTBOX_ZOOM_STEP);
      else if (intent === "rotate") rotate();
      else reset();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Nasłuch natywny: React podpina `wheel` jako bierny, więc Ctrl z kółkiem
  // powiększałby razem ze zdjęciem całą stronę.
  useEffect(() => {
    const stage = stageRef.current;
    const onWheel = (event: WheelEvent) => {
      if (!shouldZoomOnWheel(event)) return;
      event.preventDefault();
      zoom(wheelZoomDelta(event.deltaY));
    };
    stage?.addEventListener("wheel", onWheel, { passive: false });
    return () => stage?.removeEventListener("wheel", onWheel);
  });

  // Przy dwóch zdjęciach sąsiad jest ten sam z obu stron, więc staje tam, dokąd
  // prowadzi palec.
  const neighbours = total > 2 ? [-1, 0, 1] : total === 2 ? [0, swipe > 0 ? -1 : 1] : [0];

  return (
    <>
      <DialogTitle className="sr-only">{name}</DialogTitle>
      <div
        className="flex flex-wrap items-center gap-1 px-2.5 pb-1.5"
        style={{ paddingTop: "max(0.5rem, env(safe-area-inset-top))" }}
      >
        <span className="min-w-[140px] flex-1 truncate text-xs font-medium sm:text-sm">{name}</span>
        {total > 1 && (
          <span
            className="mr-1 shrink-0 rounded-[6px] bg-white/10 px-2 py-0.5 text-[11px] tabular-nums"
            aria-live="polite"
          >
            {t("chat.preview.counter", { index: current + 1, total })}
          </span>
        )}
        <div className="ml-auto flex items-center justify-end">
          <Tool
            label={t("chat.preview.zoomOut")}
            onClick={() => zoom(-LIGHTBOX_ZOOM_STEP)}
            disabled={view.zoom <= LIGHTBOX_MIN_ZOOM}
          >
            <ZoomOut className="h-4 w-4" aria-hidden />
          </Tool>
          <span className="w-10 shrink-0 text-center text-[11px] tabular-nums text-white/80 pointer-coarse:hidden">
            {Math.round(view.zoom * 100)}%
          </span>
          <Tool
            label={t("chat.preview.zoomIn")}
            onClick={() => zoom(LIGHTBOX_ZOOM_STEP)}
            disabled={view.zoom >= LIGHTBOX_MAX_ZOOM}
          >
            <ZoomIn className="h-4 w-4" aria-hidden />
          </Tool>
          <Tool label={t("chat.preview.reset")} onClick={reset} disabled={view.zoom === 1}>
            <Maximize2 className="h-4 w-4" aria-hidden />
          </Tool>
          <Tool label={t("chat.preview.rotate")} onClick={rotate}>
            <RotateCw className="h-4 w-4" aria-hidden />
          </Tool>
          {url && (
            <>
              <a
                href={attachmentDownloadUrl(url, name)}
                download={name}
                target="_blank"
                rel="noreferrer noopener"
                className={TOOL}
                aria-label={t("chat.preview.download")}
                title={t("chat.preview.download")}
              >
                <Download className="h-4 w-4" aria-hidden />
              </a>
              <a
                href={url}
                target="_blank"
                rel="noreferrer noopener"
                className={TOOL}
                aria-label={t("chat.preview.openInNewTab")}
                title={t("chat.preview.openInNewTab")}
              >
                <ExternalLink className="h-4 w-4" aria-hidden />
              </a>
            </>
          )}
          <Tool label={t("chat.preview.close")} onClick={onClose}>
            <X className="h-5 w-5" aria-hidden />
          </Tool>
        </div>
      </div>

      <div className="relative min-h-0 flex-1 overflow-hidden pb-[env(safe-area-inset-bottom)]">
        <div
          ref={stageRef}
          {...handlers}
          className={cn(
            "absolute inset-0 touch-none select-none",
            view.zoom > 1 && (dragging ? "cursor-grabbing" : "cursor-grab"),
          )}
        >
          {neighbours.map((place) => {
            const at = wrapLightboxIndex(current, place, total);
            const slide = photos[at];
            if (!slide) return null;
            return (
              <Slide
                key={`${at}:${slide.path}`}
                photo={slide}
                view={place === 0 ? view : null}
                offset={`calc(${place * 100}% + ${swipe}px)`}
                still={dragging}
              />
            );
          })}
        </div>
        {total > 1 && (
          <>
            <button
              type="button"
              onClick={() => step(-1)}
              className={cn(ARROW, "left-2")}
              aria-label={t("chat.preview.prev")}
              title={t("chat.preview.prev")}
            >
              <ChevronLeft className="h-5 w-5" aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => step(1)}
              className={cn(ARROW, "right-2")}
              aria-label={t("chat.preview.next")}
              title={t("chat.preview.next")}
            >
              <ChevronRight className="h-5 w-5" aria-hidden />
            </button>
          </>
        )}
      </div>
    </>
  );
}

function Slide({
  photo,
  view,
  offset,
  still,
}: {
  photo: LightboxPhoto;
  /** `null` dla sąsiadów: czekają obok, dopasowane do ekranu. */
  view: PhotoView | null;
  offset: string;
  still: boolean;
}) {
  const { t } = useTranslation();
  const urlQ = useAttachmentUrl(photo.path);
  return (
    <div
      className={cn(
        "absolute inset-0 flex items-center justify-center",
        !still && "transition-transform duration-200 ease-out motion-reduce:transition-none",
      )}
      style={{ transform: `translateX(${offset})` }}
      aria-hidden={view === null}
    >
      {urlQ.data ? (
        <img
          src={urlQ.data}
          alt={photo.name || t("chat.photo")}
          draggable={false}
          className={cn(
            "max-h-full max-w-full object-contain",
            !still && "transition-transform duration-150 motion-reduce:transition-none",
          )}
          style={
            view
              ? {
                  transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom}) rotate(${view.rotation}deg)`,
                }
              : undefined
          }
        />
      ) : urlQ.isError ? (
        <button
          type="button"
          onClick={() => void urlQ.refetch()}
          className="flex min-h-11 items-center gap-2 rounded-[6px] px-4 text-sm text-white/85 hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-white"
        >
          <RefreshCw className="h-4 w-4" aria-hidden />
          {t("chat.files.loadFailed")}. {t("chat.files.loadAgain")}
        </button>
      ) : (
        <span className="text-sm text-white/70">{t("chat.mediaHistory.loading")}</span>
      )}
    </div>
  );
}

function Tool({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={TOOL}
    >
      {children}
    </button>
  );
}
