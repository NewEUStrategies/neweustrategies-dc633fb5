// Kompozytory krótkiej formy: wpis ze ściany (`ClubPostComposer`) i redakcja
// wpisu w miejscu (`ClubInlineEditor`).
//
// CO TEN PLIK DOWODZI.
//  1. PAYLOAD wysyłki wpisu - przez PRAWDZIWĄ warstwę danych (`createClubPost`
//     -> `supabase.rpc`), więc asercja patrzy na nazwy argumentów RPC, a nie na
//     zaślepkę hooka. Zgubiony `p_group_id` to cicha utrata zawężenia działu.
//  2. PLIKI LECĄ OD RAZU po wybraniu, nie przy wysyłce: pusty wybór nie startuje
//     wgrywania, odmowa magazynu pokazuje komunikat z wyjątku (a bez wyjątku -
//     klucz zapasowy), a nieudane sprzątanie kubełka NIE cofa usunięcia z listy.
//  3. STAN PRZYCISKU: pusta treść bez plików blokuje wysyłkę, trwająca wysyłka
//     blokuje przycisk i drugie kliknięcie nie wysyła drugiego żądania.
//  4. SKRÓTY KLAWIATURY: Cmd/Ctrl+Enter wysyła, a Enter na punktorze przechodzi
//     przez autoformat listy i przestawia karetkę.
//  5. REGUŁA ZAPISU redakcji: próg dziesięciu znaków treści, próg trzech znaków
//     tytułu, wymóg JAKIEJKOLWIEK zmiany oraz powód widoczny WYŁĄCZNIE moderacji
//     i normalizowany do `null`, gdy są w nim same spacje.
//
// CZEGO ŚWIADOMIE NIE DUBLUJE.
//  - REGUŁ autoformatu list: `applyListAutoformat` ma własne testy na czystej
//    funkcji; tutaj dowodzimy tylko, że kompozytor ją WOŁA i respektuje wynik
//    (podmiana treści + pozycja karetki).
//  - WALIDACJI typu i rozmiaru załącznika: siedzi w `uploadClubPostMedia`
//    (`postsApi`) i tam jest testowana. Kompozytor widzi z niej tylko wyjątek.
//  - UNIEWAŻNIANIA cache po wpisie: to kontrakt `useCreateClubPost`.
//  - UPRAWNIEŃ: `canPost` przychodzi z `club_capabilities`; tutaj sprawdzamy
//    jedynie, że fałsz nie renderuje powierzchni pisania.
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ClubPostMediaAttachment } from "@/lib/clubs/postTypes";

const h = vi.hoisted(() => ({
  toast: {
    success: vi.fn<(message: string) => void>(),
    error: vi.fn<(message: string) => void>(),
  },
  upload: vi.fn<(file: File) => Promise<ClubPostMediaAttachment>>(),
  removeMedia: vi.fn<(path: string) => Promise<void>>(),
  /** Zatrzask odpowiedzi RPC - pozwala zobaczyć stan „wysyłka w locie”. */
  gate: null as Promise<void> | null,
}));

vi.mock("react-i18next", async () => (await import("@/test/i18nStub")).reactI18nextStub());

vi.mock("sonner", () => ({ toast: h.toast }));

vi.mock("@/integrations/supabase/client", async () => {
  const { clubSupabaseMock } = await import("@/test/clubs/fixtures");
  return {
    supabase: {
      ...clubSupabaseMock.supabase,
      // Wywołanie zapisuje się NATYCHMIAST (żeby dało się asertować „jedno
      // żądanie”), a jego rozwiązanie czeka na zatrzask.
      rpc: (name: string, args?: Record<string, unknown>) => {
        const result = clubSupabaseMock.supabase.rpc(name, args);
        const gate = h.gate;
        return gate === null ? result : gate.then(() => result);
      },
    },
  };
});

vi.mock("@/lib/clubs/postsApi", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/clubs/postsApi")>();
  return { ...actual, uploadClubPostMedia: h.upload, removeClubPostMedia: h.removeMedia };
});

import { ClubPostComposer } from "@/components/clubs/molecules/ClubPostComposer";
import { ClubInlineEditor } from "@/components/clubs/molecules/ClubInlineEditor";
import {
  clearFeedDrafts,
  clubPostDraftKey,
  readFeedDraft,
} from "@/components/clubs/molecules/feedDrafts";
import { QueryClientProvider } from "@tanstack/react-query";
import { CLUB_IDS, clubGroupRow, clubRpc, resetClubRpc } from "@/test/clubs/fixtures";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";
import { translateKey } from "@/test/i18nStub";

const CREATE_RPC = "club_post_create";

function attachment(overrides: Partial<ClubPostMediaAttachment> = {}): ClubPostMediaAttachment {
  return {
    type: "file",
    path: `${CLUB_IDS.me}/raport.pdf`,
    name: "raport.pdf",
    mime: "application/pdf",
    size: 1024,
    width: null,
    height: null,
    ...overrides,
  };
}

function bodyField(): HTMLTextAreaElement {
  const el = screen.getByLabelText(translateKey("club.post.placeholder"));
  if (!(el instanceof HTMLTextAreaElement)) throw new Error("pole treści nie jest polem tekstowym");
  return el;
}

function fileField(container: HTMLElement): HTMLInputElement {
  const el = container.querySelector<HTMLInputElement>('input[type="file"]');
  if (el === null) throw new Error("brak ukrytego wejścia plików");
  return el;
}

function publishButton(): HTMLElement {
  return screen.getByRole("button", { name: translateKey("club.post.publish") });
}

function mediaButton(): HTMLElement {
  return screen.getByRole("button", { name: translateKey("club.post.addMedia") });
}

/** Podstawia listę plików w ukrytym wejściu i emituje `change`. */
function chooseFiles(container: HTMLElement, files: File[] | null): void {
  const input = fileField(container);
  Object.defineProperty(input, "files", { value: files, configurable: true });
  fireEvent.change(input);
}

function typeBody(value: string): HTMLTextAreaElement {
  const field = bodyField();
  fireEvent.change(field, { target: { value } });
  return field;
}

beforeEach(() => {
  resetClubRpc();
  // Szkic wpisu żyje w rejestrze MODUŁU - bez sprzątania test dziedziczyłby
  // tekst poprzedniego.
  clearFeedDrafts();
  h.toast.success.mockReset();
  h.toast.error.mockReset();
  h.upload.mockReset();
  h.removeMedia.mockReset();
  h.removeMedia.mockResolvedValue(undefined);
  h.gate = null;
  clubRpc.setData(CREATE_RPC, [{ post_id: "post-1" }]);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("ClubPostComposer - powierzchnia pisania", () => {
  it("bez uprawnienia do pisania nie renderuje niczego", () => {
    const { container } = renderWithQueryClient(
      <ClubPostComposer clubId={CLUB_IDS.club} canPost={false} />,
    );
    expect(container.firstChild).toBeNull();
  });

  it("wariant w ramce dokłada powierzchnię karty, bez ramki jej nie ma", () => {
    const { container } = renderWithQueryClient(
      <ClubPostComposer clubId={CLUB_IDS.club} canPost className="moja-klasa" />,
    );
    const framed = container.querySelector('[data-testid="club-post-composer"]');
    expect(framed).toHaveClass("border-border/60", "moja-klasa");

    cleanup();
    const bare = renderWithQueryClient(
      <ClubPostComposer clubId={CLUB_IDS.club} canPost chromeless className="moja-klasa" />,
    ).container.querySelector('[data-testid="club-post-composer"]');
    expect(bare).toHaveClass("moja-klasa");
    expect(bare).not.toHaveClass("border-border/60");
  });

  it("pusta treść bez załączników blokuje przycisk i nie wysyła żądania", () => {
    renderWithQueryClient(<ClubPostComposer clubId={CLUB_IDS.club} canPost />);
    expect(publishButton()).toBeDisabled();

    typeBody("   ");
    expect(publishButton()).toBeDisabled();
    fireEvent.click(publishButton());
    expect(clubRpc.callsFor(CREATE_RPC)).toHaveLength(0);
  });
});

describe("ClubPostComposer - payload wysyłki", () => {
  it("niesie klub, dział, wątek i PRZYCIĘTĄ treść, a po sukcesie czyści pole", async () => {
    renderWithQueryClient(
      <ClubPostComposer
        clubId={CLUB_IDS.club}
        groupId={CLUB_IDS.group}
        threadId={CLUB_IDS.thread}
        canPost
      />,
    );
    typeBody("  Notatka z posiedzenia  ");
    fireEvent.click(publishButton());

    await waitFor(() => expect(clubRpc.callsFor(CREATE_RPC)).toHaveLength(1));
    const call = clubRpc.lastCall(CREATE_RPC);
    expect(call?.arg("p_club_id")).toBe(CLUB_IDS.club);
    expect(call?.arg("p_group_id")).toBe(CLUB_IDS.group);
    expect(call?.arg("p_thread_id")).toBe(CLUB_IDS.thread);
    expect(call?.arg("p_body")).toBe("Notatka z posiedzenia");
    expect(call?.arg("p_attachments")).toEqual([]);
    await waitFor(() => expect(bodyField()).toHaveValue(""));
    expect(h.toast.success).toHaveBeenCalledWith("club.post.published");
  });

  it("bez działu i bez wątku nie dokłada tych zawężeń do RPC", async () => {
    renderWithQueryClient(<ClubPostComposer clubId={CLUB_IDS.club} canPost />);
    typeBody("Wpis bez działu");
    fireEvent.click(publishButton());

    await waitFor(() => expect(clubRpc.callsFor(CREATE_RPC)).toHaveLength(1));
    const call = clubRpc.lastCall(CREATE_RPC);
    expect(call?.arg("p_group_id")).toBeUndefined();
    expect(call?.arg("p_thread_id")).toBeUndefined();
  });

  it("sam załącznik bez treści też jest wpisem", async () => {
    h.upload.mockResolvedValue(attachment());
    const { container } = renderWithQueryClient(
      <ClubPostComposer clubId={CLUB_IDS.club} canPost />,
    );
    chooseFiles(container, [new File(["x"], "raport.pdf", { type: "application/pdf" })]);
    await screen.findByText("raport.pdf");

    expect(publishButton()).toBeEnabled();
    fireEvent.click(publishButton());

    await waitFor(() => expect(clubRpc.callsFor(CREATE_RPC)).toHaveLength(1));
    expect(clubRpc.lastCall(CREATE_RPC)?.arg("p_body")).toBe("");
    expect(clubRpc.lastCall(CREATE_RPC)?.arg("p_attachments")).toEqual([attachment()]);
    await waitFor(() => expect(screen.queryByText("raport.pdf")).toBeNull());
  });

  // Odmowa bazy mówi ZDANIEM ze słownika (`clubPostErrorKey`), nie surowym
  // komunikatem RPC - a napisana treść zostaje w polu.
  it.each([
    ["club_post_denied", "club.post.error.generic"],
    ["clubs: post rate limit", "club.post.error.rateLimit"],
    ["club_post_create: forbidden", "club.post.error.forbidden"],
  ])("odmowa bazy „%s” mówi zdaniem %s i ZOSTAWIA napisaną treść", async (message, key) => {
    clubRpc.setError(CREATE_RPC, message);
    renderWithQueryClient(<ClubPostComposer clubId={CLUB_IDS.club} canPost />);
    typeBody("Treść do zachowania");
    fireEvent.click(publishButton());

    await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith(key));
    expect(h.toast.error).not.toHaveBeenCalledWith(message);
    expect(bodyField()).toHaveValue("Treść do zachowania");
    expect(h.toast.success).not.toHaveBeenCalled();
  });

  it("wysyłka w locie blokuje przycisk, a drugie kliknięcie nie wysyła drugi raz", async () => {
    let open = (): void => undefined;
    h.gate = new Promise<void>((resolve) => {
      open = () => resolve();
    });
    const { container } = renderWithQueryClient(
      <ClubPostComposer clubId={CLUB_IDS.club} canPost />,
    );
    typeBody("Wpis wysyłany raz");
    fireEvent.click(publishButton());

    await waitFor(() => expect(publishButton()).toBeDisabled());
    expect(mediaButton()).toBeDisabled();
    expect(container.querySelector(".animate-spin")).not.toBeNull();

    fireEvent.click(publishButton());
    expect(clubRpc.callsFor(CREATE_RPC)).toHaveLength(1);

    open();
    await waitFor(() => expect(h.toast.success).toHaveBeenCalledWith("club.post.published"));
  });
});

describe("ClubPostComposer - szkic poza komponentem", () => {
  const KEY = clubPostDraftKey(CLUB_IDS.club);

  it("niewysłane zdanie wraca po odmontowaniu, osobno dla klubu i dla wątku", () => {
    const first = renderWithQueryClient(<ClubPostComposer clubId={CLUB_IDS.club} canPost />);
    typeBody("Pół zdania");
    first.unmount();

    const again = renderWithQueryClient(<ClubPostComposer clubId={CLUB_IDS.club} canPost />);
    expect(bodyField()).toHaveValue("Pół zdania");
    again.unmount();

    renderWithQueryClient(
      <ClubPostComposer clubId={CLUB_IDS.club} threadId={CLUB_IDS.thread} canPost />,
    );
    expect(bodyField()).toHaveValue("");
  });

  // Callbacki `mutate` milkną po odmontowaniu: szkic wpisu, który JUŻ stoi na
  // ścianie, czekałby wtedy gotowy do wysłania drugi raz.
  it("wyjście z huba w trakcie wysyłki nie zostawia szkicu opublikowanego wpisu", async () => {
    let open = (): void => undefined;
    h.gate = new Promise<void>((resolve) => {
      open = () => resolve();
    });
    const view = renderWithQueryClient(<ClubPostComposer clubId={CLUB_IDS.club} canPost />);
    typeBody("Wpis wysłany przed wyjściem");
    fireEvent.click(publishButton());
    await waitFor(() => expect(clubRpc.callsFor(CREATE_RPC)).toHaveLength(1));
    view.unmount();
    expect(readFeedDraft(KEY)).toBe("Wpis wysłany przed wyjściem");

    open();
    await waitFor(() => expect(readFeedDraft(KEY)).toBe(""));
  });

  it("mówi panelowi, czy jest co stracić, i zgłasza publikację", async () => {
    const dirty = vi.fn<(value: boolean) => void>();
    const published = vi.fn<() => void>();
    renderWithQueryClient(
      <ClubPostComposer
        clubId={CLUB_IDS.club}
        canPost
        onDirtyChange={dirty}
        onPublished={published}
      />,
    );
    expect(dirty).toHaveBeenLastCalledWith(false);
    typeBody("   ");
    expect(dirty).toHaveBeenLastCalledWith(false);
    typeBody("Coś do stracenia");
    expect(dirty).toHaveBeenLastCalledWith(true);

    fireEvent.click(publishButton());
    await waitFor(() => expect(published).toHaveBeenCalledTimes(1));
    expect(dirty).toHaveBeenLastCalledWith(false);
  });
});

describe("ClubPostComposer - dokąd idzie wpis", () => {
  const GROUPS = [
    clubGroupRow({ name_pl: "Prawo" }),
    clubGroupRow({ id: "group-2", name_pl: "Gaz" }),
  ];
  /** Kompozytor pod filtrem huba: `read` zmienia dział bez odmontowania. */
  const mountComposer = (groupId: string | null) => {
    const ui = (id: string | null) => (
      <ClubPostComposer clubId={CLUB_IDS.club} groupId={id} groups={GROUPS} canPost />
    );
    const { queryClient, rerender, unmount } = renderWithQueryClient(ui(groupId));
    const read = (id: string | null) =>
      rerender(<QueryClientProvider client={queryClient}>{ui(id)}</QueryClientProvider>);
    return { read, unmount };
  };
  const target = () => screen.getByText("club.post.target").textContent;

  it("puste pole idzie za czytanym działem, a przycisk mówi, dokąd publikuje", () => {
    const { read } = mountComposer(CLUB_IDS.group);
    expect(target()).toBe("club.post.target Prawo");
    expect(publishButton()).toHaveAccessibleDescription("club.post.target Prawo");
    read(null);
    expect(target()).toBe("club.post.target club.post.wholeClub");
  });

  it("REGRESJA: wpis zaczęty w dziale zostaje w nim po zdjęciu filtra i po powrocie", async () => {
    const first = mountComposer(CLUB_IDS.group);
    typeBody("Uwaga tylko dla działu");
    // „?post=" z powiadomienia i „Wszystkie działy" zdejmują filtr huba.
    first.read(null);
    expect(target()).toBe("club.post.target Prawo");
    first.unmount();

    mountComposer(null);
    expect(bodyField()).toHaveValue("Uwaga tylko dla działu");
    expect(target()).toBe("club.post.target Prawo");
    fireEvent.click(publishButton());
    await waitFor(() => expect(clubRpc.callsFor(CREATE_RPC)).toHaveLength(1));
    expect(clubRpc.lastCall(CREATE_RPC)?.arg("p_group_id")).toBe(CLUB_IDS.group);

    // Następny wpis zaczyna się tam, gdzie autor jest teraz.
    await waitFor(() => expect(target()).toBe("club.post.target club.post.wholeClub"));
  });

  it("wpis zaczęty w całym klubie zmienia dział dopiero na życzenie", async () => {
    const { read } = mountComposer(null);
    typeBody("Dla wszystkich");
    read("group-2");
    expect(target()).toBe("club.post.target club.post.wholeClub");
    fireEvent.click(
      screen.getByRole("button", { name: translateKey("club.post.retarget", { place: "Gaz" }) }),
    );
    expect(target()).toBe("club.post.target Gaz");
    fireEvent.click(publishButton());
    await waitFor(() => expect(clubRpc.callsFor(CREATE_RPC)).toHaveLength(1));
    expect(clubRpc.lastCall(CREATE_RPC)?.arg("p_group_id")).toBe("group-2");
  });

  it("nazwa działu, którego nie ma na liście, nie udaje całego klubu", () => {
    mountComposer("group-zamknieta");
    expect(target()).toBe("club.post.target club.post.otherSection");
  });

  it("klub bez działów nie dostaje zdania o miejscu", () => {
    renderWithQueryClient(<ClubPostComposer clubId={CLUB_IDS.club} canPost />);
    expect(screen.queryByText("club.post.target")).toBeNull();
  });
});

describe("ClubPostComposer - pisanie w trakcie wysyłki", () => {
  it("REGRESJA: dopisek zostaje w polu, a panel się nie zwija", async () => {
    let open = (): void => undefined;
    h.gate = new Promise<void>((resolve) => {
      open = () => resolve();
    });
    const published = vi.fn<() => void>();
    renderWithQueryClient(
      <ClubPostComposer clubId={CLUB_IDS.club} canPost onPublished={published} />,
    );
    typeBody("Pierwszy wpis.");
    fireEvent.click(publishButton());
    await waitFor(() => expect(clubRpc.callsFor(CREATE_RPC)).toHaveLength(1));
    typeBody("Pierwszy wpis. I jeszcze jedno");
    open();

    await waitFor(() => expect(h.toast.success).toHaveBeenCalledWith("club.post.published"));
    expect(bodyField()).toHaveValue("I jeszcze jedno");
    expect(published).not.toHaveBeenCalled();
  });
});

describe("ClubPostComposer - załączniki", () => {
  it("wybrane pliki wgrywają się od razu i wchodzą na listę", async () => {
    h.upload
      .mockResolvedValueOnce(attachment())
      .mockResolvedValueOnce(
        attachment({ path: "p/zdjecie.png", name: "zdjecie.png", type: "image" }),
      );
    const { container } = renderWithQueryClient(
      <ClubPostComposer clubId={CLUB_IDS.club} canPost />,
    );
    chooseFiles(container, [
      new File(["a"], "raport.pdf", { type: "application/pdf" }),
      new File(["b"], "zdjecie.png", { type: "image/png" }),
    ]);

    await screen.findByText("zdjecie.png");
    expect(screen.getByText("raport.pdf")).toBeInTheDocument();
    expect(h.upload).toHaveBeenCalledTimes(2);
    expect(fileField(container).value).toBe("");
  });

  it("wgrywanie w locie pokazuje kręciołek i blokuje przyciski", async () => {
    let finish = (value: ClubPostMediaAttachment): void => void value;
    h.upload.mockImplementation(
      () =>
        new Promise<ClubPostMediaAttachment>((resolve) => {
          finish = resolve;
        }),
    );
    const { container } = renderWithQueryClient(
      <ClubPostComposer clubId={CLUB_IDS.club} canPost />,
    );
    chooseFiles(container, [new File(["a"], "raport.pdf", { type: "application/pdf" })]);

    await waitFor(() => expect(mediaButton()).toBeDisabled());
    expect(container.querySelector(".animate-spin")).not.toBeNull();

    finish(attachment());
    await screen.findByText("raport.pdf");
    expect(mediaButton()).toBeEnabled();
  });

  it("widoczny przycisk otwiera ukryte wejście plików", () => {
    const { container } = renderWithQueryClient(
      <ClubPostComposer clubId={CLUB_IDS.club} canPost />,
    );
    const opened = vi.fn<() => void>();
    fileField(container).addEventListener("click", opened);
    // Ukryte NAPRAWDĘ: wejście bez nazwy nie ma być przystankiem klawiatury.
    expect(fileField(container)).not.toBeVisible();

    fireEvent.click(mediaButton());

    expect(opened).toHaveBeenCalledTimes(1);
  });

  it("pusty i niezainicjowany wybór nie startuje wgrywania", () => {
    const { container } = renderWithQueryClient(
      <ClubPostComposer clubId={CLUB_IDS.club} canPost />,
    );
    chooseFiles(container, []);
    chooseFiles(container, null);
    expect(h.upload).not.toHaveBeenCalled();
  });

  it("odmowa magazynu pokazuje komunikat z wyjątku i zeruje wejście plików", async () => {
    h.upload.mockRejectedValue(new Error("Plik przekracza limit"));
    const { container } = renderWithQueryClient(
      <ClubPostComposer clubId={CLUB_IDS.club} canPost />,
    );
    chooseFiles(container, [new File(["a"], "wielki.pdf", { type: "application/pdf" })]);

    await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith("Plik przekracza limit"));
    expect(screen.queryByText("wielki.pdf")).toBeNull();
    expect(fileField(container).value).toBe("");
  });

  it("awaria bez obiektu Error spada na klucz zapasowy", async () => {
    h.upload.mockRejectedValue("zerwane połączenie");
    const { container } = renderWithQueryClient(
      <ClubPostComposer clubId={CLUB_IDS.club} canPost />,
    );
    chooseFiles(container, [new File(["a"], "raport.pdf", { type: "application/pdf" })]);

    await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith("club.post.uploadFailed"));
  });

  it("usunięcie załącznika zdejmuje go z listy i sprząta kubełek", async () => {
    h.upload.mockResolvedValue(attachment());
    const { container } = renderWithQueryClient(
      <ClubPostComposer clubId={CLUB_IDS.club} canPost />,
    );
    chooseFiles(container, [new File(["a"], "raport.pdf", { type: "application/pdf" })]);
    await screen.findByText("raport.pdf");

    fireEvent.click(
      screen.getByRole("button", {
        name: translateKey("club.post.removeAttachment", { name: "raport.pdf" }),
      }),
    );

    expect(screen.queryByText("raport.pdf")).toBeNull();
    expect(h.removeMedia).toHaveBeenCalledWith(`${CLUB_IDS.me}/raport.pdf`);
  });

  it("nieudane sprzątanie kubełka NIE cofa usunięcia z listy", async () => {
    h.upload.mockResolvedValue(attachment());
    h.removeMedia.mockRejectedValue(new Error("brak dostępu do kubełka"));
    const { container } = renderWithQueryClient(
      <ClubPostComposer clubId={CLUB_IDS.club} canPost />,
    );
    chooseFiles(container, [new File(["a"], "raport.pdf", { type: "application/pdf" })]);
    await screen.findByText("raport.pdf");

    fireEvent.click(
      screen.getByRole("button", {
        name: translateKey("club.post.removeAttachment", { name: "raport.pdf" }),
      }),
    );

    expect(screen.queryByText("raport.pdf")).toBeNull();
    await waitFor(() => expect(h.removeMedia).toHaveBeenCalledTimes(1));
    expect(h.toast.error).not.toHaveBeenCalled();
  });
});

describe("ClubPostComposer - zdjęcia i zalecane formaty", () => {
  it("szybkie wejścia zawężają wybór: zdjęcie do obrazów, wideo do nagrań, plik do wszystkiego", () => {
    const { container } = renderWithQueryClient(
      <ClubPostComposer clubId={CLUB_IDS.club} canPost />,
    );
    const input = fileField(container);
    input.addEventListener("click", (event) => event.preventDefault());

    fireEvent.click(screen.getByTestId("club-post-pick-image"));
    expect(input.accept).toBe("image/jpeg,image/png,image/webp,image/gif,image/avif");
    fireEvent.click(screen.getByTestId("club-post-pick-video"));
    expect(input.accept).toBe("video/mp4,video/webm");
    fireEvent.click(mediaButton());
    expect(input.accept).toContain("application/pdf");
    expect(input.accept).toContain(".docx");
  });

  it("zdjęcie w zalecanym formacie: miniatura w ramie strumienia, format i podpowiedź", async () => {
    h.upload.mockResolvedValue(
      attachment({
        type: "image",
        path: "p/wykres.png",
        name: "wykres.png",
        mime: "image/png",
        width: 1200,
        height: 627,
      }),
    );
    const { container } = renderWithQueryClient(
      <ClubPostComposer clubId={CLUB_IDS.club} canPost />,
    );
    chooseFiles(container, [new File(["a"], "wykres.png", { type: "image/png" })]);

    await screen.findByText("wykres.png");
    const images = screen.getByTestId("club-post-composer-images");
    expect(within(images).getByText("1.91:1")).toBeInTheDocument();
    expect(screen.queryByTestId("club-post-image-advice")).toBeNull();
    // Podpowiedź z zalecanymi formatami pojawia się razem z pierwszym zdjęciem.
    expect(within(images).getByText(/club\.post\.sizes\.hint/)).toBeInTheDocument();
  });

  it("za małe i za ciężkie zdjęcie dostaje uwagi, ale wpis da się wysłać", async () => {
    h.upload.mockResolvedValue(
      attachment({
        type: "image",
        path: "p/male.png",
        name: "male.png",
        mime: "image/png",
        size: 6 * 1024 * 1024,
        width: 640,
        height: 640,
      }),
    );
    const { container } = renderWithQueryClient(
      <ClubPostComposer clubId={CLUB_IDS.club} canPost />,
    );
    chooseFiles(container, [new File(["a"], "male.png", { type: "image/png" })]);

    const advice = await screen.findByTestId("club-post-image-advice");
    expect(advice.querySelectorAll("li")).toHaveLength(2);
    expect(within(advice).getByText(/club\.post\.sizes\.advice\.lowResolution/)).toBeTruthy();
    expect(within(advice).getByText(/club\.post\.sizes\.advice\.heavy/)).toBeTruthy();
    expect(publishButton()).toBeEnabled();
  });
});

describe("ClubPostComposer - wklejanie ze schowka", () => {
  it("wklejony zrzut ekranu wgrywa się jak wybrany plik, pusty schowek nie robi nic", async () => {
    h.upload.mockResolvedValue(
      attachment({ type: "image", path: "p/zrzut.png", name: "zrzut.png", mime: "image/png" }),
    );
    renderWithQueryClient(<ClubPostComposer clubId={CLUB_IDS.club} canPost />);
    const shot = new File(["a"], "zrzut.png", { type: "image/png" });

    const textOnly = fireEvent.paste(bodyField(), {
      clipboardData: { files: [], getData: () => "" },
    });
    expect(textOnly).toBe(true);
    expect(h.upload).not.toHaveBeenCalled();

    const withFile = fireEvent.paste(bodyField(), {
      clipboardData: { files: [shot], getData: () => "" },
    });
    // Plik przechwycony - przeglądarka nie wkleja jego nazwy do pola.
    expect(withFile).toBe(false);
    await screen.findByText("zrzut.png");
    expect(h.upload).toHaveBeenCalledWith(shot);
  });
});

describe("ClubPostComposer - schowek z tekstem i upuszczanie", () => {
  it("tekst z Worda/Excela (z obrazkiem obok) wkleja się jako tekst, bez wysyłki obrazka", () => {
    renderWithQueryClient(<ClubPostComposer clubId={CLUB_IDS.club} canPost />);
    const bitmap = new File(["a"], "image.png", { type: "image/png" });

    const notPrevented = fireEvent.paste(bodyField(), {
      clipboardData: {
        files: [bitmap],
        getData: (type: string) => (type === "text/plain" ? "A\tB" : ""),
      },
    });

    expect(notPrevented).toBe(true);
    expect(h.upload).not.toHaveBeenCalled();
  });

  it("upuszczenie pliku w trakcie wysyłki nie oddaje strony przeglądarce", async () => {
    let finish = (value: ClubPostMediaAttachment): void => void value;
    h.upload.mockImplementation(
      () =>
        new Promise<ClubPostMediaAttachment>((resolve) => {
          finish = resolve;
        }),
    );
    const { container } = renderWithQueryClient(
      <ClubPostComposer clubId={CLUB_IDS.club} canPost />,
    );
    chooseFiles(container, [new File(["a"], "raport.pdf", { type: "application/pdf" })]);
    await waitFor(() => expect(mediaButton()).toBeDisabled());

    const composer = screen.getByTestId("club-post-composer");
    const dropped = fireEvent.drop(composer, {
      dataTransfer: {
        types: ["Files"],
        files: [new File(["b"], "drugi.png", { type: "image/png" })],
      },
    });
    // Domyślna akcja (otwarcie pliku zamiast strony) zablokowana, drugi plik pominięty.
    expect(dropped).toBe(false);
    expect(h.upload).toHaveBeenCalledTimes(1);

    finish(attachment());
    await screen.findByText("raport.pdf");
  });
});

describe("ClubPostComposer - klawiatura", () => {
  it("Cmd+Enter i Ctrl+Enter wysyłają wpis", async () => {
    renderWithQueryClient(<ClubPostComposer clubId={CLUB_IDS.club} canPost />);
    const field = typeBody("Wysyłka skrótem");
    fireEvent.keyDown(field, { key: "Enter", metaKey: true });
    await waitFor(() => expect(clubRpc.callsFor(CREATE_RPC)).toHaveLength(1));

    typeBody("Druga wysyłka skrótem");
    fireEvent.keyDown(bodyField(), { key: "Enter", ctrlKey: true });
    await waitFor(() => expect(clubRpc.callsFor(CREATE_RPC)).toHaveLength(2));
  });

  it("Ctrl+Enter przy pustym polu nie wysyła pustego wpisu", () => {
    renderWithQueryClient(<ClubPostComposer clubId={CLUB_IDS.club} canPost />);
    fireEvent.keyDown(bodyField(), { key: "Enter", ctrlKey: true });
    expect(clubRpc.callsFor(CREATE_RPC)).toHaveLength(0);
  });

  it("Enter na punktorze dopisuje kolejny punktor i przestawia karetkę", () => {
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      callback(0);
      return 0;
    });
    renderWithQueryClient(<ClubPostComposer clubId={CLUB_IDS.club} canPost />);
    const field = typeBody("- alfa");
    field.selectionStart = field.value.length;
    field.selectionEnd = field.value.length;

    fireEvent.keyDown(field, { key: "Enter" });

    expect(bodyField().value).toBe("- alfa\n- ");
    expect(bodyField().selectionStart).toBe("- alfa\n- ".length);
    expect(clubRpc.callsFor(CREATE_RPC)).toHaveLength(0);
  });

  it("gdy przeglądarka nie zgłasza zaznaczenia, autoformat liczy od końca treści", () => {
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      callback(0);
      return 0;
    });
    renderWithQueryClient(<ClubPostComposer clubId={CLUB_IDS.club} canPost />);
    const field = typeBody("1. alfa");
    // Zaznaczenie bywa `null` w polach, które go nie raportują - kompozytor ma
    // wtedy przyjąć koniec treści, a nie wywalić się na `null`.
    Object.defineProperty(field, "selectionStart", { value: null, configurable: true });
    Object.defineProperty(field, "selectionEnd", { value: null, configurable: true });

    fireEvent.keyDown(field, { key: "Enter" });

    expect(bodyField().value).toBe("1. alfa\n2. ");
  });

  it("zwykły znak nie przechodzi przez autoformat", () => {
    renderWithQueryClient(<ClubPostComposer clubId={CLUB_IDS.club} canPost />);
    const field = typeBody("- alfa");
    field.selectionStart = field.value.length;
    field.selectionEnd = field.value.length;

    fireEvent.keyDown(field, { key: "a" });

    expect(bodyField().value).toBe("- alfa");
  });
});

describe("ClubInlineEditor - reguła zapisu", () => {
  const saveButton = (): HTMLElement =>
    screen.getByRole("button", { name: translateKey("common.save") });
  const cancelButton = (): HTMLElement =>
    screen.getByRole("button", { name: translateKey("common.cancel") });

  it("odpowiedź nie ma pola tytułu, a jej zapis nie niesie klucza tytułu", () => {
    const onSave =
      vi.fn<(patch: { title?: string; body: string; reason: string | null }) => void>();
    render(
      <ClubInlineEditor
        idPrefix="reply-1"
        initialBody="Pierwotna treść odpowiedzi"
        showReason={false}
        pending={false}
        onCancel={vi.fn()}
        onSave={onSave}
      />,
    );
    expect(screen.queryByLabelText(translateKey("club.editor.titleLabel"))).toBeNull();
    expect(screen.queryByLabelText(translateKey("club.editor.reasonLabel"))).toBeNull();

    fireEvent.change(screen.getByLabelText(translateKey("club.editor.bodyLabel")), {
      target: { value: "Poprawiona treść odpowiedzi" },
    });
    fireEvent.click(saveButton());

    expect(onSave).toHaveBeenCalledWith({ body: "Poprawiona treść odpowiedzi", reason: null });
    expect(onSave.mock.calls[0]?.[0]).not.toHaveProperty("title");
  });

  it("treść krótsza niż dziesięć znaków oraz brak zmiany blokują zapis", () => {
    render(
      <ClubInlineEditor
        idPrefix="reply-1"
        initialBody="Pierwotna treść odpowiedzi"
        showReason={false}
        pending={false}
        onCancel={vi.fn()}
        onSave={vi.fn()}
      />,
    );
    expect(saveButton()).toBeDisabled();

    const field = screen.getByLabelText(translateKey("club.editor.bodyLabel"));
    fireEvent.change(field, { target: { value: "za krótko" } });
    expect(saveButton()).toBeDisabled();

    fireEvent.change(field, { target: { value: "  Pierwotna treść odpowiedzi  " } });
    expect(saveButton()).toBeDisabled();
  });

  it("wątek wymaga tytułu od trzech znaków, a sama zmiana tytułu wystarczy do zapisu", () => {
    const onSave =
      vi.fn<(patch: { title?: string; body: string; reason: string | null }) => void>();
    render(
      <ClubInlineEditor
        idPrefix="thread-1"
        initialTitle="Tytuł pierwotny"
        initialBody="Treść wątku o dłuższej formie"
        showReason={false}
        pending={false}
        onCancel={vi.fn()}
        onSave={onSave}
      />,
    );
    const title = screen.getByLabelText(translateKey("club.editor.titleLabel"));
    fireEvent.change(title, { target: { value: "ab" } });
    expect(saveButton()).toBeDisabled();

    fireEvent.change(title, { target: { value: "  Tytuł poprawiony  " } });
    expect(saveButton()).toBeEnabled();
    fireEvent.click(saveButton());

    expect(onSave).toHaveBeenCalledWith({
      title: "Tytuł poprawiony",
      body: "Treść wątku o dłuższej formie",
      reason: null,
    });
  });

  it("moderacja podaje powód, a powód z samych spacji schodzi do null", () => {
    const onSave =
      vi.fn<(patch: { title?: string; body: string; reason: string | null }) => void>();
    render(
      <ClubInlineEditor
        idPrefix="thread-1"
        initialBody="Treść cudzego wpisu do korekty"
        showReason
        pending={false}
        onCancel={vi.fn()}
        onSave={onSave}
      />,
    );
    fireEvent.change(screen.getByLabelText(translateKey("club.editor.bodyLabel")), {
      target: { value: "Treść cudzego wpisu po korekcie" },
    });
    const reason = screen.getByLabelText(translateKey("club.editor.reasonLabel"));
    fireEvent.change(reason, { target: { value: "   " } });
    fireEvent.click(saveButton());
    expect(onSave).toHaveBeenLastCalledWith({
      body: "Treść cudzego wpisu po korekcie",
      reason: null,
    });

    fireEvent.change(reason, { target: { value: "  mowa nienawiści  " } });
    fireEvent.click(saveButton());
    expect(onSave).toHaveBeenLastCalledWith({
      body: "Treść cudzego wpisu po korekcie",
      reason: "mowa nienawiści",
    });
    expect(screen.getByText(translateKey("club.editor.reasonHint"))).toBeInTheDocument();
  });

  it("trwający zapis blokuje pola, oba przyciski i pokazuje kręciołek", () => {
    const { container } = render(
      <ClubInlineEditor
        idPrefix="thread-1"
        initialTitle="Tytuł pierwotny"
        initialBody="Treść wątku o dłuższej formie"
        showReason
        pending
        onCancel={vi.fn()}
        onSave={vi.fn()}
      />,
    );
    expect(screen.getByLabelText(translateKey("club.editor.titleLabel"))).toBeDisabled();
    expect(screen.getByLabelText(translateKey("club.editor.bodyLabel"))).toBeDisabled();
    expect(screen.getByLabelText(translateKey("club.editor.reasonLabel"))).toBeDisabled();
    expect(saveButton()).toBeDisabled();
    expect(cancelButton()).toBeDisabled();
    expect(container.querySelector(".animate-spin")).not.toBeNull();
  });

  it("anulowanie oddaje decyzję rodzicowi", () => {
    const onCancel = vi.fn<() => void>();
    render(
      <ClubInlineEditor
        idPrefix="reply-1"
        initialBody="Pierwotna treść odpowiedzi"
        showReason={false}
        pending={false}
        onCancel={onCancel}
        onSave={vi.fn()}
      />,
    );
    fireEvent.click(cancelButton());
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("świeższa treść z zewnątrz nadpisuje formularz", () => {
    const { rerender } = render(
      <ClubInlineEditor
        idPrefix="thread-1"
        initialTitle="Tytuł pierwotny"
        initialBody="Treść wątku o dłuższej formie"
        showReason={false}
        pending={false}
        onCancel={vi.fn()}
        onSave={vi.fn()}
      />,
    );
    fireEvent.change(screen.getByLabelText(translateKey("club.editor.bodyLabel")), {
      target: { value: "Moja lokalna kopia treści" },
    });

    rerender(
      <ClubInlineEditor
        idPrefix="thread-1"
        initialTitle="Tytuł po korekcie moderatora"
        initialBody="Treść po korekcie moderatora"
        showReason={false}
        pending={false}
        onCancel={vi.fn()}
        onSave={vi.fn()}
      />,
    );

    expect(screen.getByLabelText(translateKey("club.editor.titleLabel"))).toHaveValue(
      "Tytuł po korekcie moderatora",
    );
    expect(screen.getByLabelText(translateKey("club.editor.bodyLabel"))).toHaveValue(
      "Treść po korekcie moderatora",
    );
  });
});
