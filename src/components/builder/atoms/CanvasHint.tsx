// Podpowiedź dla redaktora („wybierz klub", „menu jest puste").
//
// Widoczna WYŁĄCZNIE w kanwie edytora: czytelnik nie ma dostępu do panelu,
// więc na stronie publicznej to samo zdanie byłoby śmieciem w treści. Teksty
// pochodzą ze słownika edytora (`builder.canvasHint.*` w `i18n-builder.ts`)
// i idą za językiem panelu, nie strony.
import type { CSSProperties, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useBuilderMode } from "@/lib/content-model/editorCanvas";

interface Props {
  children: ReactNode;
  className?: string;
  /** Np. proporcje widgetu, żeby kanwa nie skakała po dodaniu treści. */
  style?: CSSProperties;
}

export function CanvasHint({ children, className = "", style }: Props) {
  if (useBuilderMode() === null) return null;
  return (
    <p
      data-canvas-hint
      style={style}
      className={`rounded-[6px] border border-dashed border-border/70 p-6 text-center text-sm text-muted-foreground ${className}`.trim()}
    >
      {children}
    </p>
  );
}

/** Czego brakuje widgetowi: zdanie `builder.canvasHint.<reason>`, na stronie nic. */
export function EmptyWidgetHint({ reason, style }: { reason: string; style?: CSSProperties }) {
  const { t } = useTranslation();
  return <CanvasHint style={style}>{t(`builder.canvasHint.${reason}`)}</CanvasHint>;
}
