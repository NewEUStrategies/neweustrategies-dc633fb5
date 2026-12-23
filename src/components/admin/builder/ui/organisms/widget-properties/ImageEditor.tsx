// Organism: edytor widgetu „Obraz": plik na tryb jasny i ciemny, opis, link, wygląd.
//
// Prezentacja obrazka (podpis, wariant, dopasowanie, proporcje) NIE jest tu
// przepisywana ręcznie: pola mieszkają w `WIDGET_SCHEMAS.image` (jedyne źródło
// prawdy dla etykiet, opcji i tłumaczeń EN) i są rysowane tą samą molekułą
// `SchemaFieldControl`, co reszta panelu.
//
// NATURALNY ROZMIAR PLIKU (`srcIntrinsic` / `srcDarkIntrinsic`, napis "WxH") to
// wartość MIERZONA, nie wpisywana: renderer dokłada z niej obrazowi bez ramki
// atrybuty `width`/`height` (Lighthouse `unsized-images`). Dlatego nie jest
// polem schematu ani wpisem `IMAGE_EDITOR_HANDLED_KEYS` - edytor pokazuje ją
// tylko jako podpowiedź pod slotem.
//
// POMIAR I ZAPIS NIE MIESZKAJĄ W EDYTORZE. Robi to hak
// `useImageIntrinsicCapture` (reguły, kiedy mierzy i kiedy zapisuje, są w jego
// nagłówku), a trzyma go panel właściwości NAD zakładkami: edytor siedzi w
// zakładce "Treść", która po PRZEJŚCIU NA INNĄ ZAKŁADKĘ jest odmontowywana, więc
// pomiar trzymany tutaj gubił wynik, gdy redaktor otworzył "Styl" albo
// "Zaawansowane", i nie ruszał po zaznaczeniu obrazu, dopóki "Treść" nie była
// widoczna. Edytor dostaje od panelu dwa zapisy idące przez pomiar (`capture`:
// zmiana pliku slotu i ustawienie, od którego zależy użycie rozmiaru) i tylko
// je wywołuje. Renderowany bez panelu (testy edytora, bramka wierności
// ustawień) uruchamia ten sam hak sam.
//
// ZNANE OGRANICZENIE (szczegóły w nagłówku haka): wynik pomiaru przepada, gdy
// redaktor ODZNACZY widget albo zaznaczy inny, zanim pomiar wróci - treść
// zostaje wtedy z nowym adresem i pustym rozmiarem (znacznik bez atrybutów, jak
// przed tą funkcją), stan naprawia kolejne zaznaczenie, a do tego czasu
// podpowiedź pod slotem mówi, że wymiary nie są zapisane. Samo przełączenie
// zakładki panelu wyniku nie gubi.
import { useQuery } from "@tanstack/react-query";
import { Sun, Moon } from "lucide-react";
import type { WidgetNode, Json } from "@/lib/builder/types";
import { WIDGET_SCHEMAS, type SchemaField } from "@/lib/builder/schemas";
import { asNum, asStr } from "@/lib/content-model/contentValue";
import {
  intrinsicSlotUse,
  type ImageFileSlot,
  type SiteLogoSettings,
} from "@/lib/admin/imageIntrinsicUse";
import { resolveSetting, siteSettingsQueryOptions } from "@/lib/useSiteSetting";
import { AlignField } from "@/components/admin/editor-panel/fields/AlignField";
import { Slider } from "@/components/ui/slider";
import { PropField } from "../../atoms";
import { ClampedNumberInput } from "../../atoms/ClampedNumberInput";
import { SchemaFieldControl } from "../../molecules/SchemaFieldControl";
import { LookSection } from "@/components/admin/editor-panel";
import { EditorParts } from "../EditorParts";
import { ImageSlot } from "./ImageSlot";
import { useImageIntrinsicCapture, type ImageIntrinsicCapture } from "./useImageIntrinsicCapture";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";

interface Props {
  c: WidgetNode["content"];
  lang: "pl" | "en";
  setContent: (k: string, v: Json) => void;
  /**
   * Zapisy idące przez pomiar rozmiaru, trzymane przez panel właściwości (żyją
   * także wtedy, gdy zakładka z edytorem jest zamknięta). Bez nich edytor
   * prowadzi pomiar sam i wtedy liczą się `widgetId` oraz `isGlobal`.
   */
  capture?: ImageIntrinsicCapture;
  /** Jak `widgetId` haka `useImageIntrinsicCapture` - tylko dla edytora bez `capture`. */
  widgetId?: string;
  /** Jak `isGlobal` haka `useImageIntrinsicCapture` - tylko dla edytora bez `capture`. */
  isGlobal?: boolean;
}

/** `"1200x675"` -> `"1200 × 675 px"` (podpowiedź pod slotem, bez tłumaczenia). */
const sizeHint = (size: string) => `${size.replace("x", " × ")} px`;

const schemaFields = (...keys: string[]): readonly SchemaField[] =>
  keys.flatMap((key) => WIDGET_SCHEMAS.image?.filter((field) => field.key === key) ?? []);

/**
 * Wybór logo witryny stoi PRZED slotami plików, bo ma pierwszeństwo: własny
 * obraz pokazuje się wtedy tylko, gdy witryna nie ma logo.
 */
const SITE_LOGO_FIELDS = schemaFields("useSiteLogo");
const TEXT_FIELDS = schemaFields("alt", "caption");
const LOOK_FIELDS = schemaFields("variant", "objectFit", "ratio");
const SIDES = ["left", "center", "right"] as const;

/**
 * Klucze treści, które ImageEditor obsługuje SAM. Panel (`WidgetProperties`)
 * używa tego zbioru, żeby dorenderować pola schematu spoza listy zamiast je
 * po cichu zjeść - patrz `CUSTOM_EDITOR_HANDLED_KEYS`.
 */
export const IMAGE_EDITOR_HANDLED_KEYS: ReadonlySet<string> = new Set<string>([
  "src",
  "srcDark",
  "widthPx",
  "maxWidthPx",
  "heightPx",
  "align",
  "href",
  ...[...SITE_LOGO_FIELDS, ...TEXT_FIELDS, ...LOOK_FIELDS].map((field) => field.key),
]);

export function ImageEditor({ c, lang, setContent, capture, widgetId, isGlobal }: Props) {
  const { t } = useTranslation();
  const text = (key: string) => t(`builder.imageEditor.${key}`);

  // Logo motywu z TEGO SAMEGO cache'u ustawień, z którego rysuje podgląd na
  // kanwie (bez własnego pobrania): od niego zależy, czy renderer narysuje
  // własny plik widgetu, czyli czy podpowiedź o braku wymiarów ma sens.
  const { data: siteSettings } = useQuery({ ...siteSettingsQueryOptions, enabled: false });
  const siteLogo = resolveSetting<{ logo?: SiteLogoSettings }>(
    siteSettings,
    "theme_options",
    {},
  ).logo;

  // Pomiar trzyma panel (`capture`); edytor bez panelu uruchamia hak sam.
  const ownCapture = useImageIntrinsicCapture({
    enabled: !capture,
    c,
    setContent,
    widgetId,
    isGlobal,
  });
  const { changeSlot, setRenderOption } = capture ?? ownCapture;

  // Podpowiedź pod slotem: zapisany rozmiar albo - gdy renderer by go użył, a w
  // treści go nie ma - informacja, że wymiary nie są zapisane: pomiar trwa, nie
  // udał się, plik nie ma własnej proporcji (SVG) albo wynik przepadł (patrz
  // "ZNANE OGRANICZENIE" w nagłówku). Slot, którego rozmiaru renderer nie użyje,
  // zostaje bez tej informacji - tam brak wymiarów niczego nie zmienia.
  const usedNow = intrinsicSlotUse((key) => c[key], siteLogo);
  const sizeNote = (slot: ImageFileSlot): string => {
    const stored = asStr(c[`${slot}Intrinsic`]);
    return stored ? sizeHint(stored) : usedNow[slot] ? text("sizeNotStored") : "";
  };
  const darkSizeNote = sizeNote("srcDark");

  const fields = (list: readonly SchemaField[]) =>
    list.map((field) => (
      <SchemaFieldControl
        key={field.key}
        field={field}
        lang={lang}
        content={c}
        setContent={setRenderOption}
      />
    ));
  const pixels = (key: "widthPx" | "heightPx") => ({
    value: asNum(c[key], 0),
    onChange: (next: number) => setContent(key, next),
  });

  return (
    <EditorParts
      look={
        <LookSection>
          {" "}
          <SizeField
            label={text("width")}
            hint={text("widthHint")}
            max={1200}
            step={10}
            {...pixels("widthPx")}
          />
          <PropField label={text("maxWidth")} inline>
            <ClampedNumberInput
              value={asNum(c.maxWidthPx, 0) || undefined}
              min={0}
              allowEmpty
              placeholder={text("maxWidthPh")}
              onCommit={(next) => setContent("maxWidthPx", next ?? 0)}
              className="w-24"
            />
          </PropField>
          <SizeField
            label={text("height")}
            hint={text("heightHint")}
            max={400}
            step={2}
            {...pixels("heightPx")}
          />
          <AlignField
            label={text("align")}
            value={asStr(c.align) || "center"}
            options={SIDES}
            onChange={(side) => setContent("align", side)}
          />
          {fields(LOOK_FIELDS)}
        </LookSection>
      }
    >
      {fields(SITE_LOGO_FIELDS)}
      <ImageSlot
        label={text("slotLight")}
        icon={<Sun aria-hidden className="h-3.5 w-3.5" />}
        value={asStr(c.src)}
        onChange={(url) => changeSlot("src", url)}
        hint={sizeNote("src") || undefined}
        backdrop="light"
      />
      <ImageSlot
        label={text("slotDark")}
        icon={<Moon aria-hidden className="h-3.5 w-3.5" />}
        value={asStr(c.srcDark)}
        onChange={(url) => changeSlot("srcDark", url)}
        hint={[text("slotDarkHint"), darkSizeNote].filter(Boolean).join(" ")}
        backdrop="dark"
      />
      {fields(TEXT_FIELDS)}
      <SchemaFieldControl
        field={{ key: "href", type: "url", label: text("link") }}
        lang={lang}
        content={c}
        setContent={setContent}
      />
    </EditorParts>
  );
}

/** Wymiar w pikselach: suwak do szybkiego ustawienia, pole do dokładnej liczby. */
function SizeField({
  label,
  hint,
  value,
  max,
  step,
  onChange,
}: {
  label: string;
  hint: string;
  value: number;
  max: number;
  step: number;
  onChange: (next: number) => void;
}) {
  return (
    <PropField label={label} hint={hint}>
      <div className="flex items-center gap-3">
        <Slider
          min={0}
          max={max}
          step={step}
          value={[value]}
          onValueChange={([next = 0]) => onChange(next)}
          className="min-w-0 flex-1"
        />
        <ClampedNumberInput
          value={value || undefined}
          min={0}
          allowEmpty
          placeholder="auto"
          onCommit={(next) => onChange(next ?? 0)}
          className="w-20"
        />
      </div>
    </PropField>
  );
}
