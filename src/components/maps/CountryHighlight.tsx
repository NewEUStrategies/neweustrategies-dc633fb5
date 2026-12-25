// Podświetlenie wskazanego państwa: tło i kontur rysowany wzdłuż granicy. Poprzednie państwo
// gaśnie, gdy następne się rysuje.
import { useState } from "react";

export interface CountryShape {
  id: string;
  d: string;
}

/** Grubość konturu na ekranie, taka sama w każdym zbliżeniu mapy. */
const LINE_PX = 1.6;

export const COUNTRY_HIGHLIGHT_CSS = `
.nes-country-hi{fill:var(--nes-country-hi,var(--brand));fill-opacity:var(--nes-country-tint,.22);stroke:var(--nes-country-hi,var(--brand));stroke-linejoin:round;stroke-dasharray:1;pointer-events:none;animation:nes-country-in .6s cubic-bezier(.3,.7,.2,1) both}
.nes-country-hi[data-out]{animation:nes-country-out .22s ease-out both}
@keyframes nes-country-in{from{fill-opacity:0;stroke-dashoffset:1}}
@keyframes nes-country-out{to{opacity:0}}
@media (prefers-reduced-motion:reduce){.nes-country-hi.nes-country-hi{animation-duration:1ms}}
`;

const setLineWidth = (path: SVGPathElement | null) => {
  const scale = path?.getScreenCTM?.()?.a;
  if (path && scale) path.style.strokeWidth = String(LINE_PX / scale);
};

export function CountryHighlight({ shape }: { shape: CountryShape | null }) {
  const [last, setLast] = useState(shape);
  const [leaving, setLeaving] = useState<CountryShape | null>(null);
  if (shape?.id !== last?.id) {
    setLast(shape);
    setLeaving(last);
  }
  const common = {
    ref: setLineWidth,
    className: "nes-country-hi",
    // Znormalizowana długość: jedna kreska obiega każdy kontur, a wyspy kończą się wcześniej.
    pathLength: 1,
    fillRule: "evenodd",
  } as const;
  return (
    <>
      {leaving && (
        <path
          key={`${leaving.id}-out`}
          {...common}
          d={leaving.d}
          data-out=""
          onAnimationEnd={() => setLeaving(null)}
        />
      )}
      {shape && <path key={shape.id} {...common} d={shape.d} />}
    </>
  );
}
