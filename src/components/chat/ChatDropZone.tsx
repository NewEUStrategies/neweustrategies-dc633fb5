// Upuszczanie plików na całe okno rozmowy. Bez tej osłony plik upuszczony obok
// pola tekstowego otworzyłby się w karcie zamiast czatu.
import { useState, type DragEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Upload } from "lucide-react";
import "@/lib/i18n-chat";
import { cn } from "@/lib/utils";

export interface ChatDropZoneProps {
  onFiles: (files: File[]) => void;
  /** W tej rozmowie nie da się teraz wysłać pliku. */
  disabled?: boolean;
  className?: string;
  children: ReactNode;
}

const carriesFiles = (event: DragEvent): boolean => event.dataTransfer.types.includes("Files");

export function ChatDropZone({
  onFiles,
  disabled = false,
  className,
  children,
}: ChatDropZoneProps) {
  const { t } = useTranslation();
  const [over, setOver] = useState(false);

  const track = (event: DragEvent) => {
    if (!carriesFiles(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = disabled ? "none" : "copy";
    setOver(!disabled);
  };

  return (
    <div
      className={cn("relative", className)}
      onDragEnter={track}
      onDragOver={track}
      onDrop={(event) => {
        if (!carriesFiles(event)) return;
        event.preventDefault();
        setOver(false);
        if (!disabled) onFiles([...event.dataTransfer.files]);
      }}
    >
      {children}
      {over && (
        // Osłona przejmuje wskaźnik, więc `dragleave` oznacza wyjście poza okno,
        // a nie przejście nad kolejny dymek.
        <div
          data-chat-drop-overlay
          onDragLeave={() => setOver(false)}
          className="absolute inset-0 z-40 flex bg-card/85 p-3 backdrop-blur-[2px] animate-in fade-in duration-150 motion-reduce:animate-none"
        >
          <p className="pointer-events-none flex flex-1 flex-col items-center justify-center gap-2 rounded-[6px] border-2 border-dashed border-[var(--chat-user-to)] px-4 text-center text-[13px] font-medium text-foreground">
            <Upload className="h-6 w-6 text-[var(--chat-user-to)]" aria-hidden />
            {t("chat.staging.drop")}
          </p>
        </div>
      )}
    </div>
  );
}
