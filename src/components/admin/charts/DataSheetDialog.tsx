// Okno arkusza danych: po lewej import i siatka, po prawej podgląd tego, co
// narysuje strona. Wspólne dla wykresu i mapy w CMS Elementor i CMS Gutenberg.
import type { ReactNode } from "react";
import { Sheet as SheetIcon, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { EDITOR_HISTORY_ATTR } from "@/components/admin/editor-panel/shortcutScope";
import { FieldLabelContext } from "@/components/ui/fieldLabel";
import { useChartEditorT } from "./chartEditorI18n";
import { commitFocusedGridCell } from "./gridKeyboard";

interface Props {
  title: string;
  subtitle: string;
  previewLabel: string;
  preview: ReactNode;
  /** Np. limity arkusza. */
  footnote?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Dane różnią się od tych z chwili otwarcia okna. */
  changed: boolean;
  /** Powrót do danych z chwili otwarcia okna. */
  onReset: () => void;
  children: ReactNode;
}

export function DataSheetDialog({
  title,
  subtitle,
  previewLabel,
  preview,
  footnote,
  open,
  onOpenChange,
  changed,
  onReset,
  children,
}: Props) {
  const t = useChartEditorT();
  // Komórka liczby zapisuje się przy wyjściu z niej, a Escape i klik obok okna
  // usuwają pole razem z fokusem - bez tego wpisana właśnie liczba by przepadła.
  const change = (next: boolean) => {
    if (!next) commitFocusedGridCell();
    onOpenChange(next);
  };
  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5 text-xs">
          <SheetIcon aria-hidden className="h-3.5 w-3.5" />
          {t("chartEditor.sheet.open")}
        </Button>
      </DialogTrigger>
      <DialogContent
        className="w-[95vw] max-w-6xl gap-0 overflow-hidden p-0"
        // Ctrl+Z kończy się na danych z chwili otwarcia: dalsze kroki cofałyby
        // dokument pod oknem, którego w nim nie widać.
        {...{ [EDITOR_HISTORY_ATTR]: changed ? "undo redo" : "redo" }}
      >
        <DialogHeader className="border-b px-5 py-4">
          <DialogTitle className="text-base font-semibold">{title}</DialogTitle>
          <DialogDescription className="text-xs">{subtitle}</DialogDescription>
        </DialogHeader>
        <div className="grid max-h-[70vh] grid-cols-1 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
          <div className="space-y-3 overflow-auto p-4 lg:border-r">
            {/* Okno stoi w polu „Dane", ale jego kontrolki mają własne nazwy. */}
            <FieldLabelContext.Provider value={undefined}>{children}</FieldLabelContext.Provider>
          </div>
          <div className="space-y-2 overflow-auto bg-muted/20 p-4">
            <p className="text-[11px] font-medium text-muted-foreground">{previewLabel}</p>
            <div className="rounded-md border bg-background p-3">{open ? preview : null}</div>
          </div>
        </div>
        <DialogFooter className="items-center border-t bg-muted/20 px-5 py-3">
          {footnote ? (
            <p className="text-[11px] text-muted-foreground sm:mr-auto">{footnote}</p>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 gap-1.5 text-xs"
            disabled={!changed}
            onClick={onReset}
          >
            <Undo2 aria-hidden className="h-3.5 w-3.5" />
            {t("chartEditor.sheet.reset")}
          </Button>
          <Button type="button" size="sm" className="h-8 text-xs" onClick={() => change(false)}>
            {t("chartEditor.sheet.close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
