import { afterEach, describe, it, expect, vi } from "vitest";
import { fireEvent, render } from "@testing-library/react";
import { BookCover } from "./book-cover";

const GOOGLE_COVER =
  "https://books.google.com/books/content?id=vol1&printsec=frontcover&img=1&zoom=1&edge=curl&source=gbs_api";
const SMALL_COVER =
  "https://books.google.com/books/content?id=vol1&printsec=frontcover&img=1&zoom=1&source=gbs_api";
const LARGE_COVER = `${SMALL_COVER}&fife=w400-h600`;

function loadAt(image: HTMLImageElement, width: number, height: number) {
  Object.defineProperty(image, "naturalWidth", { value: width, configurable: true });
  Object.defineProperty(image, "naturalHeight", { value: height, configurable: true });
  fireEvent.load(image);
}

describe("BookCover from Google Books", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("asks Google for a larger cover, without the page curl", () => {
    const { container } = render(<BookCover title="Dune" url={GOOGLE_COVER} />);

    expect(container.querySelector("img")).toHaveAttribute("src", LARGE_COVER);
  });

  it("asks for a larger cover from Google's books site in another country too", () => {
    const { container } = render(
      <BookCover title="Dune" url="https://books.google.com.ua/books/content?id=vol1&zoom=1" />,
    );

    expect(container.querySelector("img")).toHaveAttribute(
      "src",
      "https://books.google.com.ua/books/content?id=vol1&zoom=1&fife=w400-h600",
    );
  });

  it("asks for a larger cover from the publisher path of Google's books site, without the page curl", () => {
    const { container } = render(
      <BookCover
        title="Dune"
        url="https://books.google.com/books/publisher/content?id=vol1&zoom=1&edge=curl"
      />,
    );

    expect(container.querySelector("img")).toHaveAttribute(
      "src",
      "https://books.google.com/books/publisher/content?id=vol1&zoom=1&fife=w400-h600",
    );
  });

  it("keeps the smallest cover as Google gives it", () => {
    const { container } = render(<BookCover title="Dune" small url={GOOGLE_COVER} />);

    expect(container.querySelector("img")).toHaveAttribute("src", SMALL_COVER);
  });

  it("leaves a cover pasted from another site as it is", () => {
    const pasted = "https://covers.example.com/books/content?id=vol1&zoom=1&edge=curl";
    const { container } = render(<BookCover title="Dune" url={pasted} />);

    expect(container.querySelector("img")).toHaveAttribute("src", pasted);
  });

  it("keeps the drawn cover until the larger cover has loaded, then shows it", () => {
    const { container } = render(<BookCover title="Dune" url={GOOGLE_COVER} />);
    const image = container.querySelector("img")!;

    expect(container.querySelector("[aria-hidden='true']")).not.toBeNull();
    expect(image).toHaveClass("opacity-0");
    expect(image).not.toHaveAttribute("data-large-cover");
    loadAt(image, 400, 614);

    expect(image).toHaveAttribute("src", LARGE_COVER);
    expect(image).toHaveClass("opacity-100");
    expect(image).toHaveAttribute("data-large-cover");
  });

  it("keeps a larger cover that fills the box by its height", () => {
    const { container } = render(<BookCover title="Dune" url={GOOGLE_COVER} />);
    const image = container.querySelector("img")!;

    loadAt(image, 391, 600);

    expect(image).toHaveAttribute("src", LARGE_COVER);
    expect(image).toHaveClass("opacity-100");
  });

  it("goes back to Google's small cover when the larger one comes back as a small scan", () => {
    const { container } = render(<BookCover title="Dune" url={GOOGLE_COVER} />);
    const image = container.querySelector("img")!;

    loadAt(image, 300, 473);

    expect(image).toHaveAttribute("src", SMALL_COVER);
    expect(image).toHaveClass("opacity-0");
    expect(image).not.toHaveAttribute("data-large-cover");
    loadAt(image, 128, 202);
    expect(image).toHaveAttribute("src", SMALL_COVER);
    expect(image).toHaveClass("opacity-100");
    expect(image).not.toHaveAttribute("data-large-cover");
  });

  it("goes back to Google's small cover when the larger one fails to load", () => {
    const { container } = render(<BookCover title="Dune" url={GOOGLE_COVER} />);
    const image = container.querySelector("img")!;

    fireEvent.error(image);

    expect(image).toHaveAttribute("src", SMALL_COVER);
    loadAt(image, 128, 202);
    expect(image).toHaveClass("opacity-100");
  });

  it("offers a larger cover that passed to be enlarged, with an even larger one for that", () => {
    const onLargeCover = vi.fn();
    const { container } = render(
      <BookCover title="Dune" url={GOOGLE_COVER} onLargeCover={onLargeCover} />,
    );

    expect(onLargeCover).not.toHaveBeenCalledWith(expect.objectContaining({ src: LARGE_COVER }));
    loadAt(container.querySelector("img")!, 400, 614);

    expect(onLargeCover).toHaveBeenLastCalledWith({
      src: LARGE_COVER,
      enlarged: `${SMALL_COVER}&fife=w800-h1200`,
    });
  });

  it("offers nothing to enlarge when the larger cover comes back as a small scan", () => {
    const onLargeCover = vi.fn();
    const { container } = render(
      <BookCover title="Dune" url={GOOGLE_COVER} onLargeCover={onLargeCover} />,
    );
    const image = container.querySelector("img")!;

    loadAt(image, 300, 473);
    loadAt(image, 128, 202);

    expect(onLargeCover).not.toHaveBeenCalledWith(expect.objectContaining({ src: LARGE_COVER }));
  });

  it("takes the offer back when the book's cover changes", () => {
    const onLargeCover = vi.fn();
    const { container, rerender } = render(
      <BookCover title="Dune" url={GOOGLE_COVER} onLargeCover={onLargeCover} />,
    );
    loadAt(container.querySelector("img")!, 400, 614);

    rerender(
      <BookCover
        title="Dune"
        url="https://covers.example.com/dune.jpg"
        onLargeCover={onLargeCover}
      />,
    );

    expect(onLargeCover).toHaveBeenLastCalledWith(null);
  });

  it("shows a cover that had already loaded before the page came alive", () => {
    vi.spyOn(HTMLImageElement.prototype, "complete", "get").mockReturnValue(true);
    vi.spyOn(HTMLImageElement.prototype, "naturalWidth", "get").mockReturnValue(400);
    vi.spyOn(HTMLImageElement.prototype, "naturalHeight", "get").mockReturnValue(614);

    const { container } = render(<BookCover title="Dune" url={GOOGLE_COVER} />);
    const image = container.querySelector("img")!;

    expect(image).toHaveAttribute("src", LARGE_COVER);
    expect(image).toHaveClass("opacity-100");
  });

  it("goes back to the small cover when a small scan had loaded before the page came alive", () => {
    vi.spyOn(HTMLImageElement.prototype, "complete", "get").mockReturnValue(true);
    vi.spyOn(HTMLImageElement.prototype, "naturalWidth", "get").mockReturnValue(300);
    vi.spyOn(HTMLImageElement.prototype, "naturalHeight", "get").mockReturnValue(473);

    const { container } = render(<BookCover title="Dune" url={GOOGLE_COVER} />);

    expect(container.querySelector("img")).toHaveAttribute("src", SMALL_COVER);
  });

  it("goes back to the small cover when the larger one had failed before the page came alive, and keeps the drawn cover meanwhile", () => {
    vi.spyOn(HTMLImageElement.prototype, "complete", "get").mockReturnValue(true);
    vi.spyOn(HTMLImageElement.prototype, "naturalWidth", "get").mockReturnValue(0);

    const { container } = render(<BookCover title="Dune" url={GOOGLE_COVER} />);
    const image = container.querySelector("img")!;

    expect(image).toHaveAttribute("src", SMALL_COVER);
    expect(image).toHaveClass("opacity-0");
    expect(container.querySelector("[aria-hidden='true']")).not.toBeNull();
  });

  it("asks for the larger cover again when the book's cover changes", () => {
    const { container, rerender } = render(<BookCover title="Dune" url={GOOGLE_COVER} />);
    fireEvent.error(container.querySelector("img")!);

    rerender(
      <BookCover
        title="Dune"
        url="https://books.google.com/books/content?id=vol2&zoom=1&edge=curl"
      />,
    );

    expect(container.querySelector("img")).toHaveAttribute(
      "src",
      "https://books.google.com/books/content?id=vol2&zoom=1&fife=w400-h600",
    );
  });
});

describe("BookCover", () => {
  it("leaves a cover address that has no page curl as it is", () => {
    const { container } = render(
      <BookCover title="Dune" url="https://books.google.com/cover?id=vol1" />,
    );

    expect(container.querySelector("img")).toHaveAttribute(
      "src",
      "https://books.google.com/cover?id=vol1",
    );
  });

  it("keeps the drawn cover under a revealed image until the image has loaded, then shows it", () => {
    const { container } = render(
      <BookCover title="Корона з попелу" url="https://books.google.com/cover?id=vol1" reveal />,
    );
    const image = container.querySelector("img")!;

    expect(container.querySelector("[aria-hidden='true']")).not.toBeNull();
    expect(image).toHaveClass("opacity-0");
    fireEvent.load(image);
    expect(image).toHaveClass("opacity-100");
  });

  it("hides a new revealed image until it has loaded too", () => {
    const { container, rerender } = render(
      <BookCover title="Корона з попелу" url="https://books.google.com/cover?id=vol1" reveal />,
    );
    fireEvent.load(container.querySelector("img")!);

    rerender(
      <BookCover title="Корона з попелу" url="https://books.google.com/cover?id=vol2" reveal />,
    );
    const image = container.querySelector("img")!;

    expect(image).toHaveAttribute("src", "https://books.google.com/cover?id=vol2");
    expect(image).toHaveClass("opacity-0");
    fireEvent.load(image);
    expect(image).toHaveClass("opacity-100");
  });

  it("draws a cover with the real title instead of an image when there is no cover", () => {
    const { container, getByText } = render(<BookCover title="Корона з попелу" />);

    expect(container.querySelector("img")).toBeNull();
    expect(getByText("Корона з попелу")).toBeInTheDocument();
    expect(container.querySelector("[aria-hidden='true']")).not.toBeNull();
  });

  it("gives the same book the same colour every time and spreads books over the palette", () => {
    const colourOf = (title: string) => {
      const { container } = render(<BookCover title={title} />);
      return (container.querySelector("[aria-hidden='true']") as HTMLElement).className.match(
        /bg-\w+ text-\w+/,
      )?.[0];
    };
    const titles = Array.from({ length: 40 }, (_, index) => `Book number ${index}`);
    const colours = new Set(titles.map(colourOf));

    expect(colourOf("Dune")).toBe(colourOf("Dune"));
    expect(colours.size).toBeGreaterThan(3);
  });

  it("marks the cover as a paper book or an e-book in words as well as in the icon", () => {
    const { getByRole, queryByRole, rerender } = render(<BookCover title="Dune" format="paper" />);

    expect(getByRole("img", { name: "Paper book" })).toBeInTheDocument();
    expect(queryByRole("img", { name: "E-book" })).toBeNull();

    rerender(<BookCover title="Dune" format="ebook" />);

    expect(getByRole("img", { name: "E-book" })).toBeInTheDocument();
    expect(queryByRole("img", { name: "Paper book" })).toBeNull();
  });

  it("marks an audiobook as one", () => {
    const { getByRole } = render(<BookCover title="Dune" format="audio" />);

    expect(getByRole("img", { name: "Audiobook" })).toBeInTheDocument();
  });

  it("draws no format mark when the format is not given", () => {
    const { queryByRole } = render(<BookCover title="Dune" />);

    expect(queryByRole("img")).toBeNull();
  });

  it("labels the cover with its number in the series when one is given", () => {
    const { getByText, queryByText, rerender } = render(<BookCover title="Dune" number={3} />);

    expect(getByText("#3")).toBeInTheDocument();

    rerender(<BookCover title="Dune" />);

    expect(queryByText("#3")).toBeNull();
  });
});
