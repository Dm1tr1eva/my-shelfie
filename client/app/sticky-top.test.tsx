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

function rule(selector: string, inside = css) {
  const match = new RegExp(`(?:^|\\n)\\s*${selector}\\s*\\{([^}]*)\\}`).exec(inside);
  return match?.[1] ?? "";
}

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
    expect(rule("html")).toContain(`scroll-padding-top: calc(${HEADER} + 1rem)`);
  });

  it("keeps the privacy page's contents below the header while they stick", () => {
    render(<PrivacyContent />);

    const contents = screen.getByRole("navigation", { name: "On this page" });
    expect(contents).toHaveClass(`lg:top-[calc(${HEADER.replace(/ /g, "")}+1.5rem)]`);
  });
});

describe("a window whose height changes", () => {
  it("stands at a fixed top under the header and grows down instead of being centred", () => {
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
});
