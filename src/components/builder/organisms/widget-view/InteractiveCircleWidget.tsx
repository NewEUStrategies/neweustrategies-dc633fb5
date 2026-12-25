// Widget "Interaktywne koło" - do 8 pozycji rozłożonych na okręgu (semi lub
// full). Hover / klik / autoplay przenosi treść (tytuł + opis) do środka.
// Ikony są rozwiązywane przez DynamicIcon (kebab-case z pickera oraz
// PascalCase z legacy defaults), a wszystkie opcje edytora (rozmiary, kolory,
// animacja, autoplay, skala aktywnej pozycji) są w pełni zsynchronizowane
// z rendererem - zmiana w panelu widoczna jest natychmiast w podglądzie.
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
} from "react";
import { BRAND, BRAND_INK, inkOn } from "@/lib/a11y/contrast";
import { isBlankHtml } from "@/lib/blocks/inlineHtml";
import type { WidgetNode, WidgetContent } from "@/lib/builder/types";
import { cn } from "@/lib/utils";
import { realHref } from "@/lib/content/linkAddress";
import { DynamicIcon } from "@/lib/icons/DynamicIcon";
import { prefersReducedMotion } from "@/lib/a11y/reducedMotion";
import { useMotionGate } from "@/lib/performance/motionGate";
import { softHyphens } from "@/lib/text/softHyphens";
import { getStr, getNum, type Lang } from "./frame";
import { RichText } from "./RichText";
import { WidgetStyleSheet } from "./widgetStyleSheets";

type Item = {
  icon?: string;
  label_pl?: string;
  label_en?: string;
  title_pl?: string;
  title_en?: string;
  desc_pl?: string;
  desc_en?: string;
  href?: string;
};

function itemsOf(c: WidgetContent): Item[] {
  const raw = (c as Record<string, unknown>).items;
  if (!Array.isArray(raw)) return [];
  return raw.filter((x): x is Item => typeof x === "object" && x !== null && !Array.isArray(x));
}

function loc(v: Record<string, unknown>, key: string, lang: Lang): string {
  const primary = v[`${key}_${lang}`];
  const fallback = v[`${key}_pl`] ?? v[`${key}_en`] ?? v[key];
  const val = typeof primary === "string" && primary ? primary : fallback;
  return typeof val === "string" ? val : "";
}

type Layout = "semi" | "full";

/** Środek kółka w promieniach łuku: `x` w prawo, `y` w górę od linii podstawy. */
interface Point {
  readonly x: number;
  readonly y: number;
}

const gap = (a: Point, b: Point, tall: number) => Math.hypot(a.x - b.x, (a.y - b.y) * tall);

/**
 * Środki N kółek w RÓWNYCH odstępach. Pełne koło dzieli się na równe kąty; półokrąg
 * bywa wyższy niż szeroki (`tall`), a wtedy równe kąty dawały nierówne przerwy, więc
 * kąty przesuwają się, aż odległości sąsiadów się zrównają.
 */
function arcPoints(count: number, layout: Layout, tall: number): Point[] {
  if (layout === "full") {
    return Array.from({ length: count }, (_, i) => {
      const angle = (i / count) * 2 * Math.PI;
      return { x: Math.sin(angle), y: Math.cos(angle) };
    });
  }
  if (count === 1) return [{ x: 0, y: 1 }];
  const at = (angle: number): Point => ({ x: -Math.cos(angle), y: Math.sin(angle) });
  let angles = Array.from({ length: count }, (_, i) => (i / (count - 1)) * Math.PI);
  for (let round = 0; round < 12; round++) {
    const walked = [0];
    for (let i = 1; i < count; i++) {
      walked.push(walked[i - 1] + gap(at(angles[i - 1]), at(angles[i]), tall));
    }
    angles = angles.map((angle, i) => {
      const target = (walked[count - 1] * i) / (count - 1);
      const next = walked.findIndex((distance) => distance >= target - 1e-9);
      if (next < 1) return angle;
      const part = (target - walked[next - 1]) / (walked[next] - walked[next - 1]);
      return angles[next - 1] + part * (angles[next] - angles[next - 1]);
    });
  }
  return angles.map(at);
}

/** Przerwa między powiększonym kółkiem a sąsiadem, jako część średnicy kółka. */
const SPACING = 0.16;

/**
 * Średnica kółka jako część połowy szerokości widgetu: największa, przy której także
 * powiększona aktywna pozycja zostawia przerwę do sąsiadów, a w środku jest miejsce na tytuł.
 */
function bubbleShare(points: Point[], tall: number, scale: number): number {
  const chord = Math.min(2, ...points.slice(1).map((point, i) => gap(points[i], point, tall)));
  return Math.min(chord / ((1 + scale) / 2 + SPACING + (chord * scale) / 2), 0.6 / scale);
}

const plainText = (html: string) => html.replace(/<[^>]*>/g, " ").trim();

/** Czy tytuł z opisem zmieści się w środku pełnego koła; szacunek po liczbie znaków. */
function fitsInRing(
  title: string,
  desc: string,
  circle: { size: number; itemSize: number; share: number; scale: number },
): boolean {
  const half = Math.min(circle.size, 600) / 2 - 8;
  const bubble = Math.min(circle.itemSize, half * circle.share);
  const free = half - (bubble * circle.scale) / 2 - bubble / 2 - 8;
  const width = Math.min(304, free * 1.5);
  const height = 2 * Math.sqrt(free ** 2 - (width / 2) ** 2);
  const lines = (length: number, letter: number) => Math.ceil((length * letter) / width);
  return lines(title.length, 10) * 26 + lines(plainText(desc).length, 7) * 22 + 8 <= height;
}

/** Poniżej tej szerokości (26rem) półokrąg z wieloma pozycjami wydłuża się w górę. */
const NARROW = 416;

/**
 * Wszystkie miary wynikają z szerokości widgetu, więc serwer i przeglądarka rysują to samo.
 * `--w` szerokość, `--d` średnica kółka, `--m` odległość skrajnych środków od brzegu
 * (z powiększeniem i cieniem), `--a` i `--b` promienie łuku, `--inner` miejsce na tytuł
 * w środku. Kółko jest osobnym kontenerem, więc ikona i podpis liczą się z jego średnicy.
 */
const CIRCLE_CSS = `
.nes-circle{--share:var(--share-w);--tall:var(--tall-w);--arcs:1;
--w:min(100cqi,var(--size));
--d:min(var(--item),(var(--w)/2 - 8px)*var(--share));
--m:calc(var(--d)*var(--scale)/2 + 8px);
--a:calc(var(--w)/2 - var(--m));
--b:calc(var(--a)*var(--tall));
--inner:min(19rem,var(--a)*2 - var(--d)*var(--scale) - 24px);
position:relative;display:grid;justify-items:center;width:var(--w);
grid-template:calc(var(--b)*var(--arcs) + var(--m)*2) auto auto/100%}
.nes-circle[data-arc=full]{--arcs:2;--inner:min(19rem,(var(--a) - var(--d)/2 - 8px)*1.5)}
.nes-circle-ring{position:absolute;left:var(--m);top:var(--m);width:calc(var(--a)*2);height:calc(var(--b)*var(--arcs));overflow:visible}
.nes-circle-item{--x:var(--xw);--y:var(--yw);position:absolute;left:calc(50% + var(--a)*var(--x));top:calc(var(--m) + var(--b)*(1 - var(--y)));width:var(--d)}
.nes-circle-item:focus-visible{outline:2px solid var(--primary);outline-offset:3px}
@container (max-width:26rem){
.nes-circle{--share:var(--share-n);--tall:var(--tall-n)}
.nes-circle-item{--x:var(--xn);--y:var(--yn)}}
.nes-circle-face{position:absolute;inset:0;container:nes-circle-face/inline-size;display:grid;place-content:center;justify-items:center;padding-bottom:5%}
.nes-circle-icon{width:46cqi}
.nes-circle-label{display:none;max-width:76cqi;margin-top:2cqi;overflow:hidden;font-size:max(10px,min(15.5cqi,var(--td-meta-size,var(--fs-small,13px))));line-height:1.14;text-wrap:balance;overflow-wrap:anywhere;-webkit-box-orient:vertical;-webkit-line-clamp:2}
@container nes-circle-face (min-width:54px){
.nes-circle-icon{width:30cqi}
.nes-circle-label{display:-webkit-box}
[data-lines="2"] .nes-circle-icon{width:26cqi}
[data-lines="2"] .nes-circle-label{margin-top:1.5cqi;font-size:max(10px,min(14cqi,var(--td-meta-size,var(--fs-small,13px))))}}
.nes-circle-text{display:contents}
.nes-circle-titles,.nes-circle-descs{display:grid;grid-template-columns:100%;width:100%}
.nes-circle-titles>*,.nes-circle-descs>*{grid-area:1/1}
.nes-circle-text>*>*{transition:opacity 260ms ease}
.nes-circle-titles{grid-area:1/1;align-self:center;align-items:center;width:var(--inner);text-wrap:balance}
.nes-circle-titles span{font-size:max(min(1em,13px),min(1em,var(--inner)/var(--word)))}
.nes-circle[data-arc=semi] .nes-circle-titles{padding-top:calc(var(--m) + var(--d)/2)}
.nes-circle[data-title=below] .nes-circle-titles{grid-row:2;width:100%;padding-top:0}
.nes-circle[data-title=below] .nes-circle-titles span{font-size:1em}
.nes-circle-descs{grid-row:3}
@container (max-width:26rem){
.nes-circle[data-title=narrow] .nes-circle-titles{grid-row:2;width:100%;padding-top:0}
.nes-circle[data-title=narrow] .nes-circle-titles span{font-size:1em}}
@container (max-width:15rem){
.nes-circle[data-arc] .nes-circle-titles{grid-row:2;width:100%;padding-top:0}
.nes-circle[data-arc] .nes-circle-titles span{font-size:1em}}
@container (min-width:26rem){
.nes-circle[data-text=inside] .nes-circle-text{grid-area:1/1/4/2;display:block;width:var(--inner)}
.nes-circle[data-arc=semi][data-text=inside] .nes-circle-text{align-self:start;margin-top:calc(var(--m) + var(--b)*(1 - var(--rise)) + var(--d)/2 + 8px)}
.nes-circle[data-arc=full][data-text=inside] .nes-circle-text{grid-row:1;align-self:center}
.nes-circle[data-text=inside] .nes-circle-titles{align-items:end;width:100%;padding-top:0}}
`;

type AnimationMode = "none" | "rotate" | "pulse";

export function InteractiveCircleWidget({ node, lang }: { node: WidgetNode; lang: Lang }) {
  const c = (node.content ?? {}) as WidgetContent;
  const cRaw = c as unknown as Record<string, unknown>;
  const items = itemsOf(c).slice(0, 8);

  const layout: "semi" | "full" = getStr(c, "layout") === "full" ? "full" : "semi";
  const trigger: "hover" | "click" = getStr(c, "trigger") === "click" ? "click" : "hover";
  const size = Math.max(280, Math.min(900, getNum(c, "size", 480)));
  const itemSize = Math.max(40, Math.min(140, getNum(c, "itemSize", 72)));
  const circleThickness = Math.max(1, Math.min(8, getNum(c, "circleThickness", 2)));
  const activeScale = Math.max(1, Math.min(1.6, getNum(c, "activeScale", 1.15)));
  const animation = ((): AnimationMode => {
    const v = getStr(c, "animation");
    return v === "rotate" || v === "pulse" ? v : "none";
  })();
  const autoplay = getStr(c, "autoplay") === "on";
  const intervalMs = Math.max(1500, Math.min(15000, getNum(c, "intervalMs", 4000)));

  const circleColor = getStr(c, "circleColor");
  const itemBg = getStr(c, "itemBg");
  const itemColor = getStr(c, "itemColor");
  const activeBg = getStr(c, "activeBg");
  const activeColor = getStr(c, "activeColor");

  const title = loc(cRaw, "title", lang);
  const desc = loc(cRaw, "desc", lang);

  const [active, setActive] = useState(0);
  useEffect(() => {
    // Reset gdy zmniejszy się liczba pozycji poniżej aktualnego indeksu.
    if (active > items.length - 1) setActive(0);
  }, [items.length, active]);

  // Autoplay - zatrzymuje się na hover/focus by nie walczyć z użytkownikiem.
  // Bramka ruchu (P3.5): automat i nieskończone animacje koła (obrót, puls,
  // „ping" aktywnej pozycji, oznaczone `data-motion-loop`) ruszają dopiero po
  // pierwszej interakcji albo w punkcie ciszy; pierwszy przeskok = otwarcie +
  // pełny interwał. `prefers-reduced-motion`: bez automatu.
  const pausedRef = useRef(false);
  const autoplayWanted = autoplay && items.length > 1;
  const motion = useMotionGate(autoplayWanted || animation !== "none");
  useEffect(() => {
    if (!autoplayWanted || !motion || prefersReducedMotion()) return;
    const id = window.setInterval(() => {
      if (pausedRef.current) return;
      setActive((i) => (i + 1) % items.length);
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [autoplayWanted, motion, intervalMs, items.length]);

  // Pozycja aktywna w chwili wciśnięcia: stuknięcie udaje potem najechanie i fokus,
  // które same wybierają, więc przy kliknięciu nie wiadomo już, co było widać wcześniej.
  const activeAtPress = useRef<number | null>(null);

  const narrowTall = layout === "semi" ? (items.length > 5 ? 1.5 : items.length > 4 ? 1.2 : 1) : 1;
  const wideTall = size < NARROW ? narrowTall : 1;
  const [wide, narrow] = useMemo(
    () => [arcPoints(items.length, layout, wideTall), arcPoints(items.length, layout, narrowTall)],
    [items.length, layout, wideTall, narrowTall],
  );
  const share = bubbleShare(wide, wideTall, activeScale);

  // UWAGA na pozorna "poprawke": `title` / `desc` renderuja sie juz wyzej jako
  // naglowek i wstep NAD kolem (bezwarunkowo). Uzycie ich dodatkowo jako
  // fallbacku srodka pokazywaloby ten sam tekst dwa razy na jednym ekranie.
  // Srodek pokazuje wiec tresc aktywnej pozycji, a tresc widgetu tylko wtedy,
  // gdy nie ma zadnej pozycji (stan pusty).
  const labels = items.map((item, i) => loc(item, "label", lang) || `#${i + 1}`);
  const titles = items.length ? items.map((item) => loc(item, "title", lang)) : [title];
  const descs = (items.length ? items.map((item) => loc(item, "desc", lang)) : [desc]).map(
    (html) => (isBlankHtml(html) ? "" : html),
  );
  const current = items[active] ? active : 0;
  // Podpis dłuższy niż dziewięć znaków zajmuje dwa wiersze: ikona i litery ustępują mu miejsca.
  const labelLines = labels.some((label) => label.length > 9) ? 2 : 1;

  // Tytuł stoi w środku łuku i maleje tak, by najdłuższe słowo zmieściło się w wierszu.
  // Dłuższy schodzi pod łuk: na każdej szerokości albo tylko w wąskiej kolumnie.
  const longestWord = Math.max(
    1,
    ...titles
      .join(" ")
      .split(/\s+/)
      .map((word) => word.length),
  );
  const longestTitle = Math.max(...titles.map((text) => text.length));
  const longTitle = longestTitle > (layout === "full" ? 24 : 48);
  const crowded = longestTitle > 30 || longestWord > (narrowTall > 1.2 ? 14 : 12);
  const titleBelow = longTitle || (crowded && size < NARROW);

  // Opis stoi w środku, jeśli się tam mieści; w wąskiej kolumnie zawsze pod łukiem.
  const inside =
    size >= NARROW &&
    (longTitle || descs.some(Boolean)) &&
    (layout === "semi" ||
      titles.every((text, i) =>
        fitsInRing(text, descs[i], { size, itemSize, share, scale: activeScale }),
      ));

  const arcCls =
    animation === "rotate" && layout === "full"
      ? "animate-[spin_18s_linear_infinite] origin-center"
      : animation === "pulse"
        ? "animate-pulse"
        : "";

  return (
    <div
      className="@container w-full flex flex-col items-center text-center"
      onMouseEnter={() => (pausedRef.current = true)}
      onMouseLeave={() => (pausedRef.current = false)}
      onFocusCapture={() => (pausedRef.current = true)}
      onBlurCapture={() => (pausedRef.current = false)}
    >
      {title && <h3 className="font-display mb-2 mt-0 text-foreground">{title}</h3>}
      {desc && <RichText html={desc} className="cms-post-excerpt max-w-2xl mx-auto mb-6" />}

      <WidgetStyleSheet name="nes-circle" css={CIRCLE_CSS} />
      <div
        className="nes-circle"
        data-arc={layout}
        data-lines={labelLines}
        data-title={titleBelow ? "below" : crowded ? "narrow" : undefined}
        data-text={inside ? "inside" : undefined}
        style={
          {
            "--size": `${size}px`,
            "--item": `${itemSize}px`,
            "--scale": activeScale,
            "--share-w": share.toFixed(3),
            "--share-n": bubbleShare(narrow, narrowTall, activeScale).toFixed(3),
            "--tall-w": wideTall,
            "--tall-n": narrowTall,
            "--rise": (items.length > 2 ? Math.min(wide[1].y, 0.66) : 0.66).toFixed(3),
            "--word": (longestWord * 0.58).toFixed(2),
          } as CSSProperties
        }
      >
        {/* `h-full` w klasie wyłącza regułę treści, która zeruje wysokość każdego SVG. */}
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className={cn("nes-circle-ring h-full pointer-events-none", arcCls)}
          data-motion-loop={arcCls ? "" : undefined}
          aria-hidden
        >
          {layout === "full" ? (
            // Obrót jednolitego okręgu byłby niewidoczny, dlatego obracany jest przerywany.
            <circle
              cx="50"
              cy="50"
              r="50"
              fill="none"
              stroke={circleColor || "var(--border)"}
              strokeWidth={circleThickness}
              strokeDasharray={animation === "rotate" ? "12 10" : undefined}
              vectorEffect="non-scaling-stroke"
            />
          ) : (
            <path
              d="M 0 100 A 50 100 0 0 1 100 100"
              fill="none"
              stroke={circleColor || "var(--border)"}
              strokeWidth={circleThickness}
              vectorEffect="non-scaling-stroke"
            />
          )}
        </svg>

        {items.map((it, i) => {
          const isActive = i === current;
          const label = labels[i];

          const bg = isActive ? activeBg || "var(--primary)" : itemBg || "var(--card)";
          // Bez wybranego koloru ikona i podpis same dobierają się do własnego tła.
          const fg = isActive
            ? activeColor || inkOn(activeBg, BRAND_INK) || "var(--primary-foreground)"
            : itemColor || inkOn(itemBg, BRAND) || "var(--primary)";

          const glow = activeBg || "var(--primary)";
          const btnStyle = {
            "--xw": wide[i].x.toFixed(3),
            "--yw": wide[i].y.toFixed(3),
            "--xn": narrow[i].x.toFixed(3),
            "--yn": narrow[i].y.toFixed(3),
            minHeight: 0,
            aspectRatio: "1",
            background: bg,
            color: fg,
            borderColor: circleColor || (isActive ? "transparent" : "var(--border)"),
            transform: `translate(-50%, -50%) scale(${isActive ? activeScale : 1})`,
            transition:
              "transform 300ms cubic-bezier(.2,.8,.2,1), background-color 220ms ease, color 220ms ease, box-shadow 220ms ease",
            boxShadow: isActive
              ? `0 4px 10px -5px color-mix(in oklab, ${glow} 60%, transparent), 0 0 0 4px color-mix(in oklab, ${glow} 18%, transparent)`
              : "0 1px 2px rgba(0,0,0,.06)",
            zIndex: isActive ? 2 : 1,
          } as CSSProperties;

          const handleActivate = () => setActive(i);
          // Odnośnik z tytułem lub opisem otwiera się dopiero, gdy jego treść stoi już
          // w środku; pierwsze kliknięcie tylko ją pokazuje. Enter (`detail` 0) i czytnik
          // ekranu klikają bez wciśnięcia.
          const handleClick = (e: MouseEvent) => {
            const before = (e.detail ? activeAtPress.current : null) ?? current;
            activeAtPress.current = null;
            const hasText = titles[i] || descs[i];
            const newTab = e.ctrlKey || e.metaKey || e.shiftKey;
            if (before !== i && hasText && !newTab) e.preventDefault();
            handleActivate();
          };
          const common = {
            style: btnStyle,
            "data-icon-inherit": "",
            "data-own-surface": "",
            className: "nes-circle-item rounded-full border",
            onPointerDown: () => (activeAtPress.current = current),
            onClick: handleClick,
            "aria-label": label,
            ...(trigger === "hover"
              ? { onMouseEnter: handleActivate, onFocus: handleActivate }
              : {}),
          };

          const inner = (
            <>
              {animation === "pulse" && isActive && (
                <span
                  aria-hidden
                  data-motion-loop=""
                  className="absolute inset-0 rounded-full animate-ping"
                  style={{ background: glow, opacity: 0.35 }}
                />
              )}
              <span className="nes-circle-face">
                <DynamicIcon
                  name={it.icon || "star"}
                  size={Math.round(itemSize * 0.28)}
                  className="nes-circle-icon"
                  aria-hidden
                />
                {/* Kółko węższe niż podpis pokazuje samą ikonę; nazwę aktywnej ma środek. */}
                <span className="nes-circle-label" style={{ color: fg }}>
                  {softHyphens(label)}
                </span>
              </span>
            </>
          );

          // Fallback "" (nie "#"): niebezpieczny adres zostawia przycisk wyboru
          // zamiast martwego odnośnika na górę strony.
          const href = realHref(it.href);
          return href ? (
            <a key={i} href={href} {...common} aria-current={isActive || undefined}>
              {inner}
            </a>
          ) : (
            <button key={i} type="button" {...common} aria-pressed={isActive}>
              {inner}
            </button>
          );
        })}

        <div className="nes-circle-text">
          {titles.some(Boolean) && (
            <div className="nes-circle-titles" data-toc-skip="">
              {titles.map((text, i) => (
                <PanelText key={i} shown={i === current}>
                  {text && (
                    <h4 className="font-display text-foreground m-0">
                      <span>{text}</span>
                    </h4>
                  )}
                </PanelText>
              ))}
            </div>
          )}
          {descs.some(Boolean) && (
            <div className="nes-circle-descs">
              {descs.map((html, i) => (
                <PanelText key={i} shown={i === current}>
                  {html && <RichText html={html} className="cms-post-excerpt mt-2 mb-0" />}
                </PanelText>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Treści wszystkich pozycji leżą w jednej komórce i trzymają wysokość najdłuższej,
 * więc wskazanie innego kółka nie przesuwa strony.
 */
function PanelText({ shown, children }: { shown: boolean; children: ReactNode }) {
  return <div style={shown ? undefined : { visibility: "hidden", opacity: 0 }}>{children}</div>;
}
