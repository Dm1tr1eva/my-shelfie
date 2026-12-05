import { afterEach, describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { CoverLightbox } from "./cover-lightbox";
import { finishAnimation, pretendAnimations } from "@/test/helpers";

const COVER = {
  src: "https://books.google.com/books/content?id=vol1&zoom=1&fife=w400-h600",
  enlarged: "https://books.google.com/books/content?id=vol1&zoom=1&fife=w800-h1200",
};

function Harness({ onClose = () => {} }: { onClose?: () => void }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open the cover larger
      </button>
      {open && (
        <CoverLightbox
          cover={COVER}
          title="Dune"
          onClose={() => {
            onClose();
            setOpen(false);
          }}
        />
      )}
    </>
  );
}

function open() {
  const opener = screen.getByRole("button", { name: "Open the cover larger" });
  opener.focus();
  fireEvent.click(opener);
  return opener;
}

function images() {
  return [...screen.getByRole("dialog").querySelectorAll("img")];
}

describe("CoverLightbox", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("opens over the page, named after the book, with the focus on Close", () => {
    render(<Harness />);
    open();

    const dialog = screen.getByRole("dialog", { name: "Dune" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(screen.getByRole("img", { name: "Dune" })).toHaveAttribute("src", COVER.src);
    expect(screen.getByRole("button", { name: "Close" })).toHaveFocus();
  });

  it("keeps the focus on Close when Tab or Shift+Tab is pressed", () => {
    render(<Harness />);
    open();
    const close = screen.getByRole("button", { name: "Close" });

    expect(fireEvent.keyDown(close, { key: "Tab" })).toBe(false);
    expect(close).toHaveFocus();
    expect(fireEvent.keyDown(close, { key: "Tab", shiftKey: true })).toBe(false);
    expect(close).toHaveFocus();
  });

  it("rings Close in a light colour, since the navy ring would vanish on the dark scrim", () => {
    render(<Harness />);
    open();

    expect(screen.getByRole("button", { name: "Close" })).toHaveClass("focus-visible:outline-page");
  });

  it("shows the cover it already has at once and the enlarged one over it once that has loaded", () => {
    render(<Harness />);
    open();
    const [shown, enlarged] = images();

    expect(shown).toHaveAttribute("src", COVER.src);
    expect(enlarged).toHaveAttribute("src", COVER.enlarged);
    expect(enlarged).toHaveClass("opacity-0");

    fireEvent.load(enlarged);

    expect(enlarged).toHaveClass("opacity-100");
  });

  it("keeps the cover it already has when the enlarged one fails to load", () => {
    render(<Harness />);
    open();

    fireEvent.error(images()[1]);

    expect(images()).toHaveLength(1);
    expect(images()[0]).toHaveAttribute("src", COVER.src);
  });

  it.each([
    ["Close is pressed", () => fireEvent.click(screen.getByRole("button", { name: "Close" }))],
    [
      "Escape is pressed",
      () => fireEvent.keyDown(screen.getByRole("button", { name: "Close" }), { key: "Escape" }),
    ],
    ["the scrim is clicked", () => fireEvent.click(screen.getByRole("dialog"))],
    ["the cover itself is clicked", () => fireEvent.click(images()[0])],
  ])("closes when %s and gives the focus back to the cover", (_, act) => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);
    const opener = open();

    act();

    expect(onClose).toHaveBeenCalledOnce();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it("stays open when the second click of the double-click that opened it lands on it", () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);
    open();

    fireEvent.click(images()[0], { detail: 2 });

    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("keeps Escape from reaching anything underneath, even when the focus has left the lightbox", () => {
    const underneath = vi.fn();
    document.addEventListener("keydown", underneath);
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);
    open();
    screen.getByRole("button", { name: "Close" }).blur();

    fireEvent.keyDown(document.body, { key: "Escape" });

    document.removeEventListener("keydown", underneath);
    expect(underneath).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("fades away before it closes", () => {
    pretendAnimations();
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);
    open();

    fireEvent.click(screen.getByRole("button", { name: "Close" }));

    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveClass("animate-fade-out");
    expect(onClose).not.toHaveBeenCalled();
    finishAnimation(dialog);
    expect(onClose).toHaveBeenCalledOnce();
  });
});
