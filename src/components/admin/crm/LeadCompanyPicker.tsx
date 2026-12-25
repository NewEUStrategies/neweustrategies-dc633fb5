// Wybór firmy z kartoteki CRM na karcie kontaktu. Nazwa w polu „Firma" to
// wolny tekst, a ekran firm liczy kontakty po `company_id` - bez wyboru
// człowieka niejednoznaczna nazwa nigdy nie trafiłaby do właściwej firmy.
import { useState } from "react";
import { Link } from "@tanstack/react-router";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useCompanySearch } from "@/lib/crm/companyDirectory";

interface Props {
  lang: "pl" | "en";
  companyId: string | null;
  companyName: string | null;
  disabled: boolean;
  /** `null` = odłącz firmę (nazwa wpisana na karcie zostaje). */
  onChange: (company: { id: string; name: string } | null) => void;
}

export function LeadCompanyPicker({ lang, companyId, companyName, disabled, onChange }: Props) {
  const t = (pl: string, en: string) => (lang === "pl" ? pl : en);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const phrase = useDebouncedValue(query.trim(), 250);
  const search = useCompanySearch(phrase);
  const options = search.data ?? [];
  const waiting = phrase !== query.trim() || search.isPending;

  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <Popover
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          // Na start szukamy nazwy z karty: zwykle to właśnie ta firma.
          if (next) setQuery(companyId ? "" : (companyName ?? ""));
        }}
      >
        <PopoverTrigger asChild>
          <Button variant="outline" size="sm" disabled={disabled}>
            {companyId ? t("Zmień firmę", "Change company") : t("Powiąż z firmą", "Link company")}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-72 space-y-2 p-3">
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label={t("Szukaj firmy", "Search companies")}
            placeholder={t("Nazwa firmy", "Company name")}
          />
          {query.trim().length < 2 ? (
            <p className="text-[12px] text-muted-foreground">
              {t("Wpisz co najmniej 2 znaki.", "Type at least 2 characters.")}
            </p>
          ) : waiting ? (
            <p role="status" className="text-[12px] text-muted-foreground">
              {t("Szukam…", "Searching…")}
            </p>
          ) : search.isError ? (
            <p role="alert" className="text-[12px] text-destructive">
              {t("Nie udało się wczytać firm.", "Could not load the companies.")}
            </p>
          ) : options.length === 0 ? (
            <p className="text-[12px] text-muted-foreground">
              {t("Nie ma takiej firmy.", "No matching company.")}{" "}
              <Link to="/admin/companies" className="underline">
                {t("Otwórz kartotekę firm", "Open the company list")}
              </Link>
            </p>
          ) : (
            <ul className="max-h-60 overflow-y-auto">
              {options.map((option) => (
                <li key={option.id}>
                  <button
                    type="button"
                    disabled={option.id === companyId}
                    onClick={() => {
                      onChange({ id: option.id, name: option.name });
                      setOpen(false);
                    }}
                    className="block w-full rounded px-2 py-1.5 text-left text-[12px] hover:bg-muted disabled:opacity-60"
                  >
                    <span className="block break-words font-medium">{option.name}</span>
                    <span className="block text-[11px] text-muted-foreground">
                      {[option.city, option.country, option.branch].filter(Boolean).join(" · ")}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </PopoverContent>
      </Popover>
      {companyId && (
        <Button variant="ghost" size="sm" disabled={disabled} onClick={() => onChange(null)}>
          {t("Odłącz firmę", "Unlink company")}
        </Button>
      )}
    </div>
  );
}
