// Pierścień postępu wysyłania paczki z przyciskiem przerwania w środku. Po
// wgraniu ostatniego bajtu przerwać już nie można: wiadomość właśnie powstaje.
import { useTranslation } from "react-i18next";
import { X } from "lucide-react";
import "@/lib/i18n-chat";
import { cancelOutgoing } from "@/lib/chat/outbox";
import { cn } from "@/lib/utils";

const RADIUS = 18;
const LENGTH = 2 * Math.PI * RADIUS;

export interface UploadProgressProps {
  messageId: string;
  percent: number;
  className?: string;
}

export function UploadProgress({ messageId, percent, className }: UploadProgressProps) {
  const { t } = useTranslation();
  const finishing = percent >= 100;
  // Zawsze widać kawałek łuku - puste koło wygląda jak wysyłanie, które stoi.
  const drawn = finishing ? 0.25 : Math.max(0.04, percent / 100);
  return (
    <span className={cn("relative block h-11 w-11 shrink-0", className)} data-icon-inherit>
      <svg
        viewBox="0 0 44 44"
        className={cn(
          "h-full w-full -rotate-90",
          finishing && "animate-spin motion-reduce:animate-none",
        )}
        role="progressbar"
        aria-label={t("chat.files.uploading")}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
      >
        <circle
          cx="22"
          cy="22"
          r={RADIUS}
          fill="none"
          stroke="currentColor"
          strokeOpacity={0.3}
          strokeWidth={2.5}
        />
        <circle
          cx="22"
          cy="22"
          r={RADIUS}
          fill="none"
          stroke="currentColor"
          strokeWidth={2.5}
          strokeLinecap="round"
          strokeDasharray={LENGTH}
          strokeDashoffset={LENGTH * (1 - drawn)}
          className="transition-[stroke-dashoffset] duration-200 motion-reduce:transition-none"
        />
      </svg>
      {!finishing && (
        <button
          type="button"
          onClick={() => cancelOutgoing(messageId)}
          className="absolute inset-0 flex items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-current"
          aria-label={t("chat.files.cancelUpload")}
          title={t("chat.files.cancelUpload")}
        >
          <X className="h-4 w-4" aria-hidden />
        </button>
      )}
    </span>
  );
}
