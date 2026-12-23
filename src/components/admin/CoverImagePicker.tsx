// Cover / featured image picker with three input modes:
//  1) Upload from local device (stored in the tenant's `media` bucket)
//  2) Pick from the Media Library
//  3) Paste an external URL
//
// Uses the same storage layout as ImageSlot so uploads land in the tenant's
// media bucket and remain accessible via the standard public URL.
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { brandedMediaUrl, mediaRenderUrl } from "@/lib/media/publicUrl";
import { useRequiredTenant } from "@/hooks/useAuth";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Upload,
  File as FileIcon,
  Image as ImageIcon,
  Link as LinkIcon,
  X,
  Monitor,
  Tablet,
  Smartphone,
} from "@/lib/lucide-shim";
import { UploadArea } from "@/components/ui/upload-area";
import { matchesAccept } from "@/lib/media/acceptMatch";
import "@/lib/i18n-upload-area";

/** Okładka: ta sama allowlista i ten sam limit, co reszta grafik platformy. */
const COVER_ACCEPT = "image/jpeg,image/png,image/webp,image/gif,image/avif,image/apng";
const MAX_COVER_BYTES = 10 * 1024 * 1024;

type DevicePreview = "desktop" | "tablet" | "mobile";

// Etykiety urządzeń idą przez słownik (`uploadArea.devices.*`) - wcześniej
// stały tu po angielsku i panel po polsku pokazywał „Desktop/Mobile".
const DEVICE_FRAMES: Record<DevicePreview, { aspect: string; maxWidth: string }> = {
  desktop: { aspect: "16 / 9", maxWidth: "100%" },
  tablet: { aspect: "4 / 3", maxWidth: "62%" },
  mobile: { aspect: "9 / 16", maxWidth: "34%" },
};
import { MediaPickerDialog } from "@/components/admin/media/MediaPickerDialog";
import { useTranslation } from "react-i18next";

interface Props {
  label?: string;
  value: string;
  onChange: (v: string) => void;
  bucket?: string;
  folder?: string;
}

export function CoverImagePicker({
  label,
  value,
  onChange,
  bucket = "media",
  folder = "posts",
}: Props) {
  const { t } = useTranslation();
  const tenantId = useRequiredTenant();
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [urlDraft, setUrlDraft] = useState(value ?? "");
  const [device, setDevice] = useState<DevicePreview>("desktop");

  const handleFile = async (file: File) => {
    setError(null);
    // WALIDACJA PRZED SIECIĄ, TAKA SAMA DLA OKNA WYBORU I UPUSZCZENIA.
    // `accept="image/*"` filtruje wyłącznie okno systemowe, a upuszczenie
    // dowozi tu dowolny plik - i bez tego sprawdzenia PDF albo wideo lądowało
    // w publicznym buckecie jako „okładka wpisu" (zgłoszenie Codeksa P2).
    if (!matchesAccept(file, COVER_ACCEPT)) {
      setError(t("uploadArea.badType", { name: file.name }));
      return;
    }
    if (file.size > MAX_COVER_BYTES) {
      setError(
        t("uploadArea.tooLarge", {
          name: file.name,
          max: Math.round(MAX_COVER_BYTES / (1024 * 1024)),
        }),
      );
      return;
    }
    setUploading(true);
    try {
      const { data: userData } = await supabase.auth
        .getSession()
        .then((r) => ({ data: { user: r.data.session?.user ?? null } }));
      const uid = userData.user?.id ?? "anon";
      const ext = file.name.split(".").pop()?.toLowerCase() || "png";
      const path = `${tenantId}/${uid}/${folder}/${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 8)}.${ext}`;
      const { error: upErr } = await supabase.storage.from(bucket).upload(path, file, {
        cacheControl: "3600",
        upsert: false,
        contentType: file.type,
      });
      if (upErr) throw upErr;
      const { data } = supabase.storage.from(bucket).getPublicUrl(path);
      const publicUrl = brandedMediaUrl(data.publicUrl);
      onChange(publicUrl);
      setUrlDraft(publicUrl);
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : t("uploadArea.uploadError"));
    } finally {
      setUploading(false);
    }
  };

  const clear = () => {
    onChange("");
    setUrlDraft("");
  };

  const commitUrl = () => {
    const v = urlDraft.trim();
    const publicUrl = brandedMediaUrl(v);
    if (publicUrl !== value) onChange(publicUrl);
  };

  const preview =
    value === "" ? null : (
      <div className="w-full space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex rounded-md border border-border bg-muted/40 p-0.5">
            {(Object.keys(DEVICE_FRAMES) as DevicePreview[]).map((d) => {
              const Icon = d === "desktop" ? Monitor : d === "tablet" ? Tablet : Smartphone;
              const active = device === d;
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDevice(d)}
                  aria-pressed={active}
                  aria-label={t(`uploadArea.devices.${d}`)}
                  title={t(`uploadArea.devices.${d}`)}
                  className={`h-6 w-7 inline-flex items-center justify-center rounded-sm transition-colors ${
                    active
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                </button>
              );
            })}
          </div>
          <span className="text-[10px] uppercase tracking-wide text-muted-foreground">
            {t(`uploadArea.devices.${device}`)} - {DEVICE_FRAMES[device].aspect.replace(" / ", ":")}
          </span>
        </div>
        <div className="relative rounded-md border border-border bg-[linear-gradient(45deg,color-mix(in_oklab,var(--muted)_60%,transparent)_25%,transparent_25%,transparent_75%,color-mix(in_oklab,var(--muted)_60%,transparent)_75%),linear-gradient(45deg,color-mix(in_oklab,var(--muted)_60%,transparent)_25%,transparent_25%,transparent_75%,color-mix(in_oklab,var(--muted)_60%,transparent)_75%)] [background-position:0_0,6px_6px] [background-size:12px_12px] p-3 flex justify-center">
          <div
            className="relative w-full transition-all duration-300 ease-out rounded-md overflow-hidden border border-border/80 shadow-sm bg-background"
            style={{
              maxWidth: DEVICE_FRAMES[device].maxWidth,
              aspectRatio: DEVICE_FRAMES[device].aspect,
            }}
          >
            <img
              src={mediaRenderUrl(value)}
              alt=""
              className="absolute inset-0 w-full h-full object-cover"
            />
            <button
              type="button"
              onClick={clear}
              className="absolute top-1.5 right-1.5 h-6 w-6 inline-flex items-center justify-center rounded-md bg-background/90 border border-border hover:bg-destructive hover:text-destructive-foreground"
              title={t("admin.remove")}
              aria-label={t("admin.remove")}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    );

  return (
    <div className="space-y-2">
      <UploadArea
        size="sm"
        title={label ?? t("admin.posts.coverUpload")}
        description={value === "" ? t("admin.posts.coverEmpty") : t("uploadArea.image.description")}
        ctaLabel={t("admin.posts.coverUpload")}
        busyLabel={t("admin.uploading")}
        busy={uploading}
        error={error}
        icons={[ImageIcon, Upload, FileIcon]}
        accept={COVER_ACCEPT}
        onFiles={(files) => void handleFile(files[0])}
        onRejectedFiles={(files) => setError(t("uploadArea.badType", { name: files[0].name }))}
        preview={preview}
        actions={
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => setPickerOpen(true)}
            className="h-8 text-xs"
          >
            <ImageIcon className="w-3.5 h-3.5 mr-1" />
            {t("admin.posts.coverLibrary")}
          </Button>
        }
        footer={
          <div className="flex items-center gap-1.5">
            <LinkIcon className="w-3.5 h-3.5 text-muted-foreground shrink-0" aria-hidden />
            <Input
              type="url"
              value={urlDraft}
              onChange={(e) => setUrlDraft(e.target.value)}
              onBlur={commitUrl}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  commitUrl();
                }
              }}
              placeholder="https://..."
              className="h-8 text-xs"
            />
          </div>
        }
      />

      <MediaPickerDialog
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        onPick={(url) => {
          onChange(url);
          setUrlDraft(url);
          setPickerOpen(false);
        }}
        accept="image"
        title={t("admin.posts.coverLibraryTitle")}
      />
    </div>
  );
}
