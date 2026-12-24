// Miniatura zdjęcia z prywatnego magazynu: czekanie na adres, błąd z ponowieniem,
// otwarcie na cały ekran. Używają jej dymek, panel boczny i historia plików.
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ImageOff, RefreshCw } from "lucide-react";
import "@/lib/i18n-chat";
import { useAttachmentUrl } from "@/lib/chat/attachments";
import { cn } from "@/lib/utils";

export interface AttachmentPhotoProps {
  path: string;
  name: string;
  /** Nazwa przycisku dla czytnika, np. „Otwórz zdjęcie 2 z 5". */
  label: string;
  onOpen: () => void;
  className?: string;
  /** Rozpórka z wymiarami albo nakładka „+N". */
  children?: ReactNode;
}

export function AttachmentPhoto({
  path,
  name,
  label,
  onOpen,
  className,
  children,
}: AttachmentPhotoProps) {
  const { t } = useTranslation();
  const urlQ = useAttachmentUrl(path);
  const [brokenUrl, setBrokenUrl] = useState<string | null>(null);
  const failed = urlQ.isError || (!!urlQ.data && brokenUrl === urlQ.data);

  const reload = () => {
    setBrokenUrl(null);
    void urlQ.refetch();
  };

  return (
    <button
      type="button"
      onClick={failed ? reload : onOpen}
      aria-label={failed ? `${t("chat.files.loadFailed")}: ${name}` : label}
      title={failed ? t("chat.files.loadAgain") : name}
      className={cn(
        "group/photo relative block max-w-full overflow-hidden bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
        className,
      )}
    >
      {failed ? (
        <span className="absolute inset-0 flex flex-col items-center justify-center gap-1 px-1.5 text-center text-[10px] leading-tight text-muted-foreground">
          <ImageOff className="h-4 w-4" aria-hidden />
          <span className="line-clamp-2">{t("chat.files.loadFailed")}</span>
          <RefreshCw className="h-3 w-3" aria-hidden />
        </span>
      ) : urlQ.data ? (
        <img
          src={urlQ.data}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
          onError={() => setBrokenUrl(urlQ.data)}
          className="absolute inset-0 h-full w-full object-cover transition-opacity duration-200 group-hover/photo:opacity-90 motion-reduce:transition-none"
        />
      ) : (
        <span className="absolute inset-0 animate-pulse bg-muted-foreground/10 motion-reduce:animate-none" />
      )}
      {children}
    </button>
  );
}
