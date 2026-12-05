import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { mockApi, renderApp, type Call } from "@/test/helpers";
import { useBookActions } from "@/lib/books";
import { resetLocale, setLocale } from "@/lib/i18n";
import type { WishlistBookRow, WishlistGroup, WishlistSeriesRow } from "@/lib/wishlist";
import { Wishlist } from "./wishlist";

vi.mock("next/navigation", async () => {
  const { useSyncExternalStore } = await import("react");
  const subscribe = (onChange: () => void) => {
    window.addEventListener("popstate", onChange);
    window.addEventListener("test:history", onChange);
    return () => {
      window.removeEventListener("popstate", onChange);
      window.removeEventListener("test:history", onChange);
    };
  };
  return {
    useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
    useSearchParams: () =>
      new URLSearchParams(useSyncExternalStore(subscribe, () => window.location.search)),
    usePathname: () => useSyncExternalStore(subscribe, () => window.location.pathname),
  };
});

for (const method of ["pushState", "replaceState"] as const) {
  const original = window.history[method].bind(window.history);
  window.history[method] = (...args: Parameters<History["pushState"]>) => {
    original(...args);
    window.dispatchEvent(new Event("test:history"));
  };
}

function MarkLooseRead() {
  const { updateBook } = useBookActions();
  return (
    <button type="button" onClick={() => void updateBook("loose", { status: "read" })}>
      Mark read elsewhere
    </button>
  );
}

function seriesRow(overrides: Partial<WishlistSeriesRow> = {}): WishlistSeriesRow {
  return {
    type: "series",
    id: "saga",
    title: "Saga of Ash",
    author: "A. Writer",
    status: "ongoing",
    desire: "high",
    segments: [
      { number: 1, state: "owned" },
      { number: 2, state: "owned" },
      { number: 3, state: "wanted" },
      { number: 4, state: "missing" },
    ],
    genres: ["Fantasy"],
    tropes: [],
    linkLanguages: ["uk"],
    linkKinds: ["ebook"],
    ...overrides,
  };
}

function bookRow(overrides: Partial<WishlistBookRow> = {}): WishlistBookRow {
  return {
    type: "book",
    id: "loose",
    title: "Loose Leaf",
    author: "Solo Person",
    desire: "someday",
    format: "paper",
    genres: ["Horror"],
    tropes: [],
    linkLanguages: [],
    linkKinds: [],
    ...overrides,
  };
}

const NEW_SERIES = seriesRow({
  id: "fresh",
  title: "Fresh Start",
  author: "B. Writer",
  desire: "normal",
  status: "complete",
  segments: [{ number: 1, state: "missing" }],
  genres: ["Romance"],
});

function groups(
  continuing = [seriesRow()],
  fresh = [NEW_SERIES],
  standalone = [bookRow()],
): WishlistGroup[] {
  return [
    { key: "continue", count: continuing.length, items: continuing },
    { key: "newSeries", count: fresh.length, items: fresh },
    { key: "standalone", count: standalone.length, items: standalone },
  ];
}

type Patch = { status?: number; wait?: Promise<unknown> };

function serve(list: WishlistGroup[] = groups(), patch: Patch = {}) {
  return mockApi((call) => {
    if (call.path === "/api/wishlist") return { body: { groups: list } };
    if (call.method === "PATCH") return { status: patch.status ?? 200, body: {}, wait: patch.wait };
    if (call.method === "GET") return { body: { books: [], series: [] } };
  });
}

function tab(name: string) {
  return screen.getByRole("tab", { name: new RegExp(`^${name}`) });
}

function rowTitles() {
  return within(screen.getByRole("tabpanel"))
    .queryAllByRole("heading", { level: 3 })
    .map((heading) => heading.textContent);
}

function tabNames() {
  return screen.getAllByRole("tab").map((item) => item.textContent);
}

function patches(calls: Call[]) {
  return calls.filter((call) => call.method === "PATCH");
}

function wishlistReads(calls: Call[]) {
  return calls.filter((call) => call.path === "/api/wishlist").length;
}

function heldPatches(replies: Array<{ status: number; held: boolean }>) {
  const releases: Array<() => void> = [];
  let saves = 0;
  const calls = mockApi((call) => {
    if (call.path === "/api/wishlist") return { body: { groups: groups() } };
    if (call.method === "PATCH") {
      const reply = replies[saves];
      saves += 1;
      if (!reply.held) return { status: reply.status, body: {} };
      const wait = new Promise<void>((resolve) => releases.push(resolve));
      return { status: reply.status, body: {}, wait };
    }
    if (call.method === "GET") return { body: { books: [], series: [] } };
  });
  return { calls, release: (index: number) => releases[index]() };
}

async function settle() {
  await act(() => new Promise((resolve) => setTimeout(resolve, 500)));
}

describe("Wishlist", () => {
  beforeEach(() => {
    window.history.replaceState(null, "", "/wishlist");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
    act(() => resetLocale());
  });

  it("shows the sections as tabs in the server's order, each with its count, the first one open", async () => {
    serve(groups([seriesRow(), seriesRow({ id: "second", title: "Second Saga" })]));
    renderApp(<Wishlist />);

    await screen.findByRole("tablist", { name: "Wishlist sections" });

    expect(
      screen.getAllByRole("tab").map((item) => item.getAttribute("id")?.split("-tab-")[1]),
    ).toEqual(["continue", "newSeries", "standalone"]);
    expect(tab("Continue a series")).toHaveAccessibleName("Continue a series 2");
    expect(tab("New series")).toHaveAccessibleName("New series 1");
    expect(tab("Standalone books")).toHaveAccessibleName("Standalone books 1");
    expect(tab("Continue a series")).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel")).toHaveAccessibleName(/^Continue a series/);
    expect(rowTitles()).toEqual(["Saga of Ash", "Second Saga"]);
    expect(
      within(screen.getByRole("tabpanel")).getAllByRole("img", { name: "Own 2 of 4" }),
    ).toHaveLength(2);
    expect(screen.getByRole("link", { name: "Saga of Ash, A. Writer" })).toHaveAttribute(
      "href",
      "/series/saga",
    );
    expect(screen.queryByRole("link", { name: "Loose Leaf, Solo Person" })).toBeNull();
  });

  it("opens the tab the address names and leaves the address alone until a tab is chosen", async () => {
    window.history.replaceState(null, "", "/wishlist?section=standalone");
    serve();
    renderApp(<Wishlist />);

    expect(await screen.findByRole("link", { name: "Loose Leaf, Solo Person" })).toHaveAttribute(
      "href",
      "/books/loose",
    );
    expect(tab("Standalone books")).toHaveAttribute("aria-selected", "true");
    expect(within(screen.getByRole("tabpanel")).queryByRole("img", { name: /Own/ })).toBeNull();
    expect(window.location.search).toBe("?section=standalone");
  });

  it("keeps the chosen tab under a book panel, whose address names no section, and after it closes", async () => {
    serve();
    renderApp(<Wishlist />);
    await screen.findByRole("tablist");
    fireEvent.click(tab("Standalone books"));

    act(() => window.history.pushState(null, "", "/books/loose"));

    expect(tab("Standalone books")).toHaveAttribute("aria-selected", "true");
    expect(rowTitles()).toEqual(["Loose Leaf"]);

    act(() => window.history.back());

    await waitFor(() => expect(window.location.pathname).toBe("/wishlist"));
    expect(tab("Standalone books")).toHaveAttribute("aria-selected", "true");
    expect(rowTitles()).toEqual(["Loose Leaf"]);
  });

  it("reads the tab once Back reaches the wishlist, after mounting under a book's address", async () => {
    window.history.replaceState(null, "", "/wishlist?section=standalone");
    window.history.pushState(null, "", "/books/loose");
    serve();
    renderApp(<Wishlist />);
    await screen.findByRole("tablist");

    act(() => window.history.back());

    await waitFor(() => expect(tab("Standalone books")).toHaveAttribute("aria-selected", "true"));
    fireEvent.click(tab("New series"));
    expect(tab("New series")).toHaveAttribute("aria-selected", "true");
    expect(rowTitles()).toEqual(["Fresh Start"]);
  });

  it("opens the first section with rows when the address names none or an unknown one", async () => {
    window.history.replaceState(null, "", "/wishlist?section=nonsense");
    serve(groups([], [NEW_SERIES], [bookRow()]));
    renderApp(<Wishlist />);

    await screen.findByRole("tablist");
    expect(tab("New series")).toHaveAttribute("aria-selected", "true");
    expect(rowTitles()).toEqual(["Fresh Start"]);
    expect(tab("Continue a series")).toHaveAccessibleName("Continue a series 0");
  });

  it("moves between tabs with the arrow keys, Home and End, putting each in the address", async () => {
    serve();
    renderApp(<Wishlist />);
    await screen.findByRole("tablist");
    const first = tab("Continue a series");
    expect(first).toHaveAttribute("tabindex", "0");
    expect(tab("New series")).toHaveAttribute("tabindex", "-1");

    fireEvent.keyDown(first, { key: "ArrowRight" });
    expect(tab("New series")).toHaveAttribute("aria-selected", "true");
    expect(tab("New series")).toHaveFocus();
    expect(tab("New series")).toHaveAttribute("tabindex", "0");
    expect(rowTitles()).toEqual(["Fresh Start"]);
    expect(window.location.search).toBe("?section=new");

    fireEvent.keyDown(tab("New series"), { key: "End" });
    expect(tab("Standalone books")).toHaveFocus();
    expect(window.location.search).toBe("?section=standalone");

    fireEvent.keyDown(tab("Standalone books"), { key: "ArrowRight" });
    expect(tab("Continue a series")).toHaveFocus();

    fireEvent.keyDown(tab("Continue a series"), { key: "ArrowLeft" });
    expect(tab("Standalone books")).toHaveFocus();

    fireEvent.keyDown(tab("Standalone books"), { key: "Home" });
    expect(tab("Continue a series")).toHaveAttribute("aria-selected", "true");
    expect(rowTitles()).toEqual(["Saga of Ash"]);
  });

  it("goes back to the previous tab with the browser's Back", async () => {
    serve();
    renderApp(<Wishlist />);
    await screen.findByRole("tablist");

    fireEvent.click(tab("Standalone books"));
    expect(rowTitles()).toEqual(["Loose Leaf"]);

    act(() => window.history.back());

    await waitFor(() => expect(tab("Continue a series")).toHaveAttribute("aria-selected", "true"));
    expect(rowTitles()).toEqual(["Saga of Ash"]);
  });

  it("keeps the search on screen in the address when a tab is opened after Back", async () => {
    serve();
    renderApp(<Wishlist />);
    const search = await screen.findByRole("searchbox", { name: "Search the wishlist" });

    fireEvent.click(tab("New series"));
    fireEvent.change(search, { target: { value: "x" } });
    expect(window.location.search).toBe("?section=new&q=x");
    act(() => window.history.back());
    await waitFor(() => expect(tab("Continue a series")).toHaveAttribute("aria-selected", "true"));
    expect(search).toHaveValue("x");

    fireEvent.click(tab("Standalone books"));

    expect(new URLSearchParams(window.location.search).get("q")).toBe("x");
    expect(new URLSearchParams(window.location.search).get("section")).toBe("standalone");
  });

  it("names each desire level on its pill", async () => {
    serve();
    renderApp(<Wishlist />);

    expect(
      await screen.findByRole("button", { name: "Desire: Very much. Tap to change" }),
    ).toHaveTextContent("Very much");
    fireEvent.click(tab("New series"));
    expect(screen.getByRole("button", { name: "Desire: Want. Tap to change" })).toBeVisible();
    fireEvent.click(tab("Standalone books"));
    expect(screen.getByRole("button", { name: "Desire: Someday. Tap to change" })).toBeVisible();
  });

  it("keeps an empty section as a tab that says what lands there", async () => {
    serve(groups([seriesRow()], [], [bookRow()]));
    renderApp(<Wishlist />);
    await screen.findByRole("tablist");

    expect(tab("New series")).toHaveAccessibleName("New series 0");
    fireEvent.click(tab("New series"));

    const panel = screen.getByRole("tabpanel");
    expect(within(panel).getByText("Series you have no books of yet land here.")).toBeVisible();
    expect(panel).toHaveAttribute("tabindex", "0");
  });

  it("shows one empty state with a way to add a book when nothing is wanted", async () => {
    serve(groups([], [], []));
    renderApp(<Wishlist />);

    expect(
      await screen.findByRole("heading", { name: "Your wishlist is empty" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Add a book" })).toHaveAttribute("href", "/add");
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.queryByRole("searchbox")).toBeNull();
  });

  it("shows a loading state, then an error with a retry that loads the list again", async () => {
    let fail = true;
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const calls = mockApi((call) => {
      if (call.path !== "/api/wishlist") return undefined;
      return fail
        ? { status: 500, body: { error: "Request failed" }, wait: held }
        : { body: { groups: groups() } };
    });
    renderApp(<Wishlist />);

    expect(await screen.findByText("Loading your wishlist…")).toBeInTheDocument();
    release();
    expect(await screen.findByText("Could not load your wishlist")).toBeInTheDocument();

    fail = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByRole("heading", { name: "Saga of Ash" })).toBeInTheDocument();
    expect(wishlistReads(calls)).toBe(2);
  });

  it("narrows every section by title or author, keeping the tab and counting the matches on the tabs", async () => {
    serve();
    renderApp(<Wishlist />);
    const search = await screen.findByRole("searchbox", { name: "Search the wishlist" });

    fireEvent.change(search, { target: { value: "solo" } });
    expect(tab("Continue a series")).toHaveAttribute("aria-selected", "true");
    expect(rowTitles()).toEqual([]);
    expect(tabNames()).toEqual([
      "Continue a seriesContinue 0",
      "New seriesNew 0",
      "Standalone booksStandalone 1",
    ]);
    expect(window.location.search).toBe("?q=solo");
    fireEvent.click(tab("Standalone books"));
    expect(rowTitles()).toEqual(["Loose Leaf"]);

    fireEvent.change(search, { target: { value: "fresh" } });
    fireEvent.click(tab("New series"));
    expect(rowTitles()).toEqual(["Fresh Start"]);

    fireEvent.change(search, { target: { value: "zzz" } });
    expect(screen.getByRole("heading", { name: "No books match" })).toBeInTheDocument();
  });

  it("keeps the server's newest-first order when a search or a filter narrows a section", async () => {
    window.history.replaceState(null, "", "/wishlist?section=standalone");
    serve(
      groups(
        [],
        [],
        [
          bookRow({ id: "zebra", title: "Zebra", author: "Kim", desire: "normal" }),
          bookRow({ id: "apple", title: "Apple", author: "Kim", desire: "high" }),
          bookRow({ id: "mango", title: "Mango", author: "Lee", genres: ["Poetry"] }),
          bookRow({ id: "banana", title: "Banana", author: "Kim" }),
        ],
      ),
    );
    renderApp(<Wishlist />);
    const search = await screen.findByRole("searchbox", { name: "Search the wishlist" });
    expect(rowTitles()).toEqual(["Zebra", "Apple", "Mango", "Banana"]);

    fireEvent.change(search, { target: { value: "kim" } });
    expect(rowTitles()).toEqual(["Zebra", "Apple", "Banana"]);

    fireEvent.change(search, { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Filters" }));
    const panel = screen.getByRole("dialog", { name: "Filters" });
    fireEvent.click(within(panel).getByRole("button", { name: "Horror" }));
    fireEvent.click(within(panel).getByRole("button", { name: "Show 3 results" }));
    expect(rowTitles()).toEqual(["Zebra", "Apple", "Banana"]);
  });

  it("stays on the chosen section under a search and says when it has no match", async () => {
    window.history.replaceState(null, "", "/wishlist?section=continue");
    serve();
    renderApp(<Wishlist />);
    const search = await screen.findByRole("searchbox", { name: "Search the wishlist" });

    fireEvent.change(search, { target: { value: "solo" } });

    expect(tab("Continue a series")).toHaveAttribute("aria-selected", "true");
    expect(rowTitles()).toEqual([]);
    expect(
      screen.getByText("Nothing in this section matches. Look in the other sections."),
    ).toBeVisible();
    expect(window.location.search).toBe("?section=continue&q=solo");
  });

  it("filters through the library's panel, counts what will show and keeps the choice in the address", async () => {
    serve();
    renderApp(<Wishlist />);
    fireEvent.click(await screen.findByRole("button", { name: "Filters" }));

    const panel = screen.getByRole("dialog", { name: "Filters" });
    expect(
      within(panel)
        .getAllByRole("heading", { level: 3 })
        .map((heading) => heading.textContent),
    ).toEqual(["Genre", "Author", "Series status", "Link language", "Link type"]);

    fireEvent.click(within(panel).getByRole("button", { name: "Fantasy" }));
    fireEvent.click(within(panel).getByRole("button", { name: "Show 1 result" }));

    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual([
      "Saga of Ash",
    ]);
    expect(window.location.search).toBe("?genre=Fantasy");
    expect(screen.getByRole("button", { name: "Filters · 1" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Remove filter Fantasy" }));
    expect(tabNames()).toEqual([
      "Continue a seriesContinue 1",
      "New seriesNew 1",
      "Standalone booksStandalone 1",
    ]);
    expect(window.location.search).toBe("");
  });

  it("counts only rows that also match the search on the panel's button", async () => {
    serve();
    renderApp(<Wishlist />);
    fireEvent.change(await screen.findByRole("searchbox"), { target: { value: "solo" } });
    fireEvent.click(screen.getByRole("button", { name: "Filters" }));

    expect(
      within(screen.getByRole("dialog", { name: "Filters" })).getByRole("button", {
        name: "Show 1 result",
      }),
    ).toBeInTheDocument();
  });

  it("filters a series by its own author", async () => {
    serve();
    renderApp(<Wishlist />);
    fireEvent.click(await screen.findByRole("button", { name: "Filters" }));
    const panel = screen.getByRole("dialog", { name: "Filters" });

    fireEvent.click(within(panel).getByRole("button", { name: "A. Writer" }));
    fireEvent.click(within(panel).getByRole("button", { name: "Show 1 result" }));

    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual([
      "Saga of Ash",
    ]);
  });

  it("loads the wishlist again when a book is changed elsewhere in the app", async () => {
    const calls = serve();
    renderApp(
      <>
        <Wishlist />
        <MarkLooseRead />
      </>,
    );
    await screen.findByRole("heading", { name: "Saga of Ash" });

    fireEvent.click(screen.getByRole("button", { name: "Mark read elsewhere" }));

    await waitFor(() => expect(wishlistReads(calls)).toBe(2));
  });

  it("restores the search and filters from the address and ignores groups the page does not have", async () => {
    window.history.replaceState(null, "", "/wishlist?status=standalone&format=paper&q=leaf");
    serve();
    renderApp(<Wishlist />);

    expect(await screen.findByRole("searchbox", { name: "Search the wishlist" })).toHaveValue(
      "leaf",
    );
    expect(tab("Continue a series")).toHaveAttribute("aria-selected", "true");
    expect(tabNames()).toEqual([
      "Continue a seriesContinue 0",
      "New seriesNew 0",
      "Standalone booksStandalone 1",
    ]);
    fireEvent.click(tab("Standalone books"));
    expect(rowTitles()).toEqual(["Loose Leaf"]);
    expect(screen.getByRole("button", { name: "Filters · 1" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove filter Standalone books" })).toBeVisible();
  });

  it("cycles the desire level at once and saves only the last one after the taps stop, keeping the order", async () => {
    const calls = serve();
    renderApp(<Wishlist />);
    const pill = await screen.findByRole("button", { name: "Desire: Very much. Tap to change" });

    fireEvent.click(pill);
    expect(pill).toHaveAccessibleName("Desire: Want. Tap to change");
    fireEvent.click(pill);
    expect(pill).toHaveAccessibleName("Desire: Someday. Tap to change");
    expect(patches(calls)).toHaveLength(0);

    await waitFor(() => expect(patches(calls)).toHaveLength(1));
    expect(patches(calls)[0]).toMatchObject({
      path: "/api/series/saga",
      body: { desire: "someday" },
    });
    await settle();

    expect(patches(calls)).toHaveLength(1);
    expect(wishlistReads(calls)).toBe(1);
    expect(pill).toHaveAccessibleName("Desire: Someday. Tap to change");
    expect(rowTitles()).toEqual(["Saga of Ash"]);
    expect(screen.getByText("Saga of Ash: Someday")).toBeInTheDocument();
  });

  it("goes from Someday back to Very much and saves a standalone book through the books endpoint", async () => {
    window.history.replaceState(null, "", "/wishlist?section=standalone");
    const calls = serve();
    renderApp(<Wishlist />);
    const pill = await screen.findByRole("button", { name: "Desire: Someday. Tap to change" });

    fireEvent.click(pill);

    expect(pill).toHaveAccessibleName("Desire: Very much. Tap to change");
    await waitFor(() => expect(patches(calls)).toHaveLength(1));
    expect(patches(calls)[0]).toMatchObject({ path: "/api/books/loose", body: { desire: "high" } });
  });

  it("puts the saved level back and says so when saving fails", async () => {
    serve(groups(), { status: 500 });
    renderApp(<Wishlist />);
    const pill = await screen.findByRole("button", { name: "Desire: Very much. Tap to change" });

    fireEvent.click(pill);
    expect(pill).toHaveAccessibleName("Desire: Want. Tap to change");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not change how much you want “Saga of Ash”. Try again.",
    );
    expect(pill).toHaveAccessibleName("Desire: Very much. Tap to change");
  });

  it("ignores a late failure of an older save once a newer one has succeeded", async () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let saves = 0;
    const calls = mockApi((call) => {
      if (call.path === "/api/wishlist") return { body: { groups: groups() } };
      if (call.method === "PATCH") {
        saves += 1;
        return saves === 1 ? { status: 500, body: {}, wait: held } : { body: {} };
      }
      if (call.method === "GET") return { body: { books: [], series: [] } };
    });
    renderApp(<Wishlist />);
    const pill = await screen.findByRole("button", { name: "Desire: Very much. Tap to change" });

    fireEvent.click(pill);
    await waitFor(() => expect(patches(calls)).toHaveLength(1));
    fireEvent.click(pill);
    await waitFor(() => expect(patches(calls)).toHaveLength(2));
    await settle();
    release();
    await settle();

    expect(screen.queryByRole("alert")).toBeNull();
    expect(pill).toHaveAccessibleName("Desire: Someday. Tap to change");
  });

  it("keeps the newer level when an older save fails while another tap is still settling", async () => {
    const { calls, release } = heldPatches([
      { status: 500, held: true },
      { status: 200, held: false },
    ]);
    renderApp(<Wishlist />);
    const pill = await screen.findByRole("button", { name: "Desire: Very much. Tap to change" });

    fireEvent.click(pill);
    await waitFor(() => expect(patches(calls)).toHaveLength(1));
    fireEvent.click(pill);
    release(0);
    await act(() => Promise.resolve());

    expect(screen.queryByRole("alert")).toBeNull();
    expect(pill).toHaveAccessibleName("Desire: Someday. Tap to change");

    await waitFor(() => expect(patches(calls)).toHaveLength(2));
    await settle();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(pill).toHaveAccessibleName("Desire: Someday. Tap to change");
  });

  it("shows the level an older save confirmed when the newer one fails", async () => {
    const { calls, release } = heldPatches([
      { status: 200, held: true },
      { status: 500, held: false },
    ]);
    renderApp(<Wishlist />);
    const pill = await screen.findByRole("button", { name: "Desire: Very much. Tap to change" });

    fireEvent.click(pill);
    await waitFor(() => expect(patches(calls)).toHaveLength(1));
    fireEvent.click(pill);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    release(0);
    await settle();

    expect(patches(calls).map((call) => call.body)).toEqual([
      { desire: "normal" },
      { desire: "someday" },
    ]);
    expect(pill).toHaveAccessibleName("Desire: Want. Tap to change");
  });

  it("sends a change right away, kept alive, when the page is left before the taps settle", async () => {
    window.history.replaceState(null, "", "/wishlist?section=new");
    const calls = serve();
    const { unmount } = renderApp(<Wishlist />);
    fireEvent.click(await screen.findByRole("button", { name: "Desire: Want. Tap to change" }));

    unmount();

    expect(patches(calls)).toEqual([
      { method: "PATCH", path: "/api/series/fresh", body: { desire: "someday" } },
    ]);
    const sent = vi
      .mocked(fetch)
      .mock.calls.find(([, init]) => (init as RequestInit | undefined)?.method === "PATCH");
    expect((sent?.[1] as RequestInit).keepalive).toBe(true);
  });

  it("speaks Russian and Ukrainian", async () => {
    act(() => setLocale("ru"));
    serve();
    const { unmount } = renderApp(<Wishlist />);

    expect(await screen.findByRole("tablist", { name: "Разделы вишлиста" })).toBeInTheDocument();
    expect(tab("Продолжить серию")).toHaveAccessibleName("Продолжить серию 1");
    expect(tab("Отдельные книги")).toHaveTextContent("Отдельные");
    expect(
      screen.getByRole("button", { name: "Желание: Очень хочу. Нажмите, чтобы сменить" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("searchbox", { name: "Поиск по вишлисту" })).toBeInTheDocument();
    unmount();

    act(() => setLocale("uk"));
    serve();
    renderApp(<Wishlist />);
    expect(await screen.findByRole("tablist", { name: "Розділи вішліста" })).toBeInTheDocument();
    fireEvent.click(tab("Окремі книжки"));
    expect(tab("Нові серії")).toHaveTextContent("Нові");
    expect(
      screen.getByRole("button", { name: "Бажання: Коли-небудь. Натисніть, щоб змінити" }),
    ).toBeInTheDocument();
  });
});
