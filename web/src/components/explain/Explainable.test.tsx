import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { ExplainableLabel, ExplainableScore } from "@/components/explain/Explainable";
import { LocaleProvider } from "@/i18n/LocaleContext";

function renderWithLocale(ui: React.ReactNode, locale: "tr" | "en" = "tr") {
  window.localStorage.setItem("deeptech-radar.locale", locale);
  return render(<LocaleProvider>{ui}</LocaleProvider>);
}

describe("ExplainableLabel and ExplainableScore", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("opens on hover/focus and closes on mouseLeave when not pinned", () => {
    renderWithLocale(<ExplainableLabel metricKey="similarity">Benzerlik</ExplainableLabel>);

    const trigger = screen.getByRole("button", { name: /Benzerlik/ });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    fireEvent.mouseEnter(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("data-explain-popover", "similarity");
    expect(dialog).toHaveTextContent("Ne ölçer:");
    expect(dialog).toHaveTextContent("Nasıl hesaplanır:");
    expect(dialog).toHaveTextContent("Nasıl yorumlanır:");

    fireEvent.mouseLeave(trigger);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("pins open on click and closes on Escape or outside mousedown", () => {
    renderWithLocale(
      <div>
        <button type="button">Outside</button>
        <ExplainableLabel metricKey="compositeScore" />
      </div>,
    );

    const trigger = document.querySelector('[data-explain-key="compositeScore"]') as HTMLElement;
    expect(trigger).toBeTruthy();

    fireEvent.click(trigger);
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    // Moving the mouse away should keep the pinned popover visible
    fireEvent.mouseLeave(trigger);
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    // Escape closes the popover
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    // Re-open by click, then close via outside mousedown
    fireEvent.click(trigger);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.mouseDown(screen.getByRole("button", { name: "Outside" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("renders live score breakdown and evidence items in English without Turkish headings", () => {
    renderWithLocale(
      <ExplainableScore
        metricKey="whiteSpaceGap"
        breakdown={[
          { label: "Closest rival", detail: "LocalSec (20%)" },
          { label: "Gap formula", detail: "100% - 20% = 80%" },
        ]}
        evidence={[
          { label: "Public docs", href: "https://example.com/docs" },
          { label: "TUBITAK 1501" },
        ]}
      >
        80%
      </ExplainableScore>,
      "en",
    );

    const scoreBtn = document.querySelector('[data-explain-score="true"]') as HTMLElement;
    expect(scoreBtn).toHaveAttribute("data-explain-key", "whiteSpaceGap");
    fireEvent.click(scoreBtn);

    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("What it measures:");
    expect(dialog).toHaveTextContent("How it is calculated:");
    expect(dialog).toHaveTextContent("How to interpret:");
    expect(dialog).toHaveTextContent("Live score anatomy");
    expect(dialog).toHaveTextContent("Closest rival");
    expect(dialog).toHaveTextContent("100% - 20% = 80%");
    expect(dialog).toHaveTextContent("TUBITAK 1501");

    const link = screen.getByRole("link", { name: "Public docs" });
    expect(link).toHaveAttribute("href", "https://example.com/docs");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });
});
