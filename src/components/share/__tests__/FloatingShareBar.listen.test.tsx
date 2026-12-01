// Kontrakt `listen.playable` panelu czytania w sidebarze.
//
// `listen` niesie DWIE rzeczy: kartę odsłuchu (TTS albo wgrana narracja) i dane
// wizytówki autora. Wpis na hasło albo za paywallem nie może dostać karty
// odsłuchu (TTS odmawia, narracja wydałaby treść spoza bramki), ale wizytówka
// autora ma zostać - `playable: false` wyłącza tylko kartę.
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { FloatingShareBar } from "@/components/share/FloatingShareBar";

vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "pl" } }),
}));
vi.mock("@/components/audio/SidebarListenCard", () => ({
  SidebarListenCard: ({ audioUrl }: { audioUrl: string | null }) => (
    <div data-testid="SidebarListenCard" data-audio={audioUrl ?? ""} />
  ),
}));
vi.mock("@/components/post/AuthorBusinessCard", () => ({
  AuthorBusinessCard: ({ name }: { name: string }) => (
    <div data-testid="AuthorBusinessCard">{name}</div>
  ),
}));
vi.mock("@/components/atoms/SaveArticleButton", () => ({
  SaveArticleButton: () => null,
}));

const LISTEN = {
  postId: "post-1",
  title: "Tytuł",
  author: "Anna Autorka",
  authorHref: "/author/anna",
  readMinutes: 7,
  audioUrl: "https://media.example.com/narracja.mp3",
};

function renderBar(listen: Parameters<typeof FloatingShareBar>[0]["listen"]) {
  return render(
    <FloatingShareBar
      title="Tytuł"
      entityId="post-1"
      lang="pl"
      variant="sidebar"
      listen={listen}
    />,
  );
}

describe("FloatingShareBar: listen.playable", () => {
  it("bez pola `playable` karta odsłuchu i wizytówka są jak dotąd", () => {
    renderBar(LISTEN);
    expect(screen.getByTestId("SidebarListenCard").dataset.audio).toBe(LISTEN.audioUrl);
    expect(screen.getByTestId("AuthorBusinessCard").textContent).toBe("Anna Autorka");
  });

  it("`playable: true` pokazuje kartę odsłuchu", () => {
    renderBar({ ...LISTEN, playable: true });
    expect(screen.getByTestId("SidebarListenCard")).toBeTruthy();
  });

  it("`playable: false` (hasło / paywall): bez karty odsłuchu, wizytówka autora zostaje", () => {
    renderBar({ ...LISTEN, audioUrl: null, playable: false });
    expect(screen.queryByTestId("SidebarListenCard")).toBeNull();
    expect(screen.getByTestId("AuthorBusinessCard").textContent).toBe("Anna Autorka");
  });
});
