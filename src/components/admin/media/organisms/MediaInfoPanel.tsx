import { useEffect, useState } from "react";
import { MediaVariantImage } from "../atoms/MediaVariantImage";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { AltSuggest } from "@/components/admin/seo/ai/AltSuggest";
import { Button } from "@/components/ui/button";
import { ExternalLink, FileText } from "@/lib/lucide-shim";
import type { ImageSize, MediaRow } from "../types";
import { formatBytes } from "../lib/mediaFormat";
import { InfoRow } from "../atoms/InfoRow";
import "@/lib/i18n-admin-media";

interface MediaInfoPanelProps {
  target: MediaRow | null;
  imgSize: ImageSize | null;
  onSaveAlt: (id: string, altText: string) => Promise<void>;
}

/**
 * Organism: the metadata side panel. Shows dimensions/size/mime/dates and lets
 * the editor curate the alt text for images (accessibility + SEO).
 */
export function MediaInfoPanel({ target, imgSize, onSaveAlt }: MediaInfoPanelProps) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language.startsWith("en") ? "en" : "pl";
  const [altDraft, setAltDraft] = useState("");
  const [savingAlt, setSavingAlt] = useState(false);

  useEffect(() => {
    setAltDraft(target?.alt_text ?? "");
  }, [target?.id, target?.alt_text]);

  if (!target) {
    return <p className="text-muted-foreground">{t("admin.media.selectOneFile")}</p>;
  }

  const isImage = target.mime_type?.startsWith("image/");
  const dirty = (target.alt_text ?? "") !== altDraft;

  return (
    <div className="space-y-3">
      {isImage ? (
        <MediaVariantImage
          key={target.id}
          publicUrl={target.public_url}
          surface="panel"
          alt={target.alt_text || target.filename}
          className="w-full rounded border border-border object-contain max-h-56 bg-muted/20"
        />
      ) : (
        <div className="flex aspect-video w-full items-center justify-center rounded bg-muted text-muted-foreground">
          <FileText className="size-8" aria-hidden="true" />
        </div>
      )}
      <div className="space-y-1">
        <div className="font-semibold truncate" title={target.filename}>
          {target.filename}
        </div>
        <InfoRow label={t("admin.media.infoType")} value={target.mime_type ?? "-"} />
        <InfoRow label={t("admin.media.infoSize")} value={formatBytes(target.size_bytes)} />
        {imgSize && (
          <InfoRow
            label={t("admin.media.infoDimensions")}
            value={`${imgSize.w} × ${imgSize.h} px`}
          />
        )}
        <InfoRow label={t("admin.media.infoFolder")} value={target.folder_path} />
        <InfoRow
          label={t("admin.media.infoCreated")}
          value={new Date(target.created_at).toLocaleString()}
        />
        <InfoRow label={t("admin.media.infoId")} value={target.id} mono />
      </div>
      {isImage && (
        <div className="pt-2 border-t border-border space-y-2">
          <label className="block text-muted-foreground" htmlFor={`alt-${target.id}`}>
            {t("admin.media.altText")}
          </label>
          <textarea
            id={`alt-${target.id}`}
            value={altDraft}
            onChange={(e) => setAltDraft(e.target.value.slice(0, 500))}
            rows={2}
            placeholder={t("admin.media.altPlaceholder")}
            className="w-full rounded border border-border bg-background px-2 py-1.5 text-xs resize-y focus:outline-none focus:ring-1 focus:ring-brand"
          />
          <AltSuggest src={target.public_url} lang={lang} onUse={setAltDraft} />
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] text-muted-foreground">{altDraft.length}/500</span>
            <Button
              type="button"
              variant="outline"
              disabled={!dirty || savingAlt}
              onClick={async () => {
                setSavingAlt(true);
                try {
                  await onSaveAlt(target.id, altDraft.trim());
                  toast.success(t("admin.saved"));
                } catch {
                  // Bez tej gałęzi odrzucenie wypływało poza komponent jako
                  // nieobsłużone, a redaktor widział wyłącznie odblokowany
                  // przycisk - bez potwierdzenia i bez błędu, więc uznawał opis
                  // za zapisany.
                  toast.error(t("admin.saveFailed"));
                } finally {
                  setSavingAlt(false);
                }
              }}
            >
              {savingAlt ? t("admin.saving") : t("admin.save")}
            </Button>
          </div>
        </div>
      )}
      <div className="pt-2 border-t border-border space-y-1">
        <a
          href={target.public_url}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-foreground underline underline-offset-2 hover:text-brand-ink dark:hover:text-brand"
        >
          {t("admin.media.openInNewTab")}{" "}
          <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
        </a>
      </div>
    </div>
  );
}
