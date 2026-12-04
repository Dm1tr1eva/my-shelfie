import { describe, it, expect, vi, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { render, screen } from "@testing-library/react";
import { AppNav } from "@/components/app-nav";
import { Drawer } from "@/components/drawer";
import { MobileHeader } from "@/components/mobile-header";
import { PrivacyContent } from "@/components/privacy-content";
import { PublicHeader } from "@/components/public-header";
import { mockApi, renderApp } from "@/test/helpers";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/library",
}));

const css = readFileSync(path.resolve(import.meta.dirname, "globals.css"), "utf8");
const HEADER = "var(--spacing-header)";

function classesUpTo(element: HTMLElement, stop: HTMLElement) {
  const found: string[] = [];
  for (let node: HTMLElement | null = element; node && node !== stop.parentElement;) {
    found.push(...node.classList);
    node = node.parentElement;
  }
  return found;
}

describe("the sticky header", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([
    ["the app header", () => <AppNav />],
    ["the phone header", () => <MobileHeader />],
    ["the public header", () => <PublicHeader showSignIn />],
  ])("%s sticks to the top above the page and takes its height from the header token", (_, ui) => {
    mockApi(() => undefined);
    renderApp(ui());

    const header = screen.getByRole("banner");
    expect(header).toHaveClass("sticky", "top-0", "z-40");
    expect(header.querySelector(".h-header") ?? header).toHaveClass("h-header");
  });

  it("has one height token, 56px on a phone and 68px from 768px", () => {
    expect(css).toMatch(/@theme\s*\{[^}]*--spacing-header:\s*3\.5rem;/);
    const wide = /@media \(min-width: 48rem\)\s*\{\s*:root\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(wide).toMatch(/--spacing-header:\s*4\.25rem;/);
  });

  it("keeps whatever the page scrolls to, by focus or by an anchor, below the header", () => {
    const targets = /:where\(main, footer\)\s*:where\(([^)]*\[[^\]]*\][^)]*)\)\s*\{([^}]*)\}/.exec(
      css,
    );
    const selectors = (targets?.[1] ?? "").split(",").map((part) => part.trim());

    expect(selectors).toEqual(
      expect.arrayContaining(["a[href]", "button", "input", "summary", "[tabindex]", "[id]"]),
    );
    expect(targets?.[2]).toContain(`scroll-margin-top: calc(${HEADER} + 1rem)`);
  });

  it("leaves scroll-padding-top off the page, so opening an overlay does not scroll the page under it to the top", () => {
    expect(css).not.toMatch(/scroll-padding-top/);
  });

  it("keeps the privacy page's contents below the header while they stick", () => {
    render(<PrivacyContent />);

    const contents = screen.getByRole("navigation", { name: "On this page" });
    expect(contents).toHaveClass(`lg:top-[calc(${HEADER.replace(/ /g, "")}+1.5rem)]`);
  });
});

describe("a window whose height changes", () => {
  it("stands at a fixed top under the header instead of being centred", () => {
    render(
      <Drawer centered label="Add a book" header={<h2>Add a book</h2>} onClose={() => {}}>
        <input aria-label="Search" />
      </Drawer>,
    );

    const dialog = screen.getByRole("dialog", { name: "Add a book" });
    const layout = classesUpTo(dialog, dialog.parentElement as HTMLElement);

    expect(layout).toContain("md:items-start");
    expect(
      layout.filter((name) => /(^|:)(items-center|my-auto|place-items-center)$/.test(name)),
    ).toEqual([]);
    expect(
      layout.some((name) => name.startsWith("md:pt-") && name.includes("--spacing-header")),
    ).toBe(true);
  });

  it("takes the height of its content up to a cap from 768px and scrolls inside past it", () => {
    render(
      <Drawer centered label="Add a book" header={<h2>Add a book</h2>} onClose={() => {}}>
        <input aria-label="Search" />
      </Drawer>,
    );

    const dialog = screen.getByRole("dialog", { name: "Add a book" });
    const heights = [...dialog.classList].filter((name) => /^md:(min-|max-)?h-/.test(name));
    const body = screen.getByRole("textbox", { name: "Search" }).parentElement as HTMLElement;

    expect(heights).toEqual(["md:h-auto", "md:max-h-[calc(100dvh-7rem)]"]);
    expect(body).toHaveClass("min-h-0", "flex-1", "overflow-y-auto");
  });
});
