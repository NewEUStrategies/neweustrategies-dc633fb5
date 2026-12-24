// Przypisy w widgecie tekstowym na kanwie: zapisane na stałe przy migracji
// i dopisane później jako `[fn]` mają osobne numery, a każdy ma swój dymek.
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { processArticleHtml } from "@/lib/builder/migrate/htmlToBuilder";
import { RichHtmlContent } from "../RichHtmlContent";

const SAVED = processArticleHtml("<p>Teza[fn]Stara[/fn] i[fn]Starsza[/fn].</p>", "pl");
const NEW = "<p>Dopisek[fn]Nowa[/fn].</p>";

/** Numer i treść dymka po najechaniu na kolejne odsyłacze w tekście. */
function notes(): (string | null)[] {
  return Array.from(document.querySelectorAll("sup a"), (marker) => {
    fireEvent.mouseEnter(marker);
    return screen.getByRole("tooltip").textContent;
  });
}

afterEach(cleanup);

describe("RichHtmlContent - zapisane i dopisane przypisy", () => {
  it("scala je w jedną numerację, bez drugiej listy w treści", () => {
    render(<RichHtmlContent html={SAVED + NEW} />);
    expect(notes()).toEqual(["[1]Stara", "[2]Starsza", "[3]Nowa"]);
    expect(document.querySelector("[data-footnotes-list]")).toBeNull();
  });

  it("zostawia dymki listy zmienionej ręcznie i dodaje dymek nowego przypisu", () => {
    const edited = SAVED.replace("</ol>", '<li id="fn-9">Dopisane ręcznie</li></ol>');
    render(<RichHtmlContent html={edited + NEW} />);
    expect(notes()).toEqual(["[1]Stara", "[2]Starsza", "[10]Nowa"]);
    expect(document.querySelector("[data-footnotes-list]")).not.toBeNull();
  });
});
