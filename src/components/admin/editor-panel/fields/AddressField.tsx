// Adres w opcjach elementu - jedno pole dla obu edytorów. Podpowiada strony
// i wpisy serwisu, a przycisk obok otwiera bibliotekę mediów.
//
// Po wyjściu z pola adres jest domykany: „example.org" dostaje schemat,
// a „kontakt" ukośnik - bez nich link prowadziłby donikąd albo zależał od strony,
// na której stoi.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";
import "@/lib/i18n-editor-panel";
import { FolderOpen } from "lucide-react";
import { PageUrlAutocomplete } from "@/components/admin/builder/ui/molecules/PageUrlAutocomplete";
import { MediaPickerDialog } from "@/components/admin/media/MediaPickerDialog";
import { Input } from "@/components/ui/input";
import { linkAddress } from "@/lib/content/linkAddress";
import { completeAddress } from "@/lib/sanitizePure";

/**
 * Dokąd prowadzi adres: `page` - strona serwisu, plik albo dowolny adres,
 * `file` - tylko plik (nagranie, PDF), `external` - profil albo strona poza
 * serwisem, więc podpowiedzi i biblioteka tylko by przeszkadzały.
 */
export type AddressKind = "page" | "file" | "external";

export function AddressField({
  value,
  onChange,
  lang,
  kind = "page",
  placeholder: example,
}: {
  value: string;
  onChange: (address: string) => void;
  /** Język tytułów podpowiadanych stron. */
  lang: "pl" | "en";
  kind?: AddressKind;
  /** Własny przykład adresu; bez niego pole mówi, co przyjmuje jego rodzaj. */
  placeholder?: string;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const library = t("builder.imageSlot.pickFromLibrary");
  const placeholder = example || t(`editorPanel.address.${kind}`);
  return (
    <div className="flex gap-1.5">
      <div
        className="min-w-0 flex-1"
        onBlur={() => {
          const address = (kind === "external" ? completeAddress : linkAddress)(value);
          if (address !== value) onChange(address);
        }}
      >
        {kind === "page" ? (
          <PageUrlAutocomplete
            value={value}
            onChange={onChange}
            placeholder={placeholder}
            lang={lang}
          />
        ) : (
          <Input
            value={value}
            placeholder={placeholder}
            onChange={(e) => onChange(e.target.value)}
            className="h-8 text-xs"
          />
        )}
      </div>
      {kind === "external" ? null : (
        <>
          <button
            type="button"
            aria-label={library}
            title={library}
            onClick={() => setOpen(true)}
            className="editor-panel-icon-button shrink-0 border border-border"
          >
            <FolderOpen aria-hidden className="h-4 w-4" />
          </button>
          <MediaPickerDialog
            open={open}
            onOpenChange={setOpen}
            accept="all"
            onPick={(url) => {
              onChange(url);
              setOpen(false);
            }}
            title={library}
          />
        </>
      )}
    </div>
  );
}
