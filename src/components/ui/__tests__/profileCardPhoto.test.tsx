// Portret w karcie autora zajmuje do 720 px: bez zdjęcia stoi tam sylwetka, a po usunięciu
// pliku z biblioteki mediów stała ikona zepsutego obrazu.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProfileCard } from "@/components/ui/profile-card";

vi.mock("@tanstack/react-router", () => ({ useRouter: () => ({}) }));
afterEach(cleanup);

const card = (imageUrl: string) => (
  <ProfileCard name="Anna Nowak" imageUrl={imageUrl} socials={[]} profileHref={null} />
);

describe("zdjęcie w karcie autora", () => {
  it("bez pliku zostaje sylwetka, a nowe zdjęcie znów się wczytuje", () => {
    const { rerender, container } = render(card("/usuniete.jpg"));
    for (const img of screen.getAllByRole("img", { name: "Anna Nowak" })) fireEvent.error(img);
    expect(screen.queryByRole("img", { name: "Anna Nowak" })).toBeNull();
    expect(container.querySelector("svg.text-muted-foreground")).not.toBeNull();

    rerender(card("/nowe.jpg"));
    expect(screen.getAllByRole("img", { name: "Anna Nowak" })[0]).toHaveAttribute(
      "src",
      "/nowe.jpg",
    );
  });
});
