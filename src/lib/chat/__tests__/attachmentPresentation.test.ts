// Reguły prezentacji plików: macierz typów MIME, miejsce na zdjęcie w dymku
// i arytmetyka podglądu na cały ekran.
import { describe, expect, it } from "vitest";
import {
  DOUBLE_TAP_ZOOM,
  FITTED_VIEW,
  LIGHTBOX_MAX_ZOOM,
  LIGHTBOX_MIN_ZOOM,
  LIGHTBOX_ZOOM_STEP,
  albumTiles,
  clampLightboxIndex,
  clampZoom,
  fileIconKind,
  keepInSight,
  lightboxKeyIntent,
  nextRotation,
  photoBox,
  shouldZoomOnWheel,
  swipeDirection,
  wheelZoomDelta,
  wrapLightboxIndex,
  zoomAround,
  zoomBy,
} from "../attachmentPresentation";

describe("fileIconKind - macierz typów MIME", () => {
  it("arkusze rozpoznaje we WSZYSTKICH trzech rodzinach formatów", () => {
    for (const mime of [
      "application/vnd.ms-excel",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "application/vnd.oasis.opendocument.spreadsheet",
      "text/csv",
    ]) {
      expect(fileIconKind(mime)).toBe("spreadsheet");
    }
  });

  it("prezentacje rozpoznaje w obu rodzinach", () => {
    for (const mime of [
      "application/vnd.ms-powerpoint",
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      "application/vnd.oasis.opendocument.presentation",
    ]) {
      expect(fileIconKind(mime)).toBe("presentation");
    }
  });

  it("dokumenty tekstowe i PDF to jedna rodzina", () => {
    for (const mime of [
      "application/pdf",
      "text/plain",
      "text/markdown",
      "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/vnd.oasis.opendocument.text",
      "application/rtf",
    ]) {
      expect(fileIconKind(mime)).toBe("document");
    }
  });

  it("BRAK typu MIME to ikona ogólna, nie „dokument”", () => {
    // Wiersz bez `attachment_mime` powstaje przy starszych wiadomościach
    // i przy przekazywaniu - ikona ma wtedy nie udawać wiedzy.
    expect(fileIconKind(null)).toBe("generic");
    expect(fileIconKind("")).toBe("generic");
  });

  it("nieznany typ trafia do dokumentów, a nie wywraca renderu", () => {
    expect(fileIconKind("application/x-nowy-format")).toBe("document");
  });

  it("arkusz WYGRYWA z prezentacją, gdy oba podciągi wystąpią", () => {
    // Kolejność warunków jest kontraktem: jeden plik nie może mieć dwóch ikon.
    expect(fileIconKind("application/vnd.spreadsheet-presentation")).toBe("spreadsheet");
  });
});

describe("zdjęcia w dymku", () => {
  it("miejsce trzyma proporcje i mieści się w dymku", () => {
    expect(photoBox({ width: 2048, height: 1536 })).toEqual({ width: 256, height: 192 });
    expect(photoBox({ width: 1536, height: 2048 })).toEqual({ width: 240, height: 320 });
    expect(photoBox({ width: 120, height: 100 })).toEqual({ width: 120, height: 100 });
  });

  it("skrajne albo nieznane wymiary nie dają paska, którego nie da się dotknąć", () => {
    expect(photoBox({ width: 4000, height: 40 })).toEqual({ width: 256, height: 96 });
    expect(photoBox({ width: 1, height: 1 })).toEqual({ width: 96, height: 96 });
    expect(photoBox({})).toEqual({ width: 220, height: 220 });
  });

  it("album pokazuje cztery kafelki, a resztę liczy", () => {
    expect([2, 4, 5, 30].map(albumTiles)).toEqual([
      { shown: 2, rest: 0 },
      { shown: 4, rest: 0 },
      { shown: 4, rest: 1 },
      { shown: 4, rest: 26 },
    ]);
  });
});

describe("gesty na zdjęciu", () => {
  it("powiększenie zostawia pod palcem to, co pod nim było", () => {
    const view = zoomAround(FITTED_VIEW, DOUBLE_TAP_ZOOM, { x: 100, y: -40 });
    expect(view).toEqual({ zoom: 2.5, rotation: 0, x: -150, y: 60 });
    // Punkt zdjęcia pod palcem: (palec - przesunięcie) / powiększenie.
    expect((100 - view.x) / view.zoom).toBe(100);
    expect((-40 - view.y) / view.zoom).toBe(-40);
  });

  it("szczypanie z jednoczesnym przesunięciem palców niesie zdjęcie ze sobą", () => {
    const from = { x: 0, y: 0 };
    expect(zoomAround(FITTED_VIEW, 2, from, { x: 30, y: 10 })).toMatchObject({ x: 30, y: 10 });
  });

  it("powrót do 100% stawia zdjęcie na środku i zachowuje obrót", () => {
    const view = { zoom: 3, rotation: 90, x: 200, y: 50 };
    expect(zoomAround(view, 0.4, { x: 10, y: 10 })).toEqual({ zoom: 1, rotation: 90, x: 0, y: 0 });
  });

  it("powiększonego zdjęcia nie da się wypchnąć poza ekran", () => {
    const view = { zoom: 2, rotation: 0, x: 5_000, y: -5_000 };
    expect(keepInSight(view, { width: 400, height: 600 })).toMatchObject({ x: 400, y: -600 });
    expect(keepInSight(view, { width: 0, height: 0 })).toMatchObject({ x: 5_000, y: -5_000 });
  });

  it("w lewo to następne; krótki ruch wraca, chyba że był szybki", () => {
    expect(swipeDirection(-120, 390, 400)).toBe(1);
    expect(swipeDirection(120, 390, 400)).toBe(-1);
    expect(swipeDirection(-40, 390, 400)).toBe(0);
    expect(swipeDirection(-40, 390, 60)).toBe(1);
    expect(swipeDirection(-10, 390, 5)).toBe(0);
  });
});

describe("zoom podglądu", () => {
  it("nie schodzi poniżej 100% ani nie przekracza sufitu", () => {
    expect(clampZoom(0.2)).toBe(LIGHTBOX_MIN_ZOOM);
    expect(clampZoom(99)).toBe(LIGHTBOX_MAX_ZOOM);
    expect(clampZoom(2.5)).toBe(2.5);
  });

  it("krok w górę i w dół wraca DOKŁADNIE do wartości wyjściowej", () => {
    // Bez zaokrąglenia `1 + 0.4 - 0.4` daje 0.9999999999999999, a przycisk
    // „dopasuj" porównuje `zoom === 1`.
    expect(zoomBy(zoomBy(1, LIGHTBOX_ZOOM_STEP), -LIGHTBOX_ZOOM_STEP)).toBe(1);
  });

  it("wielokrotne oddalenie zatrzymuje się na 100%, a nie na 0,99999", () => {
    let zoom = 3;
    for (let i = 0; i < 10; i += 1) zoom = zoomBy(zoom, -LIGHTBOX_ZOOM_STEP);
    expect(zoom).toBe(LIGHTBOX_MIN_ZOOM);
  });

  it("wielokrotne przybliżenie zatrzymuje się na suficie", () => {
    let zoom = 1;
    for (let i = 0; i < 50; i += 1) zoom = zoomBy(zoom, LIGHTBOX_ZOOM_STEP);
    expect(zoom).toBe(LIGHTBOX_MAX_ZOOM);
  });

  it("kółko myszy zmienia zoom z modyfikatorem albo przy wyraźnym ruchu", () => {
    expect(shouldZoomOnWheel({ ctrlKey: true, metaKey: false, deltaY: 1 })).toBe(true);
    expect(shouldZoomOnWheel({ ctrlKey: false, metaKey: true, deltaY: 1 })).toBe(true);
    expect(shouldZoomOnWheel({ ctrlKey: false, metaKey: false, deltaY: 40 })).toBe(true);
    expect(shouldZoomOnWheel({ ctrlKey: false, metaKey: false, deltaY: -40 })).toBe(true);
  });

  it("delikatne przewinięcie gładzikiem NIE skacze po powiększeniach", () => {
    expect(shouldZoomOnWheel({ ctrlKey: false, metaKey: false, deltaY: 19 })).toBe(false);
    expect(shouldZoomOnWheel({ ctrlKey: false, metaKey: false, deltaY: -19 })).toBe(false);
    // Dokładnie na progu już działa - warunek jest nieostry.
    expect(shouldZoomOnWheel({ ctrlKey: false, metaKey: false, deltaY: 20 })).toBe(true);
  });

  it("kierunek kółka: w dół oddala, w górę przybliża", () => {
    expect(wheelZoomDelta(120)).toBe(-LIGHTBOX_ZOOM_STEP);
    expect(wheelZoomDelta(-120)).toBe(LIGHTBOX_ZOOM_STEP);
    // Zero traktowane jak ruch w górę - tak zachowywał się kod przed ekstrakcją.
    expect(wheelZoomDelta(0)).toBe(LIGHTBOX_ZOOM_STEP);
  });
});

describe("obrót podglądu", () => {
  it("cztery kroki wracają do zera", () => {
    let rotation = 0;
    for (let i = 0; i < 4; i += 1) rotation = nextRotation(rotation);
    expect(rotation).toBe(0);
  });

  it("każdy krok to ćwierć obrotu", () => {
    expect(nextRotation(0)).toBe(90);
    expect(nextRotation(90)).toBe(180);
    expect(nextRotation(270)).toBe(0);
  });
});

describe("indeks galerii", () => {
  it("przycięcie broni przed indeksem spoza zakresu", () => {
    expect(clampLightboxIndex(-3, 4)).toBe(0);
    expect(clampLightboxIndex(9, 4)).toBe(3);
    expect(clampLightboxIndex(2, 4)).toBe(2);
  });

  it("pusta galeria zawsze daje zero, a nie -1", () => {
    expect(clampLightboxIndex(5, 0)).toBe(0);
    expect(wrapLightboxIndex(0, 1, 0)).toBe(0);
  });

  it("strzałka na ostatnim zdjęciu zawija na pierwsze i odwrotnie", () => {
    expect(wrapLightboxIndex(2, 1, 3)).toBe(0);
    expect(wrapLightboxIndex(0, -1, 3)).toBe(2);
    expect(wrapLightboxIndex(1, 1, 3)).toBe(2);
  });
});

describe("skróty klawiaturowe podglądu", () => {
  it("strzałki przechodzą po galerii", () => {
    expect(lightboxKeyIntent("ArrowRight")).toBe("next");
    expect(lightboxKeyIntent("ArrowLeft")).toBe("prev");
  });

  it("plus i równa się przybliżają (klawiatura numeryczna i główna)", () => {
    expect(lightboxKeyIntent("+")).toBe("zoom-in");
    expect(lightboxKeyIntent("=")).toBe("zoom-in");
  });

  it("minus i podkreślenie oddalają", () => {
    expect(lightboxKeyIntent("-")).toBe("zoom-out");
    expect(lightboxKeyIntent("_")).toBe("zoom-out");
  });

  it("zero resetuje, R obraca - w obu wielkościach liter", () => {
    expect(lightboxKeyIntent("0")).toBe("reset");
    expect(lightboxKeyIntent("r")).toBe("rotate");
    expect(lightboxKeyIntent("R")).toBe("rotate");
  });

  it("klawisze bez znaczenia NIE są przechwytywane przed przeglądarką", () => {
    for (const key of ["Escape", "Tab", "a", "1", "Enter", " "]) {
      expect(lightboxKeyIntent(key)).toBe("none");
    }
  });
});
