// Tacka nad polem wiadomości: pliki wybrane do wysłania, limity, jakość zdjęć
// i zapowiedź, kiedy pliki znikną. Pliki, których nie dodano, są wymienione
// z nazwy i z powodem. Na niskim ekranie (telefon z klawiaturą) to ona oddaje
// miejsce i się przewija - historia i przycisk wysyłania zostają widoczne.
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { AlertCircle, FileText, Loader2, Plus, Trash2, X } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import "@/lib/i18n-chat";
import { MAX_BATCH_BYTES, MAX_BATCH_FILES, formatBytes, megabytes } from "@/lib/chat/attachments";
import { attachmentRetentionDays } from "@/lib/chat/attachmentRetention";
import { hasQualityChoice, type StagedFile } from "@/lib/chat/stagedFiles";
import type { StagedFiles } from "@/lib/chat/useStagedFiles";
import type { ChatLang } from "@/lib/chat/time";
import { useCommunityModules } from "@/lib/community/useCommunityModules";
import { cn } from "@/lib/utils";
import { AttachmentPicker } from "./AttachmentPicker";

export interface ChatAttachmentTrayProps {
  staged: StagedFiles;
  lang: ChatLang;
  /** Po usunięciu ostatniego pliku fokus wraca do pola wiadomości. */
  onEmptied: () => void;
}

export function ChatAttachmentTray({ staged, lang, onEmptied }: ChatAttachmentTrayProps) {
  const { items, notice } = staged;
  return (
    <div
      className={cn(
        "shrink-[999] space-y-1.5 overflow-y-auto overscroll-contain border-t border-border/60 bg-card px-2 pt-1.5",
        items.length > 0 ? "min-h-16" : "min-h-9",
      )}
    >
      {notice && <RefusalNotice text={notice} onDismiss={staged.dismissNotice} />}
      {items.length > 0 && <Tray staged={staged} lang={lang} onEmptied={onEmptied} />}
    </div>
  );
}

function RefusalNotice({ text, onDismiss }: { text: string; onDismiss: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="flex items-start gap-2 rounded-[6px] border border-destructive/40 bg-destructive/5 px-2.5 py-1.5 text-[12px] leading-snug">
      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-destructive" aria-hidden />
      <span role="alert" className="max-h-[120px] min-w-0 flex-1 overflow-y-auto break-words">
        {text}
      </span>
      <button
        type="button"
        onClick={onDismiss}
        className="-my-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground pointer-coarse:min-h-11 pointer-coarse:min-w-11"
        aria-label={t("chat.staging.dismiss")}
        title={t("chat.staging.dismiss")}
      >
        <X className="h-3.5 w-3.5" aria-hidden />
      </button>
    </div>
  );
}

function Tray({ staged, lang, onEmptied }: ChatAttachmentTrayProps) {
  const { t } = useTranslation();
  const { items, totalBytes, quality } = staged;
  const listRef = useRef<HTMLUListElement | null>(null);
  const retention = attachmentRetentionDays(useCommunityModules().attachment_retention_days);
  const tooHeavy = totalBytes > MAX_BATCH_BYTES;
  const count = { used: items.length, max: MAX_BATCH_FILES };
  const size = { used: megabytes(totalBytes, lang), max: megabytes(MAX_BATCH_BYTES, lang) };

  const remove = (index: number) => {
    const neighbour = items[index + 1] ?? items[index - 1];
    staged.remove(items[index].id);
    if (!neighbour) {
      onEmptied();
      return;
    }
    requestAnimationFrame(() =>
      listRef.current
        ?.querySelector<HTMLElement>(`[data-staged="${neighbour.id}"] button`)
        ?.focus(),
    );
  };

  return (
    <section
      aria-label={t("chat.staging.label")}
      className="rounded-[6px] bg-muted/60 px-2.5 py-2 text-[11px] pointer-coarse:pb-1 pointer-coarse:pt-0"
    >
      <div className="mb-1.5 flex items-center gap-x-3 pointer-coarse:mb-0 pointer-coarse:gap-x-2.5">
        <span role="status" className="whitespace-nowrap tabular-nums">
          <span aria-hidden>{t("chat.staging.count", count)}</span>
          <span className="sr-only">{t("chat.staging.countLabel", count)}</span>
        </span>
        <span
          className={cn(
            "whitespace-nowrap tabular-nums",
            tooHeavy && "font-semibold text-destructive",
          )}
        >
          <span aria-hidden>{t("chat.staging.size", size)}</span>
          <span className="sr-only">{t("chat.staging.sizeLabel", size)}</span>
        </span>
        {hasQualityChoice(items) && (
          <label
            className="flex cursor-pointer items-center gap-1.5 pointer-coarse:min-h-11"
            title={t("chat.staging.hdHint")}
          >
            <span aria-hidden>HD</span>
            <Switch
              checked={quality === "hd"}
              onCheckedChange={(checked) => staged.setQuality(checked ? "hd" : "standard")}
              aria-label={t("chat.staging.hd")}
            />
          </label>
        )}
        {items.length > 1 && (
          <button
            type="button"
            onClick={() => {
              staged.clear();
              onEmptied();
            }}
            title={t("chat.staging.removeAll")}
            className="ml-auto flex min-w-9 items-center justify-center whitespace-nowrap rounded-[6px] px-1.5 py-1 font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground pointer-coarse:min-h-11"
          >
            {/* Na 320 px napis zrzucałby cały rząd do dwóch wierszy. */}
            <Trash2 className="hidden h-4 w-4 max-[22rem]:block" aria-hidden />
            <span className="max-[22rem]:sr-only">{t("chat.staging.removeAll")}</span>
          </button>
        )}
      </div>

      <ul
        ref={listRef}
        className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto overscroll-contain pointer-coarse:flex-nowrap pointer-coarse:overflow-x-auto pointer-coarse:overflow-y-hidden pointer-coarse:pb-1"
      >
        {items.map((item, index) => (
          <StagedTile key={item.id} item={item} lang={lang} onRemove={() => remove(index)} />
        ))}
        {items.length < MAX_BATCH_FILES && (
          <li className="shrink-0">
            <AttachmentPicker
              onFiles={staged.add}
              label={t("chat.staging.addMore")}
              className="flex h-16 w-16 items-center justify-center rounded-[6px] border border-dashed border-border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <Plus className="h-5 w-5" aria-hidden />
            </AttachmentPicker>
          </li>
        )}
      </ul>

      {tooHeavy && (
        <p role="alert" className="mt-1.5 text-[12px] font-medium leading-snug text-destructive">
          {t(quality === "hd" ? "chat.staging.tooHeavyHd" : "chat.staging.tooHeavy", {
            max: size.max,
          })}
        </p>
      )}
      {retention > 0 && (
        <p className="mt-1.5 text-[11px] leading-snug text-muted-foreground">
          {t("chat.staging.retention", { days: retention })}
        </p>
      )}
    </section>
  );
}

function StagedTile({
  item,
  lang,
  onRemove,
}: {
  item: StagedFile;
  lang: ChatLang;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const preview = item.outgoing?.previewUrl;
  return (
    <li
      data-staged={item.id}
      title={item.name}
      className={cn(
        "relative flex h-16 shrink-0 items-center overflow-hidden rounded-[6px] bg-background",
        item.kind === "image" ? "w-16" : "w-44 gap-2 pl-2.5 pr-8 pointer-coarse:pr-11",
      )}
    >
      {item.kind === "image" ? (
        <>
          {preview && (
            <img
              src={preview}
              alt={item.name}
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover"
            />
          )}
          {item.preparing && (
            <span
              role="status"
              className="absolute inset-0 flex items-center justify-center bg-background/60"
            >
              <Loader2
                className="h-4 w-4 animate-spin text-muted-foreground motion-reduce:animate-none"
                aria-hidden
              />
              <span className="sr-only">{t("chat.staging.preparing")}</span>
            </span>
          )}
        </>
      ) : (
        <>
          <FileText className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
          <span className="min-w-0">
            <span className="line-clamp-2 break-words text-[11px] font-medium leading-tight">
              {item.name}
            </span>
            <span className="text-[10px] text-muted-foreground">
              {formatBytes(item.source.size, lang)}
            </span>
          </span>
        </>
      )}
      <button
        type="button"
        onClick={onRemove}
        className="absolute right-0 top-0 flex h-7 w-7 items-start justify-end p-1 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring pointer-coarse:min-h-11 pointer-coarse:min-w-11"
        aria-label={t("chat.staging.remove", { name: item.name })}
        title={t("chat.staging.remove", { name: item.name })}
      >
        <span
          className="flex h-5 w-5 items-center justify-center rounded-[6px] bg-black/60 text-white"
          data-icon-inherit
        >
          <X className="h-3 w-3" aria-hidden />
        </span>
      </button>
    </li>
  );
}
