// Widget "progress-carousel" - progresywna karuzela: duże zdjęcie slajdu
// + lista przycisków z paskiem postępu (auto-play). Atomy/molekuły żyją
// w @/components/ui/progressive-carousel, tu jest tylko warstwa organizmu:
// mapowanie treści widgetu -> propsy, i18n PL/EN, tokeny dark/light, 6px.
import type { CSSProperties } from "react";
import type { WidgetContent } from "@/lib/builder/types";
import { realHref } from "@/lib/content/linkAddress";
import { safeImageUrl } from "@/lib/sanitizePure";
import { OptimizedImage } from "@/components/atoms/OptimizedImage";
import { EmptyWidgetHint } from "@/components/builder/atoms/CanvasHint";
import {
  ProgressSlider,
  SliderBtn,
  SliderBtnGroup,
  SliderContent,
  SliderWrapper,
} from "@/components/ui/progressive-carousel";
import { clampDuration, parseProgressCarouselItems } from "@/lib/builder/progressCarousel";
import { cn } from "@/lib/utils";
import { getBool, getNum, getStr, type Lang } from "./frame";
import { WidgetStyleSheet } from "./widgetStyleSheets";

const RATIO_CLASS: Record<string, string> = {
  "16/9": "aspect-[16/9]",
  "4/3": "aspect-[4/3]",
  "3/2": "aspect-[3/2]",
  "1/1": "aspect-square",
  "21/9": "aspect-[21/9]",
};

/** Lista stoi obok zdjęcia, gdy widget ma co najmniej 44rem, bez względu na szerokość ekranu. */
const SHEET = `.nes-pc{display:flex;flex-direction:column;gap:1rem}
.nes-pc--tall .nes-pc-list{grid-template-columns:repeat(auto-fit,minmax(min(100%,14rem),1fr))}
@container (min-width:44rem){
.nes-pc{flex-direction:row}
.nes-pc--tall{height:500px}
.nes-pc figure{aspect-ratio:auto}
.nes-pc .nes-pc-list{max-width:20rem;grid-template-columns:none}
}`;

export function ProgressCarouselView({
  c,
  lang,
  paused = false,
}: {
  c: WidgetContent;
  lang: Lang;
  paused?: boolean;
}) {
  const items = parseProgressCarouselItems(c, lang);
  const duration = clampDuration(getNum(c, "duration", 5000));
  const vertical = getBool(c, "vertical", false);
  const showDesc = getBool(c, "showDesc", true);
  const accent = getStr(c, "accentColor");
  const heading = getStr(c, `heading_${lang}`) || getStr(c, "heading_pl");
  const ratio = RATIO_CLASS[getStr(c, "ratio")] ?? RATIO_CLASS["16/9"];

  const style = accent ? ({ "--progress-carousel-accent": accent } as CSSProperties) : undefined;

  if (items.length === 0) return <EmptyWidgetHint reason="slidesEmpty" />;

  return (
    <div style={{ ...style, containerType: "inline-size" }} className="w-full">
      <WidgetStyleSheet name="nes-progress-carousel" css={SHEET} />
      {heading ? (
        <h2 className="mb-4 text-xl font-semibold text-foreground sm:text-2xl">{heading}</h2>
      ) : null}
      <ProgressSlider
        vertical={vertical}
        duration={duration}
        paused={paused}
        // Pierwszy slajd aktywny już w HTML-u serwera. Bez tego SSR i pierwsza
        // klatka klienta nie miały aktywnego slajdu (rejestracja idzie efektem),
        // więc obszar zdjęcia stał pusty do hydratacji.
        activeSlider={items[0].value}
        aria-label={heading || undefined}
        className={cn("nes-pc", !vertical && "nes-pc--tall")}
      >
        <SliderContent className="w-full flex-1">
          {items.map((item) => (
            <SliderWrapper key={item.value} value={item.value} className="h-full w-full">
              <figure
                className={`relative h-full w-full overflow-hidden rounded-[6px] bg-muted ${ratio}`}
              >
                {item.img ? (
                  <OptimizedImage
                    src={safeImageUrl(item.img)}
                    alt={item.title}
                    className="h-full w-full object-cover"
                  />
                ) : null}
              </figure>
            </SliderWrapper>
          ))}
        </SliderContent>

        <SliderBtnGroup className="nes-pc-list grid w-full gap-2 overflow-hidden rounded-[6px] border border-border bg-card">
          {items.map((item) => {
            const href = realHref(item.href);
            const body = (
              <>
                <p className="text-sm font-semibold text-foreground">{item.title}</p>
                {showDesc && item.desc ? (
                  <p className="mt-1 line-clamp-3 text-xs leading-relaxed text-muted-foreground">
                    {item.desc}
                  </p>
                ) : null}
              </>
            );
            return (
              <SliderBtn
                key={item.value}
                value={item.value}
                className="border-b border-border/60 p-3 last:border-b-0 hover:bg-muted/50"
              >
                {href ? (
                  <a href={href} className="block" onClick={(e) => e.stopPropagation()}>
                    {body}
                  </a>
                ) : (
                  body
                )}
              </SliderBtn>
            );
          })}
        </SliderBtnGroup>
      </ProgressSlider>
    </div>
  );
}
