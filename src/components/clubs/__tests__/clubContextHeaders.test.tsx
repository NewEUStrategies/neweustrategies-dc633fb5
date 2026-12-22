// Nagłówki kontekstu klubu: linia nad wątkiem, niski nagłówek podstron,
// znaczniki zasad rozmowy i skrót do kompozytora.
//
// CO TEN PLIK DOWODZI.
//  1. ZASADY SĄ PRAWDZIWE. Znacznik mówi o widoczności i regule autorstwa TEJ
//     powierzchni: tryb wątku wygrywa z klubowym, a prywatny dział w publicznym
//     klubie nie udaje publicznego. Wartość spoza słownika milczy.
//  2. JEDEN `h1` NA STRONIE. Linia kontekstu nie ma nagłówka (jest nim tytuł
//     wątku), niski nagłówek ma dokładnie jeden - tytuł powierzchni.
//  3. DROGA POWROTNA: odnośnik nazywa się DOKŁADNIE jak klub (monogram jest
//     dekoracją) i prowadzi do niego.
//  4. SKRÓT DO KOMPOZYTORA stoi tylko wtedy, gdy pola nie ma na ekranie.
//  5. EDYTORY OKŁADKI nie wjeżdżają do paczki wątku i podstron.
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

const h = vi.hoisted(() => ({ lang: "pl" }));

vi.mock("react-i18next", async () =>
  (await import("@/test/i18nStub")).reactI18nextStub(() => h.lang),
);
vi.mock("@tanstack/react-router", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-router")>();
  const { RouterLinkStub } = await import("@/test/routerLinkStub");
  return { ...actual, Link: RouterLinkStub };
});

import { ClubRegimeBadges } from "@/components/clubs/atoms/ClubRegimeBadges";
import { ClubCompactHeader } from "@/components/clubs/molecules/ClubCompactHeader";
import { ClubContextLine } from "@/components/clubs/molecules/ClubContextLine";
import { ClubReplyJump } from "@/components/clubs/molecules/ClubReplyJump";
import { clubViewRow } from "@/test/clubs/fixtures";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  h.lang = "pl";
});

describe("ClubRegimeBadges", () => {
  it.each(["public", "members", "private", "secret"])(
    "widoczność `%s` ma własną nazwę i wyjaśnienie",
    (visibility) => {
      render(<ClubRegimeBadges visibility={visibility} attributionMode="attributed" />);
      expect(screen.getByText(`club.visibility.${visibility}`)).toHaveAttribute(
        "title",
        `club.visibilityHint.${visibility}`,
      );
    },
  );

  it.each(["chatham", "anonymous_allowed"])("reguła `%s` dostaje znacznik", (mode) => {
    render(<ClubRegimeBadges visibility="public" attributionMode={mode} />);
    expect(screen.getByText(`club.attribution.${mode}`)).toHaveAttribute(
      "title",
      `club.attributionHint.${mode}`,
    );
  });

  it("wypowiedzi podpisane są domyślne, więc nie dostają znacznika", () => {
    render(<ClubRegimeBadges visibility="public" attributionMode="attributed" />);
    expect(screen.queryByText("club.attribution.attributed")).toBeNull();
  });

  it("wartości spoza słownika milczą, zamiast zgadywać zasady", () => {
    const { container } = render(
      <ClubRegimeBadges visibility="constructor" attributionMode="named" />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});

describe("ClubContextLine", () => {
  it("nie ma nagłówka, obrazu ani przycisku - nie konkuruje z tytułem wątku", () => {
    const { container } = render(
      <ClubContextLine
        club={clubViewRow({ cover_image_url: "https://example.org/o.jpg", can_moderate: true })}
      />,
    );
    expect(screen.queryByRole("heading")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
  });

  it("ma własną nazwę i prowadzi do klubu oraz do listy klubów", () => {
    render(<ClubContextLine club={clubViewRow()} />);
    expect(screen.getByRole("navigation", { name: "club.contextLabel" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Klub energetyczny" })).toHaveAttribute(
      "href",
      "/club/klub-energetyczny",
    );
    expect(screen.getByRole("link", { name: "club.title" })).toHaveAttribute("href", "/club");
  });

  it("od `sm` zostaje jednym wierszem - długa nazwa się skraca, zamiast łamać linię", () => {
    render(<ClubContextLine club={clubViewRow()} />);
    expect(screen.getByRole("navigation").className).toContain("sm:flex-nowrap");
    expect(screen.getByText("Klub energetyczny").className).toContain("truncate");
  });

  it("nazwa klubu jedzie w języku interfejsu", () => {
    h.lang = "en-GB";
    render(<ClubContextLine club={clubViewRow()} />);
    expect(screen.getByRole("link", { name: "Energy club" })).toBeInTheDocument();
  });

  it("bez nadpisań mówi o zasadach klubu", () => {
    render(
      <ClubContextLine
        club={clubViewRow({ visibility: "members", attribution_mode: "chatham" })}
      />,
    );
    expect(screen.getByText("club.visibility.members")).toBeInTheDocument();
    expect(screen.getByText("club.attribution.chatham")).toBeInTheDocument();
  });

  it("tryb wątku i widoczność działu WYGRYWAJĄ z klubowymi", () => {
    render(
      <ClubContextLine
        club={clubViewRow({ visibility: "public", attribution_mode: "chatham" })}
        visibility="private"
        attributionMode="anonymous_allowed"
      />,
    );
    expect(screen.getByText("club.visibility.private")).toBeInTheDocument();
    expect(screen.queryByText("club.visibility.public")).toBeNull();
    expect(screen.getByText("club.attribution.anonymous_allowed")).toBeInTheDocument();
    expect(screen.queryByText("club.attribution.chatham")).toBeNull();
  });
});

describe("ClubCompactHeader", () => {
  it("jedynym `h1` jest tytuł powierzchni, a nazwa klubu to droga powrotna", () => {
    render(<ClubCompactHeader club={clubViewRow()} title="Biblioteka" lead="Pliki klubu" />);
    expect(screen.getAllByRole("heading", { level: 1 }).map((node) => node.textContent)).toEqual([
      "Biblioteka",
    ]);
    expect(screen.getByText("Pliki klubu")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Klub energetyczny" })).toHaveAttribute(
      "href",
      "/club/klub-energetyczny",
    );
  });

  it("niesie zasady rozmowy klubu i akcje strony, bez okładki i jej edytorów", () => {
    const { container } = render(
      <ClubCompactHeader
        club={clubViewRow({
          visibility: "private",
          attribution_mode: "chatham",
          cover_image_url: "https://example.org/o.jpg",
          can_moderate: true,
        })}
        title="Biblioteka"
        actions={<button type="button">Dodaj</button>}
      />,
    );
    expect(screen.getByText("club.visibility.private")).toBeInTheDocument();
    expect(screen.getByText("club.attribution.chatham")).toBeInTheDocument();
    expect(screen.getAllByRole("button").map((node) => node.textContent)).toEqual(["Dodaj"]);
    expect(container.querySelector("img")).toBeNull();
  });

  it.each([undefined, ""])("pusty opis (%s) nie zostawia pustego akapitu", (lead) => {
    const { container } = render(
      <ClubCompactHeader club={clubViewRow()} title="Biblioteka" lead={lead} />,
    );
    expect(container.querySelector("p")).toBeNull();
  });
});

describe("ClubReplyJump", () => {
  /** Obserwator sterowany z testu - happy-dom nie liczy układu. */
  function stubObserver() {
    const state = {
      report: (_visible: boolean): void => undefined,
      observed: [] as Element[],
      disconnected: 0,
    };
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
          state.report = (visible) => act(() => callback([{ isIntersecting: visible }]));
        }
        observe(node: Element) {
          state.observed.push(node);
        }
        disconnect() {
          state.disconnected += 1;
        }
      },
    );
    return state;
  }

  it("milczy do pierwszego pomiaru i gdy pole widać, a pojawia się poza ekranem", () => {
    const observer = stubObserver();
    const composer = document.createElement("section");
    const onJump = vi.fn();
    render(<ClubReplyJump composerRef={{ current: composer }} onJump={onJump} />);
    expect(observer.observed).toEqual([composer]);
    expect(screen.queryByRole("button")).toBeNull();

    observer.report(false);
    fireEvent.click(screen.getByRole("button", { name: "club.writeReply" }));
    expect(onJump).toHaveBeenCalledTimes(1);

    observer.report(true);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("odpina obserwator przy odmontowaniu", () => {
    const observer = stubObserver();
    const { unmount } = render(
      <ClubReplyJump
        composerRef={{ current: document.createElement("section") }}
        onJump={() => undefined}
      />,
    );
    unmount();
    expect(observer.disconnected).toBe(1);
  });

  it("bez kompozytora i bez obserwatora w przeglądarce po prostu go nie ma", () => {
    const observer = stubObserver();
    render(<ClubReplyJump composerRef={{ current: null }} onJump={() => undefined} />);
    expect(observer.observed).toEqual([]);
    cleanup();

    vi.stubGlobal("IntersectionObserver", undefined);
    render(
      <ClubReplyJump
        composerRef={{ current: document.createElement("section") }}
        onJump={() => undefined}
      />,
    );
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("waga paczki", () => {
  it.each([
    "molecules/ClubContextLine",
    "molecules/ClubCompactHeader",
    "organisms/ClubPageFrame",
    "organisms/ClubWorkspaceLayout",
  ])("%s nie ciągnie pełnego nagłówka klubu ani edytorów okładki", (file) => {
    const source = readFileSync(`src/components/clubs/${file}.tsx`, "utf8");
    expect(source).not.toMatch(
      /from "[^"]*\/(ClubHubIdentity|ClubCoverEditor|ClubCoverPositionEditor)"/,
    );
  });

  it("wizytówka klubu dociąga edytory okładki przez import(), nie razem ze stroną", () => {
    const source = readFileSync("src/components/clubs/molecules/ClubHubIdentity.tsx", "utf8");
    expect(source).toMatch(/import\("[^"]*\/ClubCoverTools"\)/);
    expect(source).not.toMatch(/from "[^"]*\/ClubCover(Tools|Editor|PositionEditor)"/);
  });
});
