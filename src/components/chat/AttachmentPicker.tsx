// Wybór plików. Myszą otwiera od razu okno systemu; palcem - krótkie menu, bo na
// telefonie aparat, galeria i dokumenty to trzy różne okna.
import { useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Camera, FileText, Images } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import "@/lib/i18n-chat";
import { ATTACHMENT_ACCEPT, DOCUMENT_ACCEPT } from "@/lib/chat/attachments";
import { isCoarsePointer } from "@/lib/react/isCoarsePointer";

export interface AttachmentPickerProps {
  onFiles: (files: File[]) => void;
  label: string;
  title?: string;
  className?: string;
  children: ReactNode;
}

const SOURCES = [
  { key: "library", icon: Images, accept: "image/*" },
  { key: "camera", icon: Camera, accept: "image/*" },
  { key: "documents", icon: FileText, accept: DOCUMENT_ACCEPT },
] as const;

type SourceKey = (typeof SOURCES)[number]["key"] | "all";

export function AttachmentPicker({
  onFiles,
  label,
  title = label,
  className,
  children,
}: AttachmentPickerProps) {
  const { t } = useTranslation();
  const [menuOpen, setMenuOpen] = useState(false);
  const inputs = useRef(new Map<SourceKey, HTMLInputElement>());

  // Pola stoją poza menu: ono znika, zanim użytkownik skończy wybierać.
  const input = (key: SourceKey, accept: string) => (
    <input
      key={key}
      ref={(element) => {
        if (element) inputs.current.set(key, element);
        else inputs.current.delete(key);
      }}
      type="file"
      accept={accept}
      multiple={key !== "camera"}
      capture={key === "camera" ? "environment" : undefined}
      data-attachment-source={key}
      hidden
      onChange={(event) => {
        const files = [...(event.target.files ?? [])];
        // Bez tego ponowny wybór tego samego pliku nie zgłosiłby zmiany.
        event.target.value = "";
        if (files.length > 0) onFiles(files);
      }}
    />
  );

  return (
    <>
      {input("all", ATTACHMENT_ACCEPT)}
      {SOURCES.map(({ key, accept }) => input(key, accept))}
      <Popover
        open={menuOpen}
        onOpenChange={(open) => {
          if (open && !isCoarsePointer()) inputs.current.get("all")?.click();
          else setMenuOpen(open);
        }}
      >
        <PopoverTrigger asChild>
          <button type="button" className={className} aria-label={label} title={title}>
            {children}
          </button>
        </PopoverTrigger>
        <PopoverContent
          side="top"
          align="start"
          sideOffset={8}
          aria-label={t("chat.staging.menu")}
          className="flex w-60 flex-col rounded-[6px] border-border/60 p-1 shadow-xl"
        >
          {SOURCES.map(({ key, icon: Icon }) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                inputs.current.get(key)?.click();
                setMenuOpen(false);
              }}
              className="flex items-center gap-3 rounded-[6px] px-3 py-2 text-left text-[13px] transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring pointer-coarse:min-h-11"
            >
              <Icon className="h-4 w-4 text-muted-foreground" aria-hidden />
              {t(`chat.staging.${key}`)}
            </button>
          ))}
        </PopoverContent>
      </Popover>
    </>
  );
}
