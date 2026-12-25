// Cień elementu: gotowe stopnie z listy, własny zapis CSS dopiero na życzenie.
import { useState } from "react";
import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { selectWithOption } from "@/test/builder/panels";
import { ShadowField } from "../ShadowField";

vi.mock("react-i18next", async () => (await import("@/test/i18nStub")).reactI18nextStub());
vi.mock("@/components/ui/select", async () => {
  const React = await import("react");
  return (await import("@/test/reactStubs")).radixSelectStub(React);
});

const CSS = "builder.shadowField.css";

function renderShadow(initial?: string) {
  const onChange = vi.fn();
  function Host() {
    const [value, setValue] = useState(initial);
    return (
      <ShadowField
        label="Cień"
        value={value}
        onChange={(next) => {
          setValue(next);
          onChange(next);
        }}
      />
    );
  }
  render(<Host />);
  return onChange;
}
const choose = (value: string) => fireEvent.change(selectWithOption("soft"), { target: { value } });

describe("ShadowField", () => {
  it("bez zapisu pokazuje „Brak” i nie pyta o CSS", () => {
    renderShadow();
    expect(selectWithOption("soft").value).toBe("none");
    expect(screen.queryByLabelText(CSS)).toBeNull();
  });

  it("gotowy stopień wraca po zapisie jako ten sam stopień", () => {
    const onChange = renderShadow();
    choose("strong");
    expect(onChange).toHaveBeenLastCalledWith(expect.stringMatching(/^0 16px 40px /));
    expect(selectWithOption("soft").value).toBe("strong");
    expect(screen.queryByLabelText(CSS)).toBeNull();
  });

  it("zapis spoza listy pokazuje się w całości i daje się poprawić", () => {
    const onChange = renderShadow("0 1px 2px red");
    expect(selectWithOption("soft").value).toBe("custom");
    expect(screen.getByLabelText<HTMLInputElement>(CSS).value).toBe("0 1px 2px red");
    fireEvent.change(screen.getByLabelText(CSS), { target: { value: "0 1px 2px blue" } });
    expect(onChange).toHaveBeenLastCalledWith("0 1px 2px blue");
  });

  it("„Własny” otwiera pole z obecnym cieniem i nic jeszcze nie zapisuje", () => {
    const onChange = renderShadow();
    choose("medium");
    const [medium] = onChange.mock.lastCall ?? [];
    choose("custom");
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText<HTMLInputElement>(CSS).value).toBe(medium);
  });

  it("„Brak” zdejmuje także własny zapis", () => {
    const onChange = renderShadow("0 1px 2px red");
    choose("none");
    expect(onChange).toHaveBeenLastCalledWith(undefined);
    expect(screen.queryByLabelText(CSS)).toBeNull();
  });
});
