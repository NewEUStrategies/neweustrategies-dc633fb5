// Dialog importu subskrybentow z pliku CSV.
//
// Krok 1: upload pliku
// Krok 2: mapowanie kolumn (auto-detekcja + rozwijalne pola)
// Krok 3: podglad + zatwierdzenie -> server fn importNewsletterSubscribers
//
// Parser CSV jest wspolny z importem leadow CRM: @/lib/csv/parseCsv.
import { useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useTranslation } from "react-i18next";
import { Upload, FileText, FileSpreadsheet } from "lucide-react";
import { UploadArea } from "@/components/ui/upload-area";
import "@/lib/i18n-admin-upload-area";

import { importNewsletterSubscribers } from "@/lib/newsletter-admin.functions";
import { invalidateAudienceQueries } from "@/lib/newsletter/settingsQueries";
import { useCurrentTenantId } from "@/lib/tenant";
import { parseCsv } from "@/lib/csv/parseCsv";
import {
  autoMapHeader,
  buildImportRows,
  fieldKeyFromOption,
  looksLikeEmail,
  optionFromFieldKey,
  FIELD_KEYS,
  type FieldKey,
} from "./importCsvMapping";

/**
 * Liczba wierszy podawana w podpowiedzi obszaru wgrywania.
 *
 * To jest DEKLARACJA, nie egzekwowany limit: ani parser, ani server fn nie
 * odcinają nadmiaru, a ta sama liczba stoi w importerze leadów CRM. Zostaje
 * nazwana, żeby zmiana kopii w jednym miejscu nie rozjechała się z drugim.
 */
const MAX_ROWS = 5000;

const FIELD_LABELS: Record<FieldKey, string> = {
  email: "E-mail (wymagane)",
  firstName: "Imie",
  lastName: "Nazwisko",
  displayName: "Pelna nazwa",
  language: "Jezyk (pl/en)",
  status: "Status",
  company: "Firma",
  source: "Zrodlo",
  "": "-- pomin --",
};

export function ImportCsvDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const { t } = useTranslation();
  const [file, setFile] = useState<File | null>(null);
  const [csvText, setCsvText] = useState("");
  const [mapping, setMapping] = useState<FieldKey[]>([]);
  const [busy, setBusy] = useState(false);
  const qc = useQueryClient();
  const tenantId = useCurrentTenantId();
  const importFn = useServerFn(importNewsletterSubscribers);

  const parsed = useMemo(() => (csvText ? parseCsv(csvText) : null), [csvText]);
  const emailIdx = mapping.indexOf("email");
  const validRows = parsed?.rows.filter((r) => emailIdx >= 0 && looksLikeEmail(r[emailIdx])) ?? [];

  const onFile = async (f: File) => {
    setFile(f);
    const t = await f.text();
    setCsvText(t);
    const p = parseCsv(t);
    setMapping(autoMapHeader(p.header));
  };

  const reset = () => {
    setFile(null);
    setCsvText("");
    setMapping([]);
  };

  const doImport = async () => {
    if (!parsed || emailIdx < 0) {
      toast.error("Zmapuj kolumne e-mail.");
      return;
    }
    const rows = buildImportRows(parsed.rows, mapping);

    setBusy(true);
    try {
      const res = await importFn({ data: { rows, markSource: "csv-import" } });
      toast.success(`Zaimportowano ${res.imported}, pominieto ${res.skipped}`);
      if (res.errors.length) {
        toast.warning(`Bledy: ${res.errors.length} - sprawdz konsole`);
        console.warn("[nl import] errors", res.errors);
      }
      // Import zakłada też leady CRM (trigger `newsletter_to_lead`) - odświeżamy
      // cały krąg odbiorców (def. 17), nie tylko tabelę newslettera.
      void invalidateAudienceQueries(qc, tenantId);
      reset();
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) reset();
        onOpenChange(o);
      }}
    >
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Import subskrybentow z CSV</DialogTitle>
          <DialogDescription>
            Wgraj plik CSV, zmapuj kolumny i zatwierdz. Duplikaty (po e-mail) sa pomijane.
          </DialogDescription>
        </DialogHeader>

        {!parsed ? (
          <UploadArea
            className="mx-auto"
            title={t("uploadArea.csv.title")}
            description={`${t("uploadArea.csv.description")}\n${t("uploadArea.csv.rowLimit", {
              max: MAX_ROWS,
            })}`}
            ctaLabel={t("uploadArea.csv.cta")}
            icons={[FileSpreadsheet, Upload, FileText]}
            accept=".csv,text/csv"
            onFiles={(files) => void onFile(files[0])}
          />
        ) : (
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-sm">
              <FileText className="w-4 h-4 text-muted-foreground" />
              <span className="font-medium">{file?.name}</span>
              <span className="text-muted-foreground">
                ({parsed.rows.length} wierszy, {validRows.length} z poprawnym e-mailem)
              </span>
              <Button size="sm" variant="ghost" className="ml-auto" onClick={reset}>
                Zmien plik
              </Button>
            </div>

            <div>
              <Label className="mb-2 block">Mapowanie kolumn</Label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
                {parsed.header.map((h, i) => (
                  <div key={i} className="grid grid-cols-[1fr_1fr] gap-2 items-center">
                    <div
                      className="text-xs font-mono px-2 py-1 rounded bg-muted truncate"
                      title={h}
                    >
                      {h || `col_${i + 1}`}
                    </div>
                    <Select
                      value={optionFromFieldKey(mapping[i] ?? "")}
                      onValueChange={(v) => {
                        const next = [...mapping];
                        next[i] = fieldKeyFromOption(v);
                        setMapping(next);
                      }}
                    >
                      <SelectTrigger className="h-8">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {FIELD_KEYS.map((k) => (
                          <SelectItem key={k || "skip"} value={optionFromFieldKey(k)}>
                            {FIELD_LABELS[k]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ))}
              </div>
            </div>

            {emailIdx < 0 && (
              <p className="text-xs text-destructive">
                Wybierz kolumne z adresem e-mail przynajmniej dla jednej kolumny.
              </p>
            )}

            <div className="rounded-lg border border-border overflow-hidden">
              <div className="text-[11px] uppercase tracking-wider text-muted-foreground bg-muted/40 px-3 py-1.5 border-b border-border">
                Podglad (pierwsze 5)
              </div>
              <div className="p-3 space-y-1 text-xs font-mono">
                {validRows.slice(0, 5).map((r, i) => (
                  <div key={i} className="truncate">
                    {r[emailIdx]}
                  </div>
                ))}
                {validRows.length === 0 && <div className="text-muted-foreground">-</div>}
              </div>
            </div>
          </div>
        )}

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Anuluj
          </Button>
          <Button
            onClick={doImport}
            disabled={busy || !parsed || emailIdx < 0 || validRows.length === 0}
          >
            {busy ? "Importowanie..." : `Importuj ${validRows.length}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
