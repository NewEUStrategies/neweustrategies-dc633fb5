// Pola formularzy panelu przejrzystości: etykieta + wspólny atom pola
// (Input, Textarea, PlatformSelect, DateInput, Checkbox). Natywny element
// pozostaje kontraktem formularza (components/ui/AGENTS.md); te pomocniki
// tylko spinają etykietę z kontrolką przez `useId`, żeby trzy formularze
// panelu nie powtarzały tej samej geometrii.
import { useId, type ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { DateInput } from "@/components/ui/date-input";
import { PlatformSelect } from "@/components/ui/platform-select";

interface BaseProps {
  label: string;
  hint?: string;
  className?: string;
}

function FieldFrame({
  id,
  label,
  hint,
  className,
  children,
}: BaseProps & { id: string; children: ReactNode }) {
  return (
    <div className={className ?? "space-y-1"}>
      <Label htmlFor={id} className="text-xs">
        {label}
      </Label>
      {children}
      {hint ? <p className="text-[11px] text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export function TextField({
  label,
  hint,
  className,
  value,
  onChange,
  maxLength,
  inputMode,
  required,
  type = "text",
}: BaseProps & {
  value: string;
  onChange: (value: string) => void;
  maxLength?: number;
  inputMode?: "text" | "decimal" | "numeric" | "url";
  required?: boolean;
  type?: "text" | "url";
}) {
  const id = useId();
  return (
    <FieldFrame id={id} label={label} hint={hint} className={className}>
      <Input
        id={id}
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        maxLength={maxLength}
        inputMode={inputMode}
        required={required}
        className="h-9"
      />
    </FieldFrame>
  );
}

export function AreaField({
  label,
  hint,
  className,
  value,
  onChange,
  maxLength,
  rows = 3,
}: BaseProps & {
  value: string;
  onChange: (value: string) => void;
  maxLength?: number;
  rows?: number;
}) {
  const id = useId();
  return (
    <FieldFrame id={id} label={label} hint={hint} className={className}>
      <Textarea
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        maxLength={maxLength}
        rows={rows}
      />
    </FieldFrame>
  );
}

export function SelectField<T extends string>({
  label,
  hint,
  className,
  value,
  onChange,
  options,
}: BaseProps & {
  value: T;
  onChange: (value: T) => void;
  options: ReadonlyArray<{ value: T; label: string }>;
}) {
  const id = useId();
  return (
    <FieldFrame id={id} label={label} hint={hint} className={className}>
      <PlatformSelect id={id} value={value} onChange={(event) => onChange(event.target.value as T)}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </PlatformSelect>
    </FieldFrame>
  );
}

export function DateField({
  label,
  hint,
  className,
  value,
  onChange,
}: BaseProps & { value: string; onChange: (value: string) => void }) {
  const id = useId();
  return (
    <FieldFrame id={id} label={label} hint={hint} className={className}>
      <DateInput
        id={id}
        type="date"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-9"
      />
    </FieldFrame>
  );
}

export function CheckField({
  label,
  checked,
  onChange,
  className,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={className ?? "flex items-center gap-2"}>
      <Checkbox id={id} checked={checked} onCheckedChange={(state) => onChange(state === true)} />
      <Label htmlFor={id} className="text-xs font-normal">
        {label}
      </Label>
    </div>
  );
}
