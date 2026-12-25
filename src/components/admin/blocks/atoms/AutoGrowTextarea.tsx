// Pole treści bloku na kanwie. Nigdy nie ucina tekstu: wysokość rośnie razem
// z zawartością, jak na stronie. Krój i rozmiar bierze z elementu, w którym stoi
// (`admin-styles.css`), więc klasy tekstu należą do rodzica, nie do pola.
import { useLayoutEffect, useRef, type TextareaHTMLAttributes } from "react";

interface Props extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  /** Podpis, tytuł albo komórka: długi tekst się zawija, ale nie ma nowych linii. */
  singleLine?: boolean;
}

export function AutoGrowTextarea({
  value,
  style,
  singleLine,
  onChange,
  onKeyDown,
  ...rest
}: Props) {
  const ref = useRef<HTMLTextAreaElement | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const resize = () => {
      el.style.height = "auto";
      // Różnica wysokości to poziomy pasek przewijania (kod z długim wierszem).
      el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`;
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [value]);

  return (
    <textarea
      ref={ref}
      value={value}
      rows={1}
      style={{ overflow: "hidden", resize: "none", ...style }}
      onChange={(e) => {
        const field = e.target;
        if (singleLine && field.value.includes("\n")) {
          // Wklejony tekst z kilku wierszy: karetka zostaje za wklejką.
          const oneLine = (text: string) => text.replace(/\s*\n\s*/g, " ");
          const caret = oneLine(field.value.slice(0, field.selectionEnd)).length;
          field.value = oneLine(field.value);
          field.setSelectionRange(caret, caret);
        }
        onChange?.(e);
      }}
      onKeyDown={(e) => {
        if (singleLine && e.key === "Enter") e.preventDefault();
        onKeyDown?.(e);
      }}
      {...rest}
    />
  );
}
