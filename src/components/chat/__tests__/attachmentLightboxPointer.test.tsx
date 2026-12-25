// Podgląd zdjęć na cały ekran - GESTY: kółko, przeciąganie, szczypanie, podwójne
// stuknięcie i przesuwanie do następnego. Arytmetyka ma własne testy
// (`lib/chat/__tests__/attachmentPresentation.test.ts`); tu chodzi o to, czy gest
// dochodzi do zdjęcia na ekranie. Pasek, klawiaturę i pobieranie sprawdza
// `attachmentSurfaces.test.tsx`.
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@/lib/i18n-chat";
import { chatPl } from "@/lib/i18n-chat";
import { LIGHTBOX_MAX_ZOOM } from "@/lib/chat/attachmentPresentation";

vi.mock("@/lib/chat/attachments", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/chat/attachments")>()),
  useAttachmentUrl: (path: string | null) => ({ data: path ?? undefined, isError: false }),
}));

import { ImageLightbox, type LightboxPhoto } from "../ImageLightbox";

const t = chatPl.chat;
const PHOTOS: readonly LightboxPhoto[] = [
  { path: "blob:podglad/1", name: "pierwsze.png" },
  { path: "blob:podglad/2", name: "drugie.png" },
  { path: "blob:podglad/3", name: "trzecie.png" },
];

afterEach(() => cleanup());

function Viewer({ photos }: { photos: readonly LightboxPhoto[] }) {
  const [index, setIndex] = useState(0);
  return (
    <ImageLightbox
      open
      onOpenChange={() => {}}
      photos={photos}
      index={index}
      onIndexChange={setIndex}
    />
  );
}

function renderLightbox(photos: readonly LightboxPhoto[] = PHOTOS.slice(0, 1)) {
  render(<Viewer photos={photos} />);
  const image = screen.getByAltText(photos[0].name);
  const canvas = image.closest<HTMLElement>(".touch-none");
  if (!canvas) throw new Error("test: zdjęcie nie ma pola gestów");
  return { image, canvas };
}

/** Odczyt procentu powiększenia z paska narzędzi. */
function zoomPercent(): number {
  const label = screen.getByText(/%$/);
  return Number.parseInt(label.textContent ?? "0", 10);
}

describe("kółko myszy", () => {
  // MODYFIKATORY (Ctrl / Cmd) NIE MAJĄ TU DOWODU RENDEROWEGO - i to jest
  // ograniczenie środowiska, nie luka. `WheelEvent` w happy-dom gubi pola
  // z `MouseEventInit` (`ctrlKey`, `metaKey`), więc zdarzenie dociera do
  // handlera z `ctrlKey === false` i test „z Ctrl przybliża" dowodziłby
  // wyłącznie progu 20 px, czyli tego samego, co test niżej. Gałąź
  // modyfikatora ma pełny dowód jednostkowy w `shouldZoomOnWheel`
  // (`src/lib/chat/__tests__/attachmentPresentation.test.ts`), a tutaj
  // dowodzimy, że handler w ogóle dochodzi do stanu komponentu.
  it("DELIKATNE przewinięcie gładzikiem bez modyfikatora NIE rusza powiększenia", () => {
    const { canvas } = renderLightbox();
    fireEvent.wheel(canvas, { deltaY: 19 });
    fireEvent.wheel(canvas, { deltaY: -19 });
    expect(zoomPercent()).toBe(100);
  });

  it("wyraźny obrót kółka bez modyfikatora już przybliża", () => {
    const { canvas } = renderLightbox();
    fireEvent.wheel(canvas, { deltaY: -120 });
    expect(zoomPercent()).toBe(140);
  });

  it("kółko nie przekracza sufitu powiększenia", () => {
    const { canvas } = renderLightbox();
    for (let i = 0; i < 30; i += 1) fireEvent.wheel(canvas, { deltaY: -120 });
    expect(zoomPercent()).toBe(LIGHTBOX_MAX_ZOOM * 100);
  });
});

describe("przeciąganie powiększonego obrazu", () => {
  function zoomIn(times = 1): void {
    for (let i = 0; i < times; i += 1) {
      fireEvent.click(screen.getByRole("button", { name: t.preview.zoomIn }));
    }
  }

  it("W 100% przeciąganie NIE rusza kadru - nie ma czego przesuwać", () => {
    const { canvas, image } = renderLightbox();
    fireEvent.pointerDown(canvas, { clientX: 10, clientY: 10, pointerId: 1 });
    fireEvent.pointerMove(canvas, { clientX: 90, clientY: 70, pointerId: 1 });
    fireEvent.pointerUp(canvas, { pointerId: 1 });

    expect(image.getAttribute("style") ?? "").toContain("translate(0px, 0px)");
  });

  it("po powiększeniu przeciągnięcie PRZESUWA kadr o różnicę wskaźnika", () => {
    const { canvas, image } = renderLightbox();
    zoomIn();

    fireEvent.pointerDown(canvas, { clientX: 100, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(canvas, { clientX: 130, clientY: 80, pointerId: 1 });

    expect(image.getAttribute("style") ?? "").toContain("translate(30px, -20px)");
  });

  it("kolejne przeciągnięcie liczy się OD BIEŻĄCEGO przesunięcia, nie od zera", () => {
    const { canvas, image } = renderLightbox();
    zoomIn();

    fireEvent.pointerDown(canvas, { clientX: 0, clientY: 0, pointerId: 1 });
    fireEvent.pointerMove(canvas, { clientX: 10, clientY: 10, pointerId: 1 });
    fireEvent.pointerUp(canvas, { pointerId: 1 });

    fireEvent.pointerDown(canvas, { clientX: 0, clientY: 0, pointerId: 1 });
    fireEvent.pointerMove(canvas, { clientX: 5, clientY: 5, pointerId: 1 });

    expect(image.getAttribute("style") ?? "").toContain("translate(15px, 15px)");
  });

  it("PUSZCZENIE wskaźnika kończy przeciąganie - kursor bez przycisku nie ciągnie kadru", () => {
    const { canvas, image } = renderLightbox();
    zoomIn();

    fireEvent.pointerDown(canvas, { clientX: 0, clientY: 0, pointerId: 1 });
    fireEvent.pointerMove(canvas, { clientX: 40, clientY: 0, pointerId: 1 });
    fireEvent.pointerUp(canvas, { pointerId: 1 });
    fireEvent.pointerMove(canvas, { clientX: 400, clientY: 0, pointerId: 1 });

    expect(image.getAttribute("style") ?? "").toContain("translate(40px, 0px)");
  });

  it("ANULOWANIE wskaźnika (gest przerwany przez system) też kończy przeciąganie", () => {
    const { canvas, image } = renderLightbox();
    zoomIn();

    fireEvent.pointerDown(canvas, { clientX: 0, clientY: 0, pointerId: 1 });
    fireEvent.pointerMove(canvas, { clientX: 25, clientY: 0, pointerId: 1 });
    fireEvent.pointerCancel(canvas, { pointerId: 1 });
    fireEvent.pointerMove(canvas, { clientX: 300, clientY: 0, pointerId: 1 });

    expect(image.getAttribute("style") ?? "").toContain("translate(25px, 0px)");
  });

  it("„dopasuj” cofa JEDNOCZEŚNIE powiększenie i przesunięcie", () => {
    const { canvas, image } = renderLightbox();
    zoomIn();
    fireEvent.pointerDown(canvas, { clientX: 0, clientY: 0, pointerId: 1 });
    fireEvent.pointerMove(canvas, { clientX: 60, clientY: 60, pointerId: 1 });
    fireEvent.pointerUp(canvas, { pointerId: 1 });

    fireEvent.click(screen.getByRole("button", { name: t.preview.reset }));

    expect(zoomPercent()).toBe(100);
    expect(image.getAttribute("style") ?? "").toContain("translate(0px, 0px)");
  });

  it("przycisk obrotu obraca kadr o ćwierć obrotu przy każdym kliknięciu", () => {
    const { image } = renderLightbox();
    const rotate = screen.getByRole("button", { name: t.preview.rotate });

    fireEvent.click(rotate);
    expect(image.getAttribute("style") ?? "").toContain("rotate(90deg)");
    fireEvent.click(rotate);
    fireEvent.click(rotate);
    fireEvent.click(rotate);
    expect(image.getAttribute("style") ?? "").toContain("rotate(0deg)");
  });
});

describe("palce", () => {
  beforeEach(() => {
    // happy-dom nie liczy układu: ekran telefonu 400 na 600, środek w (200, 300).
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, 0, 400, 600),
    );
  });
  afterEach(() => vi.restoreAllMocks());

  const finger = (id: number, clientX: number, clientY = 300) => ({
    pointerId: id,
    pointerType: "touch",
    clientX,
    clientY,
  });
  const tap = (canvas: HTMLElement, x: number, y = 300) => {
    fireEvent.pointerDown(canvas, finger(1, x, y));
    fireEvent.pointerUp(canvas, finger(1, x, y));
  };
  const swipe = (canvas: HTMLElement, from: number, to: number) => {
    fireEvent.pointerDown(canvas, finger(1, from));
    fireEvent.pointerMove(canvas, finger(1, to));
    fireEvent.pointerUp(canvas, finger(1, to));
  };
  const counter = () => screen.getByText(/ z 3$/).textContent;

  it("rozsunięcie palców przybliża, a zsunięcie przywraca całe zdjęcie", () => {
    const { canvas } = renderLightbox();
    fireEvent.pointerDown(canvas, finger(1, 150));
    fireEvent.pointerDown(canvas, finger(2, 250));
    fireEvent.pointerMove(canvas, finger(2, 350));
    expect(zoomPercent()).toBe(200);
    fireEvent.pointerMove(canvas, finger(2, 160));
    expect(zoomPercent()).toBe(100);
  });

  it("po szczypaniu jeden palec dalej przesuwa zdjęcie, bez skoku", () => {
    const { canvas, image } = renderLightbox();
    fireEvent.pointerDown(canvas, finger(1, 150));
    fireEvent.pointerDown(canvas, finger(2, 250));
    fireEvent.pointerMove(canvas, finger(1, 100));
    fireEvent.pointerMove(canvas, finger(2, 300));
    fireEvent.pointerUp(canvas, finger(2, 300));
    const before = image.style.transform;
    fireEvent.pointerMove(canvas, finger(1, 100));
    expect(image.style.transform).toBe(before);
    fireEvent.pointerMove(canvas, finger(1, 110));
    expect(image.style.transform).not.toBe(before);
  });

  it("dwa stuknięcia przybliżają stuknięte miejsce, następne dwa cofają", () => {
    const { canvas, image } = renderLightbox();
    tap(canvas, 300);
    expect(zoomPercent()).toBe(100);
    tap(canvas, 300);
    expect(zoomPercent()).toBe(250);
    expect(image.style.transform).toContain("translate(-150px, 0px)");
    tap(canvas, 300);
    tap(canvas, 300);
    expect(zoomPercent()).toBe(100);
  });

  it("dwa stuknięcia w różne miejsca to nie podwójne stuknięcie", () => {
    const { canvas } = renderLightbox();
    tap(canvas, 100);
    tap(canvas, 300);
    expect(zoomPercent()).toBe(100);
  });

  it("przesunięcie w lewo pokazuje następne zdjęcie, w prawo poprzednie", () => {
    const { canvas } = renderLightbox(PHOTOS);
    expect(counter()).toBe("1 z 3");
    swipe(canvas, 300, 100);
    expect(counter()).toBe("2 z 3");
    swipe(canvas, 100, 300);
    expect(counter()).toBe("1 z 3");
  });

  it("powiększone zdjęcie się przesuwa, a nie zmienia na następne", () => {
    const { canvas } = renderLightbox(PHOTOS);
    fireEvent.click(screen.getByRole("button", { name: t.preview.zoomIn }));
    swipe(canvas, 300, 100);
    expect(counter()).toBe("1 z 3");
  });
});
