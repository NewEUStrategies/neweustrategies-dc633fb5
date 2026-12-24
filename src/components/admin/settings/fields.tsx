// Reusable field primitives for the admin settings tabs.
// Admin uses an external-label two-column layout (label on the left, control
// on the right) rather than floating labels, which suit dense config forms
// better. To stay aligned with the platform-wide input system we render the
// `<input>` with the shared `.input` class (same border/radius/ring tokens as
// FloatingInput), and swap the raw checkbox for the animated `Checkbox`.
import { Button } from "@/components/ui/button";
import { createContext, useContext, useId, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { AdminSelect } from "@/components/admin/blocks/AdminSelect";
import { Checkbox as AnimatedCheckbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { RestoreDefaultsButton } from "@/components/admin/atoms/RestoreDefaultsButton";

/** Id podpisu ramki - nazwa dla kontrolek, które nie mają własnej. */
const FieldLabelContext = createContext<string | undefined>(undefined);

/**
 * Kontrolka bez własnej nazwy bierze ją z podpisu ramki. `aria-labelledby`,
 * a nie `id`, bo w ramce bywa kilka kontrolek, a identyfikator musi być jeden.
 */
function useFieldName(props: { id?: string; "aria-label"?: string; "aria-labelledby"?: string }) {
  const labelId = useContext(FieldLabelContext);
  const named = props.id || props["aria-label"] || props["aria-labelledby"];
  return named ? undefined : labelId;
}

export function Field({
  label,
  labelSuffix,
  hint,
  htmlFor,
  children,
}: {
  label: string;
  /**
   * Krótki dopisek do nazwy pola, np. `(Event ID)` - mówi administratorowi,
   * CO dokładnie ma w to pole wkleić.
   *
   * DLACZEGO W ETYKIECIE, A NIE W `hint`. `hint` stoi pod kontrolką, czyli
   * dopiero po jej nazwie: osoba czytająca z etykietą „Formularz kontaktowy"
   * i tak nie wie, czy wkleja numer konwersji, identyfikator zdarzenia czy
   * etykietę. W `<label>` dopisek wchodzi w nazwę pola, więc czytnik ekranu
   * wczytuje go razem z nią, a widoczna podpowiedź zostaje na instrukcję.
   */
  labelSuffix?: string;
  hint?: string;
  /**
   * Identyfikator kontrolki, ktora ta etykieta opisuje - `<label for>`.
   *
   * DLACZEGO JAWNIE, A NIE Z AUTOMATU. Kuszace bylo wygenerowac id przez
   * `useId()` i podac je dziecku kontekstem, ale `Field` bywa uzyty z kilkoma
   * kontrolkami naraz (np. `admin.settings.cookie-banner` ma osiem pol
   * `Text` w jednej ramce, `google-source` trzy `NumberInput`): kazda dostalaby
   * TO SAMO id, czyli duplikat identyfikatora w DOM i etykieta wskazujaca
   * przypadkowa z nich. Kto uklada pole, ten wie, ktora kontrolka jest ta
   * glowna - dlatego id podaje sie tutaj wprost, a panele, ktore go nie podaja,
   * daja kontrolkom nazwe z podpisu ramki przez `aria-labelledby`.
   */
  htmlFor?: string;
  children: ReactNode;
}) {
  const labelId = useId();
  return (
    <div className="grid md:grid-cols-[200px_1fr] gap-3 md:gap-6 py-4 border-b border-border last:border-0">
      <label id={labelId} htmlFor={htmlFor} className="text-sm font-medium pt-2">
        {label}
        {labelSuffix ? (
          <>
            {" "}
            <span className="text-xs font-normal text-muted-foreground">{labelSuffix}</span>
          </>
        ) : null}
      </label>
      <div className="min-w-0">
        <FieldLabelContext.Provider value={labelId}>{children}</FieldLabelContext.Provider>
        {hint && <p className="mt-2 text-xs text-muted-foreground">{hint}</p>}
      </div>
    </div>
  );
}

export function Text(props: React.InputHTMLAttributes<HTMLInputElement>) {
  const { className, type = "text", ...rest } = props;
  const labelledBy = useFieldName(rest);
  return (
    <input
      type={type}
      aria-labelledby={labelledBy}
      {...rest}
      className={cn("input w-full", className)}
    />
  );
}

export function NumberInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  const { className, ...rest } = props;
  const labelledBy = useFieldName(rest);
  return (
    <input
      type="number"
      aria-labelledby={labelledBy}
      {...rest}
      className={cn("input w-32", className)}
    />
  );
}

export function Select(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  // Delegate to AdminSelect (Radix/shadcn) so every settings dropdown matches
  // the rest of the admin UI (bg-popover, border, ring, dark mode) instead of
  // the browser's native gray dropdown.
  const { value, defaultValue, onChange, disabled, className, title, children } = props;
  const labelledBy = useFieldName(props);
  return (
    <AdminSelect
      value={value as string | number | undefined}
      defaultValue={defaultValue as string | number | undefined}
      onChange={(e) => {
        onChange?.({
          target: { value: e.target.value },
          currentTarget: { value: e.target.value },
        } as unknown as React.ChangeEvent<HTMLSelectElement>);
      }}
      disabled={disabled}
      className={`h-10 text-sm w-full ${className ?? ""}`}
      aria-label={props["aria-label"]}
      aria-labelledby={props["aria-labelledby"] ?? labelledBy}
      title={title}
    >
      {children}
    </AdminSelect>
  );
}

export function Checkbox({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="inline-flex items-center gap-2 text-sm cursor-pointer select-none">
      <AnimatedCheckbox checked={checked} onCheckedChange={(v) => onChange(v === true)} />
      <span>{label}</span>
    </label>
  );
}

/**
 * Pasek zapisu wszystkich paneli `admin.settings.*` (plus panelu darowizn).
 *
 * NAPISY IDĄ ZE SŁOWNIKA, I TO NIE JEST KOSMETYKA. Do tej pory były to literały
 * „Zapisz zmiany" i „Zapisywanie…" wpisane w kod, więc na angielskim panelu
 * jedyny przycisk, który cokolwiek utrwala, stał po polsku - i to w KAŻDYM
 * z kilkunastu paneli montujących ten pasek. Reszta tych ekranów jest w EN
 * kompletna, więc panel wyglądał na uszkodzony dokładnie na akcji końcowej.
 *
 * Klucze należą do słownika PANELU (`admin.*` w `lib/i18n-admin-core.ts`,
 * do 2026-10-17 w rdzeniu `locale/*.ts`), a nie do nakładki ekranu - świadomie.
 * Nakładka ekranu rejestruje się efektem ubocznym importu, więc użycie jej
 * klucza kazałoby dopisać ten import do pliku współdzielonego przez kilkanaście
 * paneli i wciągnąć słownik do ich chunków. Słownik panelu rejestruje raz
 * `AdminSession` (routes/admin.tsx), a każdy panel z tym paskiem renderuje się
 * pod `/admin` - zero nowych krawędzi w grafie modułów.
 */
export function SaveBar({
  saving,
  disabled,
  onSave,
  onRestoreDefaults,
  restoreLabel,
  restoreConfirm,
}: {
  saving: boolean;
  disabled?: boolean;
  onSave: () => void;
  /** Reset szkicu do wartości domyślnych - wspólny atom obok „Zapisz". */
  onRestoreDefaults?: () => void;
  /** Własny podpis przycisku resetu (domyślnie „Przywróć domyślne"). */
  restoreLabel?: string;
  /** Własna treść potwierdzenia resetu; bez niej reset działa od razu. */
  restoreConfirm?: string;
}) {
  const { t } = useTranslation();
  return (
    <div className="mt-6 flex flex-wrap items-center gap-3">
      <Button type="button" onClick={onSave} disabled={saving || disabled}>
        {saving ? t("admin.saving") : t("admin.saveSettings")}
      </Button>
      {onRestoreDefaults && (
        <RestoreDefaultsButton
          onRestore={onRestoreDefaults}
          {...(restoreLabel ? { label: restoreLabel } : {})}
          confirm={restoreConfirm ?? false}
          disabled={saving}
          className="h-8"
        />
      )}
    </div>
  );
}
