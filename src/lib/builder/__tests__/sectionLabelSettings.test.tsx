// Panel etykiety sekcji pokazuje przy każdym wariancie DOKŁADNIE te ustawienia,
// które ten wariant rysuje. Test zmienia każde z nich po kolei i porównuje HTML.
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { DEFAULT_LABEL_VARIANT, SECTION_LABEL_SCHEMA } from "../headingSchemas";
import {
  SECTION_LABEL_VARIANTS,
  SectionLabelRender,
  readSectionLabelProps,
} from "../sectionLabelVariants";
import type { WidgetContent } from "../types";

const START: WidgetContent = {
  label_pl: "Etykieta",
  action_pl: "więcej",
  href: "/raporty",
  category_pl: "Analizy",
  indexNumber: "07",
};

/** Zmieniona wartość każdego ustawienia; linia ma inną domyślną w wariancie domyślnym. */
const CHANGED = (variant: string): WidgetContent => ({
  label: "Inna",
  action: "inne",
  href: "/inne",
  category: "Raport",
  indexNumber: "99",
  showAction: false,
  arrow: "chevron",
  showRule: variant === DEFAULT_LABEL_VARIANT,
  gapX: "33px",
  gapY: "33px",
  titleFont: "mono",
  numberFont: "mono",
  categoryFont: "mono",
  labelSize: "77px",
  actionSize: "77px",
  numberSize: "77px",
  categorySize: "77px",
  labelColor: "#123456",
  actionColor: "#123456",
  accentColor: "#123456",
});

/** HTML niesie tu wybrany rozmiar, ale przypina go arkusz (`!important`). */
const pinned = (variant: string, key: string): boolean =>
  variant === "kinetic-signal-notch" && key === "actionSize";

const html = (content: WidgetContent) =>
  renderToStaticMarkup(<SectionLabelRender {...readSectionLabelProps(content, "pl")} />);

describe("ustawienia etykiety sekcji zależą od wariantu", () => {
  // Wariant wybiera kafelki, a akcent trybu ciemnego widać tylko w tym trybie.
  const fields = SECTION_LABEL_SCHEMA.filter(
    ({ key }) => key !== "variant" && key !== "accentColorDark",
  );

  it.each(SECTION_LABEL_VARIANTS.map(({ value }) => value))("%s", (variant) => {
    const start = { ...START, variant };
    const changed = CHANGED(variant);
    const drawn = fields.filter(({ key, type }) => {
      if (pinned(variant, key)) return false;
      const stored = type === "i18nText" ? `${key}_pl` : key;
      return html({ ...start, [stored]: changed[key] }) !== html(start);
    });
    const offered = fields.filter((field) => !field.visibleWhen || field.visibleWhen(start));
    expect(offered.map(({ key }) => key)).toEqual(drawn.map(({ key }) => key));
  });
});
