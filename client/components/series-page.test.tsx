import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { SWRConfig } from "swr";
import { AuthProvider } from "@/lib/auth-context";
import { BOOK_LIST_KEY } from "@/lib/books";
import {
  book,
  booksResponse,
  finishAnimation,
  mockApi,
  pretendAnimations,
  renderApp,
  series,
  type Call,
} from "@/test/helpers";
import { resetLocale, setLocale } from "@/lib/i18n";
import type { Series } from "@/lib/series";
import { SeriesPage, SeriesPageLoading } from "./series-page";

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => router,
}));

const SAGA = series({
  id: "saga",
  title: "Roots of Ash",
  author: "A. Writer",
  status: "ongoing",
  ageRating: "16",
  totalBooks: 5,
  genres: ["Fantasy"],
  tropes: ["dragons", "slow burn"],
  annotation: "A schism and a waking dragon.",
  note: "Book 4 not before 2027.",
  expected: [{ number: 4, expectedYear: 2027, source: "manual" }],
});
const BOOKS = [
  book({
    id: "one",
    title: "Ash One",
    seriesId: "saga",
    seriesNumber: 1,
    status: "reading",
    format: "ebook",
  }),
  book({ id: "two", title: "Ash Two", seriesId: "saga", seriesNumber: 2, ownership: "wanted" }),
  book({ id: "three", title: "Ash Three", seriesId: "saga", seriesNumber: 3, status: "read" }),
  book({ id: "extra", title: "Ash Stories", seriesId: "saga", status: "want" }),
];

type Reply = { status?: number; body?: unknown; wait?: Promise<unknown>; late?: boolean };

function later(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function serve(
  initial: Series = SAGA,
  {
    books = BOOKS,
    onPatch,
    onDelete,
    onLookup,
    onDraft,
    otherSeries = [],
    listsWait,
  }: {
    books?: typeof BOOKS;
    otherSeries?: Series[];
    listsWait?: Promise<unknown>;
    onPatch?: (call: Call) => Reply | undefined;
    onDelete?: () => Reply;
    onLookup?: (call: Call) => Reply;
    onDraft?: (call: Call) => Reply;
  } = {},
) {
  let current = initial;
  return mockApi((call) => {
    const { method, path, body } = call;
    if (method === "PATCH" && path === "/api/series/saga") {
      const reply = onPatch?.(call);
      if (reply) return reply;
      const next: Record<string, unknown> = { ...current };
      for (const [key, value] of Object.entries(body as object)) {
        if (value === null) delete next[key];
        else next[key] = value;
      }
      current = next as Series;
      return { body: current, wait: later(30) };
    }
    if (method === "DELETE" && path === "/api/series/saga") return onDelete?.() ?? { status: 204 };
    if (method === "POST" && path === "/api/series/lookup") return onLookup?.(call);
    if (method === "POST" && path === "/api/annotations/draft") return onDraft?.(call);
    if (path === "/api/series/saga") return { body: { series: current, books } };
    if (path === "/api/series/gone") return { status: 404, body: { error: "Series not found" } };
    if (path === "/api/series") {
      return { body: { series: [current, ...otherSeries] }, wait: listsWait };
    }
    if (path.startsWith("/api/books?")) return { ...booksResponse(books), wait: listsWait };
    if (path === "/api/progress") {
      return { body: { entries: [{ id: "p", bookId: "one", date: "2026-11-01", percent: 40 }] } };
    }
  });
}

function patches(calls: Call[]) {
  return calls.filter((call) => call.method === "PATCH").map((call) => call.body);
}

async function open(initial?: Series, options?: Parameters<typeof serve>[1]) {
  const calls = serve(initial, options);
  renderApp(<SeriesPage id="saga" />);
  await screen.findByRole("heading", { level: 1 });
  return calls;
}

function wide(matches: boolean) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
}

describe("SeriesPage", () => {
  beforeEach(() => {
    router.push.mockReset();
    wide(false);
  });

  afterEach(async () => {
    await act(() => later(60));
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe("header", () => {
    it("says the series is loading while its page opens", () => {
      render(<SeriesPageLoading />);

      expect(screen.getByText("Loading the series…")).toBeInTheDocument();
    });

    it("draws the series from the library's lists at once, its books in series order", async () => {
      let arrive: () => void = () => {};
      const arrived = new Promise<void>((resolve) => {
        arrive = resolve;
      });
      const calls = mockApi(({ path }) => {
        if (path === "/api/series/saga")
          return { body: { series: SAGA, books: BOOKS }, wait: arrived };
        if (path === "/api/progress") return { body: { entries: [] } };
      });
      const listed = [
        { ...BOOKS[3], createdAt: "2026-01-01T00:00:00.000Z" },
        { ...BOOKS[2], createdAt: "2026-01-02T00:00:00.000Z" },
        { ...BOOKS[0], createdAt: "2026-01-04T00:00:00.000Z" },
        book({ id: "other", title: "Not Ash", seriesId: "elsewhere", seriesNumber: 1 }),
        { ...BOOKS[1], createdAt: "2026-01-03T00:00:00.000Z" },
      ];
      const cache = new Map<string, unknown>([
        [BOOK_LIST_KEY, { data: booksResponse(listed).body }],
        ["/api/series", { data: { series: [SAGA] } }],
      ]);
      render(
        <SWRConfig value={{ provider: () => cache as never, dedupingInterval: 0 }}>
          <AuthProvider>
            <SeriesPage id="saga" />
          </AuthProvider>
        </SWRConfig>,
      );

      expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("Roots of Ash");
      expect(screen.queryByText("Loading the series…")).not.toBeInTheDocument();
      expect(
        screen
          .getAllByRole("link")
          .filter((link) => link.getAttribute("href")?.startsWith("/books/"))
          .map((link) => link.getAttribute("href")),
      ).toEqual(["/books/one", "/books/two", "/books/three", "/books/extra"]);
      await waitFor(() =>
        expect(calls.some((call) => call.path === "/api/series/saga")).toBe(true),
      );
      arrive();
    });

    it("shows the title with its age, the author, the status and the series' own details", async () => {
      await open();

      const title = screen.getByRole("heading", { level: 1 });
      expect(title).toHaveTextContent("Roots of Ash");
      expect(within(title).getByText("Age 16+")).toBeInTheDocument();
      expect(screen.getByText("A. Writer")).toBeInTheDocument();
      expect(screen.getByText("Ongoing")).toBeInTheDocument();
      expect(screen.getByText("Fantasy")).toBeInTheDocument();
      expect(screen.getByText("slow burn")).toBeInTheDocument();
      expect(screen.getByText("A schism and a waking dragon.")).toBeInTheDocument();
      expect(screen.getByText("Book 4 not before 2027.")).toBeInTheDocument();
    });

    it("glues the age to the last word of the title", async () => {
      await open();

      const title = screen.getByRole("heading", { level: 1 });
      const glued = within(title).getByText("Age 16+").closest("span[title]")?.parentElement;

      expect(glued?.textContent).toBe("Ash\u00a016+Age 16+");
      expect(title.firstChild?.textContent).toBe("Roots of ");
      expect(glued).not.toHaveClass("whitespace-nowrap");
    });

    it("leaves the age out when the series has none", async () => {
      await open({ ...SAGA, ageRating: "none" });

      expect(screen.queryByText(/Age/)).not.toBeInTheDocument();
    });

    it("counts what you own against every book and missing number, as the library does", async () => {
      await open();

      expect(screen.getByText("of 6 owned").parentElement).toHaveTextContent(/^3 of 6 owned$/);
      expect(screen.getByRole("img", { name: "Own 3 of 6" })).toBeInTheDocument();
    });

    it("folds the details on a phone behind a button that says whether they are open", async () => {
      await open();
      const more = screen.getByRole("button", { name: "Show more" });
      const details = document.getElementById(more.getAttribute("aria-controls") ?? "");

      expect(more).toHaveAttribute("aria-expanded", "false");
      expect(details).toHaveClass("hidden");
      expect(details).toContainElement(screen.getByText("A schism and a waking dragon."));

      fireEvent.click(more);

      expect(screen.getByRole("button", { name: "Show less" })).toHaveAttribute(
        "aria-expanded",
        "true",
      );
      expect(details).not.toHaveClass("hidden");
    });

    it("has nothing to fold when the series has no genre, tropes or annotation", async () => {
      await open({ ...SAGA, genres: [], tropes: [], annotation: undefined });

      expect(screen.queryByRole("button", { name: "Show more" })).not.toBeInTheDocument();
    });
  });

  describe("books", () => {
    it("lists the books by number, each one link to its panel, with status and format", async () => {
      await open();
      const rows = within(screen.getByRole("region", { name: "Books" })).getAllByRole("listitem");

      expect(rows.map((row) => row.textContent)).toEqual([
        expect.stringMatching(/^#1.*Ash One.*Reading.*E-book/),
        expect.stringMatching(/^#2.*Ash Two.*In wishlist$/),
        expect.stringMatching(/^#3.*Ash Three.*Read.*Paper/),
        expect.stringMatching(/^#4–5.*Not in the catalogue yet/),
        expect.stringMatching(/Ash Stories.*To read/),
      ]);
      expect(within(rows[0]).getByRole("link")).toHaveAttribute("href", "/books/one");
      expect(within(rows[1]).queryByText("Paper")).not.toBeInTheDocument();
    });

    it("shows the progress of a book being read, from the log", async () => {
      await open();
      const row = screen.getByRole("link", { name: /Ash One/ });

      expect(await within(row).findByRole("progressbar")).toHaveAttribute(
        "aria-valuetext",
        "40% read",
      );
      expect(
        within(screen.getByRole("link", { name: /Ash Three/ })).queryByRole("progressbar"),
      ).toBeNull();
    });

    it("says Listening for an audiobook being read", async () => {
      await open(SAGA, {
        books: [
          book({
            id: "audio",
            title: "Ash Heard",
            seriesId: "saga",
            seriesNumber: 1,
            format: "audio",
            status: "reading",
          }),
        ],
      });

      const row = screen.getByRole("link", { name: /Ash Heard/ });
      expect(within(row).getByText("Listening")).toBeInTheDocument();
      expect(within(row).getByText("Audiobook")).toBeInTheDocument();
    });

    it("says when missing numbers are expected and leads to adding them", async () => {
      await open();

      expect(screen.getByText("Added by hand: not before 2027")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Add #4–5 to the series" })).toHaveAttribute(
        "href",
        "/add?series=saga&number=4",
      );
    });

    it("ends the list with a way to add a book to the series, its number left to the window", async () => {
      await open();

      const books = screen.getByRole("region", { name: "Books" });
      const links = within(books).getAllByRole("link");
      expect(links.at(-1)).toHaveAccessibleName("Add a book to the series");
      expect(links.at(-1)).toHaveAttribute("href", "/add?series=saga");
    });

    it("offers the first book when the series has none yet", async () => {
      await open({ ...SAGA, totalBooks: undefined, expected: [] }, { books: [] });

      expect(screen.getByText("No books in this series yet.")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Add a book" })).toHaveAttribute(
        "href",
        "/add?series=saga&number=1",
      );
    });
  });

  describe("note", () => {
    it("is edited in place, saved on leaving it, and can be undone", async () => {
      const calls = await open();

      fireEvent.click(screen.getByRole("button", { name: "Edit the note" }));
      const note = screen.getByRole("textbox", { name: "My note" });
      expect(note).toHaveFocus();
      fireEvent.change(note, { target: { value: "Book 4 moved to 2028." } });
      fireEvent.blur(note);

      expect(await screen.findByText("Saved")).toBeInTheDocument();
      expect(patches(calls)).toEqual([{ note: "Book 4 moved to 2028." }]);
      expect(await screen.findByText("Book 4 moved to 2028.")).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Undo" }));
      await waitFor(() =>
        expect(patches(calls)).toEqual([
          { note: "Book 4 moved to 2028." },
          { note: "Book 4 not before 2027." },
        ]),
      );
      expect(await screen.findByText("Change undone")).toBeInTheDocument();
    });

    it("cancels with Escape", async () => {
      const calls = await open();

      fireEvent.click(screen.getByRole("button", { name: "Edit the note" }));
      const note = screen.getByRole("textbox", { name: "My note" });
      fireEvent.change(note, { target: { value: "Gone" } });
      fireEvent.keyDown(note, { key: "Escape" });

      expect(screen.getByText("Book 4 not before 2027.")).toBeInTheDocument();
      await later(60);
      expect(patches(calls)).toEqual([]);

      fireEvent.click(screen.getByRole("button", { name: "Edit the note" }));
      expect(screen.getByRole("textbox", { name: "My note" })).toHaveValue(
        "Book 4 not before 2027.",
      );
    });

    it("does not save a note cancelled with Escape when the page goes away", async () => {
      const calls = serve();
      const { unmount } = renderApp(<SeriesPage id="saga" />);
      await screen.findByRole("heading", { level: 1 });

      fireEvent.click(screen.getByRole("button", { name: "Edit the note" }));
      fireEvent.change(screen.getByRole("textbox", { name: "My note" }), {
        target: { value: "Dropped" },
      });
      fireEvent.keyDown(screen.getByRole("textbox", { name: "My note" }), { key: "Escape" });
      unmount();

      await later(60);
      expect(patches(calls)).toEqual([]);
    });

    it("does not save a note cancelled with Escape when the series is then edited from 768px", async () => {
      wide(true);
      const calls = await open();

      fireEvent.click(screen.getByRole("button", { name: "Edit the note" }));
      fireEvent.change(screen.getByRole("textbox", { name: "My note" }), {
        target: { value: "Dropped" },
      });
      fireEvent.keyDown(screen.getByRole("textbox", { name: "My note" }), { key: "Escape" });
      fireEvent.click(screen.getByRole("button", { name: "Edit the series" }));

      await later(60);
      expect(patches(calls)).toEqual([]);
      expect(screen.getByText("Book 4 not before 2027.")).toBeInTheDocument();
    });

    it("keeps the typed note and offers Retry when saving fails", async () => {
      await open(SAGA, { onPatch: () => ({ status: 500, body: { error: "Failed" } }) });

      fireEvent.click(screen.getByRole("button", { name: "Edit the note" }));
      const note = screen.getByRole("textbox", { name: "My note" });
      fireEvent.change(note, { target: { value: "Lent to Olena" } });
      fireEvent.blur(note);

      expect(await screen.findByRole("alert")).toHaveTextContent("Could not save the note");
      expect(screen.getByRole("textbox", { name: "My note" })).toHaveValue("Lent to Olena");
      expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
    });

    it("sends an emptied note as cleared", async () => {
      const calls = await open();

      fireEvent.click(screen.getByRole("button", { name: "Edit the note" }));
      const note = screen.getByRole("textbox", { name: "My note" });
      fireEvent.change(note, { target: { value: "   " } });
      fireEvent.blur(note);

      await waitFor(() => expect(patches(calls)).toEqual([{ note: null }]));
    });

    it("sends the typed note again with Retry", async () => {
      let refuse = true;
      const calls = await open(SAGA, {
        onPatch: () => (refuse ? { status: 500, body: { error: "Failed" } } : undefined),
      });

      fireEvent.click(screen.getByRole("button", { name: "Edit the note" }));
      const note = screen.getByRole("textbox", { name: "My note" });
      fireEvent.change(note, { target: { value: "Lent to Olena" } });
      fireEvent.blur(note);
      await screen.findByRole("alert");
      refuse = false;
      fireEvent.click(screen.getByRole("button", { name: "Retry" }));

      await waitFor(() =>
        expect(patches(calls)).toEqual([{ note: "Lent to Olena" }, { note: "Lent to Olena" }]),
      );
    });

    it("gives the focus back to Add a note after Escape on an empty note", async () => {
      await open({ ...SAGA, note: undefined });

      fireEvent.click(screen.getByRole("button", { name: "Add a note" }));
      fireEvent.keyDown(screen.getByRole("textbox", { name: "My note" }), { key: "Escape" });

      await waitFor(() => expect(screen.getByRole("button", { name: "Add a note" })).toHaveFocus());
    });

    it("offers to add a note when there is none", async () => {
      await open({ ...SAGA, note: undefined });

      fireEvent.click(screen.getByRole("button", { name: "Add a note" }));

      expect(screen.getByRole("textbox", { name: "My note" })).toHaveFocus();
    });
  });

  describe("edit mode", () => {
    async function startEditing() {
      fireEvent.click(screen.getByRole("button", { name: "Edit the series" }));
      return screen.findByRole("form", { name: "Editing the series" });
    }

    it("saves every field with Done and goes back to the header", async () => {
      const calls = await open();
      const form = await startEditing();

      fireEvent.change(within(form).getByLabelText("Title"), {
        target: { value: "Roots of Chaos" },
      });
      fireEvent.change(within(form).getByLabelText("Author"), { target: { value: "" } });
      fireEvent.click(within(form).getByRole("radio", { name: "Complete" }));
      fireEvent.change(within(form).getByLabelText("Books in the series"), {
        target: { value: "6" },
      });
      fireEvent.click(within(form).getByRole("radio", { name: "12+" }));
      fireEvent.click(within(form).getByRole("button", { name: /Fantasy/, expanded: false }));
      fireEvent.click(within(form).getByRole("checkbox", { name: "Romance" }));
      fireEvent.click(within(form).getByRole("button", { name: /Fantasy/, expanded: true }));
      const tropes = within(form).getByRole("textbox", { name: "Tropes" });
      fireEvent.change(tropes, { target: { value: "found family" } });
      fireEvent.keyDown(tropes, { key: "Enter" });
      fireEvent.change(within(form).getByLabelText("Annotation"), { target: { value: " " } });
      fireEvent.click(within(form).getByRole("button", { name: "Done" }));

      await waitFor(() =>
        expect(patches(calls)).toEqual([
          {
            title: "Roots of Chaos",
            author: null,
            status: "complete",
            totalBooks: 6,
            ageRating: "12",
            genres: ["Fantasy", "Romance"],
            tropes: ["dragons", "slow burn", "found family"],
            annotation: null,
            expected: [{ number: 4, expectedYear: 2027, source: "manual" }],
          },
        ]),
      );
      await waitFor(() =>
        expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Roots of Chaos"),
      );
      expect(screen.queryByRole("form")).not.toBeInTheDocument();
    });

    it("slides the form away on a phone once Done has saved it", async () => {
      const animations = pretendAnimations();
      const calls = await open();
      const form = await startEditing();
      const sheet = screen.getByRole("dialog");

      fireEvent.click(within(form).getByRole("button", { name: "Done" }));

      await waitFor(() => expect(sheet.className).toContain("animate-sheet-out"));
      expect(patches(calls)).toHaveLength(1);
      expect(screen.getByRole("form", { name: "Editing the series" })).toBeInTheDocument();
      finishAnimation(sheet);
      expect(screen.queryByRole("form")).not.toBeInTheDocument();
      animations.mockRestore();
    });

    it("keeps the form open, with its error, on a phone when saving fails", async () => {
      const animations = pretendAnimations();
      await open(SAGA, { onPatch: () => ({ status: 500, body: { error: "Failed" } }) });
      const form = await startEditing();
      const sheet = screen.getByRole("dialog");

      fireEvent.click(within(form).getByRole("button", { name: "Done" }));

      expect(await within(form).findByRole("alert")).toHaveTextContent("Could not save the series");
      expect(sheet.className).not.toContain("-out");
      animations.mockRestore();
    });

    it("sends nothing while the title is blank", async () => {
      const calls = await open();
      const form = await startEditing();

      fireEvent.change(within(form).getByLabelText("Title"), { target: { value: "  " } });
      fireEvent.click(within(form).getByRole("button", { name: "Done" }));

      expect(within(form).getByRole("alert")).toHaveTextContent("The series needs a title.");
      await later(60);
      expect(patches(calls)).toEqual([]);
    });

    it("sends nothing while the count is not a whole number from 1 to 200, and clears it when empty", async () => {
      const calls = await open();
      const form = await startEditing();
      const count = within(form).getByLabelText("Books in the series");

      for (const wrong of ["0", "201", "2.5"]) {
        fireEvent.change(count, { target: { value: wrong } });
        fireEvent.click(within(form).getByRole("button", { name: "Done" }));
        expect(within(form).getByRole("alert")).toHaveTextContent("A whole number from 1 to 200.");
      }
      await later(60);
      expect(patches(calls)).toEqual([]);

      fireEvent.change(count, { target: { value: "" } });
      fireEvent.click(within(form).getByRole("button", { name: "Done" }));
      await waitFor(() => expect(patches(calls)[0]).toMatchObject({ totalBooks: null }));
    });

    it("keeps the form and says so when the server refuses", async () => {
      await open(SAGA, { onPatch: () => ({ status: 500, body: { error: "Failed" } }) });
      const form = await startEditing();

      fireEvent.click(within(form).getByRole("button", { name: "Done" }));

      expect(await within(form).findByRole("alert")).toHaveTextContent("Could not save the series");
      expect(screen.getByRole("form", { name: "Editing the series" })).toBeInTheDocument();
    });

    it("can be sent again after a refused save", async () => {
      let refuse = true;
      const calls = await open(SAGA, {
        onPatch: () => (refuse ? { status: 500, body: { error: "Failed" } } : undefined),
      });
      const form = await startEditing();

      fireEvent.click(within(form).getByRole("button", { name: "Done" }));
      await within(form).findByRole("alert");
      refuse = false;
      const done = within(form).getByRole("button", { name: "Done" });
      expect(done).toBeEnabled();
      fireEvent.click(done);

      await waitFor(() => expect(patches(calls)).toHaveLength(2));
      await waitFor(() => expect(screen.queryByRole("form")).not.toBeInTheDocument());
    });

    it("cannot be cancelled while it is being saved", async () => {
      let release: () => void = () => {};
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      await open(SAGA, { onPatch: () => ({ body: SAGA, wait: held }) });
      const form = await startEditing();

      fireEvent.click(within(form).getByRole("button", { name: "Done" }));

      await waitFor(() =>
        expect(within(form).getByRole("button", { name: "Cancel" })).toBeDisabled(),
      );
      release();
      await waitFor(() => expect(screen.queryByRole("form")).not.toBeInTheDocument());
    });

    it("refuses a count the browser would read as empty", async () => {
      const calls = await open();
      const form = await startEditing();
      const count = within(form).getByLabelText("Books in the series");

      for (const wrong of ["1e", "-", "4 books"]) {
        fireEvent.change(count, { target: { value: wrong } });
        fireEvent.click(within(form).getByRole("button", { name: "Done" }));
        expect(within(form).getByRole("alert")).toHaveTextContent("A whole number from 1 to 200.");
      }
      await later(60);
      expect(patches(calls)).toEqual([]);
    });

    it("puts the focus in the title from 768px, and back on the pencil after Cancel or Done", async () => {
      wide(true);
      await open();

      const form = await startEditing();
      expect(within(form).getByLabelText("Title")).toHaveFocus();
      fireEvent.click(within(form).getByRole("button", { name: "Cancel" }));
      await waitFor(() =>
        expect(screen.getByRole("button", { name: "Edit the series" })).toHaveFocus(),
      );

      const again = await startEditing();
      fireEvent.click(within(again).getByRole("button", { name: "Done" }));
      await waitFor(() => expect(screen.queryByRole("form")).not.toBeInTheDocument());
      await waitFor(() =>
        expect(screen.getByRole("button", { name: "Edit the series" })).toHaveFocus(),
      );
    });

    it("drops the changes with Cancel", async () => {
      const calls = await open();
      const form = await startEditing();

      fireEvent.change(within(form).getByLabelText("Title"), { target: { value: "Changed" } });
      fireEvent.click(within(form).getByRole("button", { name: "Cancel" }));

      expect(screen.queryByRole("form")).not.toBeInTheDocument();
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Roots of Ash");
      await later(60);
      expect(patches(calls)).toEqual([]);
    });

    it("is a sheet on a phone that Escape closes, and a card in the page from 768px", async () => {
      await open();
      await startEditing();
      expect(screen.getByRole("dialog", { name: "Editing the series" })).toBeInTheDocument();

      fireEvent.keyDown(document, { key: "Escape" });
      expect(screen.queryByRole("form")).not.toBeInTheDocument();

      wide(true);
      await startEditing();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(screen.getByRole("form", { name: "Editing the series" })).toBeInTheDocument();
    });

    it("asks before deleting, Cancel first, and leaves for the library after", async () => {
      const calls = await open();
      const form = await startEditing();

      fireEvent.click(within(form).getByRole("button", { name: "Delete series" }));
      const dialog = screen.getByRole("alertdialog", { name: "Delete the series “Roots of Ash”?" });
      expect(dialog).toHaveAccessibleDescription(
        "The books stay in your library as standalone books and take the series' genres and tropes. This cannot be undone.",
      );
      expect(within(dialog).getByRole("button", { name: "Cancel" })).toHaveFocus();

      fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
      expect(calls.some((call) => call.method === "DELETE")).toBe(false);

      fireEvent.click(within(form).getByRole("button", { name: "Delete series" }));
      fireEvent.click(
        within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete" }),
      );

      await waitFor(() => expect(router.push).toHaveBeenCalledWith("/library"));
      expect(calls.filter((call) => call.method === "DELETE")).toHaveLength(1);
    });

    it("cannot be cancelled while the delete is under way, and leaves for the library once it is done", async () => {
      let release: () => void = () => {};
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      await open(SAGA, { onDelete: () => ({ status: 204, wait: held }) });
      const form = await startEditing();

      fireEvent.click(within(form).getByRole("button", { name: "Delete series" }));
      const dialog = screen.getByRole("alertdialog");
      fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
      const cancel = within(dialog).getByRole("button", { name: "Cancel" });
      await waitFor(() => expect(cancel).toBeDisabled());
      expect(dialog).toHaveFocus();
      fireEvent.click(cancel);
      fireEvent.keyDown(dialog, { key: "Escape" });
      fireEvent.click(dialog.previousElementSibling as HTMLElement);
      act(() => (document.activeElement as HTMLElement).blur());
      fireEvent.keyDown(document.body, { key: "Escape" });
      await act(() => later(20));
      expect(screen.getByRole("alertdialog")).toBe(dialog);
      expect(screen.getByRole("dialog")).toBeInTheDocument();

      await act(async () => {
        release();
        await later(20);
      });
      expect(router.push).toHaveBeenCalledOnce();
      expect(router.push).toHaveBeenCalledWith("/library");
    });

    it("asks again with a dialog that stays, after a delete that failed while Cancel was pressed", async () => {
      let release: () => void = () => {};
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      await open(SAGA, {
        onDelete: () => ({ status: 500, body: { error: "Failed" }, wait: held }),
      });
      const form = await startEditing();

      fireEvent.click(within(form).getByRole("button", { name: "Delete series" }));
      const dialog = screen.getByRole("alertdialog");
      fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
      fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
      await act(async () => {
        release();
        await later(20);
      });
      await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());

      fireEvent.click(within(form).getByRole("button", { name: "Delete series" }));
      await act(() => later(20));
      expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    });

    it("slides the dialog away before it leaves for the library, once the series is deleted", async () => {
      const animations = pretendAnimations();
      await open();
      const form = await startEditing();

      fireEvent.click(within(form).getByRole("button", { name: "Delete series" }));
      const dialog = screen.getByRole("alertdialog");
      fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));

      await waitFor(() => expect(dialog.className).toContain("animate-pop-out"));
      expect(router.push).not.toHaveBeenCalled();
      finishAnimation(dialog);
      expect(router.push).toHaveBeenCalledOnce();
      expect(router.push).toHaveBeenCalledWith("/library");
      animations.mockRestore();
    });

    it("slides the dialog away and keeps the form with its error when the series cannot be deleted", async () => {
      const animations = pretendAnimations();
      await open(SAGA, { onDelete: () => ({ status: 500, body: { error: "Failed" } }) });
      const form = await startEditing();
      const sheet = screen.getByRole("dialog");

      fireEvent.click(within(form).getByRole("button", { name: "Delete series" }));
      const dialog = screen.getByRole("alertdialog");
      fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));

      expect(await within(form).findByRole("alert")).toHaveTextContent(
        "Could not delete the series",
      );
      await waitFor(() => expect(dialog.className).toContain("animate-pop-out"));
      finishAnimation(dialog);
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      expect(sheet.className).not.toContain("-out");
      expect(router.push).not.toHaveBeenCalled();
      animations.mockRestore();
    });

    it("stays when the series could not be deleted", async () => {
      await open(SAGA, { onDelete: () => ({ status: 500, body: { error: "Failed" } }) });
      const form = await startEditing();

      fireEvent.click(within(form).getByRole("button", { name: "Delete series" }));
      fireEvent.click(
        within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete" }),
      );

      expect(await within(form).findByRole("alert")).toHaveTextContent(
        "Could not delete the series",
      );
      await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
      expect(router.push).not.toHaveBeenCalled();
    });
  });

  describe("expected numbers", () => {
    async function editing() {
      fireEvent.click(screen.getByRole("button", { name: "Edit the series" }));
      return screen.findByRole("form", { name: "Editing the series" });
    }

    it("adds, re-dates and removes expected numbers by hand, and Done sends the list whole", async () => {
      const calls = await open({
        ...SAGA,
        expected: [
          { number: 4, expectedYear: 2027, source: "manual" },
          { number: 5, expectedYear: 2029, source: "ai" },
        ],
      });
      const form = await editing();
      const expected = within(form).getByRole("group", { name: "Expected" });

      expect(within(expected).getByText("AI estimate")).toBeInTheDocument();
      fireEvent.change(within(expected).getByLabelText("Year for #5"), {
        target: { value: "2030" },
      });
      expect(within(expected).queryByText("AI estimate")).not.toBeInTheDocument();
      expect(within(expected).getAllByText("Added by hand")).toHaveLength(2);
      const number = within(expected).getByLabelText("Number to expect");
      fireEvent.change(number, { target: { value: "6" } });
      fireEvent.keyDown(number, { key: "Enter" });
      fireEvent.click(within(expected).getByRole("button", { name: "Remove #4" }));
      fireEvent.click(within(form).getByRole("button", { name: "Done" }));

      await waitFor(() =>
        expect(patches(calls)[0]).toMatchObject({
          expected: [
            { number: 5, expectedYear: 2030, source: "manual" },
            { number: 6, source: "manual" },
          ],
        }),
      );
    });

    it("refuses a number that has a book or is listed, and a year out of range", async () => {
      const calls = await open();
      const form = await editing();
      const expected = within(form).getByRole("group", { name: "Expected" });
      const number = within(expected).getByLabelText("Number to expect");
      const add = within(expected).getByRole("button", { name: "Add number" });

      for (const [typed, problem] of [
        ["2", "This number already has a book."],
        ["4", "This number is already on the list."],
        ["0", "A number above zero, like 4 or 2.5."],
      ]) {
        fireEvent.change(number, { target: { value: typed } });
        fireEvent.click(add);
        expect(within(expected).getByRole("alert")).toHaveTextContent(problem);
      }
      expect(within(expected).getAllByRole("listitem")).toHaveLength(1);

      fireEvent.change(within(expected).getByLabelText("Year for #4"), {
        target: { value: "1800" },
      });
      fireEvent.change(number, { target: { value: "" } });
      fireEvent.click(within(form).getByRole("button", { name: "Done" }));

      expect(within(expected).getByRole("alert")).toHaveTextContent("A year from 1900 to 2200.");
      await later(60);
      expect(patches(calls)).toEqual([]);
    });
  });

  describe("fill with AI", () => {
    const UNSURE = series({
      ...SAGA,
      status: "unknown",
      expected: [
        { number: 4, expectedYear: 2027, source: "manual" },
        { number: 2, source: "ai" },
        { number: 7, expectedYear: 2030, source: "ai" },
      ],
    });
    const out = (number: number) => ({ number, title: `Book ${number}`, released: true });
    const coming = (number: number, expectedYear?: number) => ({
      number,
      title: `Book ${number}`,
      released: false,
      expectedYear,
    });
    const ANSWER = {
      result: "series",
      series: {
        name: "Корни хаоса",
        originalName: "Roots of Ash",
        status: "ongoing",
        books: [
          out(1),
          out(2),
          out(3),
          coming(4, 2028),
          coming(5, 2029),
          coming(6),
          coming(7, 2031),
        ],
        genres: ["Fantasy", "Young adult"],
        tropes: ["found family", "Heist"],
        age: "18",
      },
      confidence: "high",
      sources: [{ url: "https://example.org/roots", domain: "example.org" }],
    };

    async function editing() {
      fireEvent.click(screen.getByRole("button", { name: "Edit the series" }));
      return screen.findByRole("form", { name: "Editing the series" });
    }

    function lookups(calls: Call[]) {
      return calls.filter((call) => call.path === "/api/series/lookup");
    }

    function fillButton(form: HTMLElement) {
      return within(form).getByRole("button", { name: "Fill empty fields with AI" });
    }

    it("asks with the title and the author only and lists each suggestion with ✓ and ✕", async () => {
      const calls = await open(UNSURE, { onLookup: () => ({ body: ANSWER }) });
      const form = await editing();

      fireEvent.click(fillButton(form));

      expect(await within(form).findByText("AI filled 6 fields")).toBeInTheDocument();
      expect(lookups(calls).map((call) => call.body)).toEqual([
        { title: "Roots of Ash", authors: ["A. Writer"] },
      ]);
      expect(within(form).getByText("Found: Корни хаоса (Roots of Ash)")).toBeInTheDocument();
      expect(within(form).getByRole("link", { name: "example.org" })).toHaveAttribute(
        "href",
        "https://example.org/roots",
      );
      const rows = within(form)
        .getAllByRole("button", { name: /^Accept: / })
        .map((button) => button.getAttribute("aria-label"));
      expect(rows).toEqual([
        "Accept: Status, Ongoing",
        "Accept: Books in the series, 7",
        "Accept: Expected, #5, not before 2029",
        "Accept: Expected, #6",
        "Accept: Expected, #7: not before 2031 instead of 2030",
        "Accept: Expected, Remove #2: it is in the series",
      ]);
      expect(
        within(form).getByRole("button", { name: "Reject: Expected, #6" }),
      ).toBeInTheDocument();
      expect(within(form).getByText(/AI can be wrong/)).toBeInTheDocument();
      expect(patches(calls)).toEqual([]);
    });

    it("puts an accepted value into the form, drops a rejected one, and saves only with Done", async () => {
      const calls = await open(UNSURE, { onLookup: () => ({ body: ANSWER }) });
      const form = await editing();
      fireEvent.click(fillButton(form));
      await within(form).findByText("AI filled 6 fields");

      fireEvent.click(within(form).getByRole("button", { name: /^Accept: Status/ }));
      expect(within(form).getByRole("radio", { name: "Ongoing" })).toHaveAttribute(
        "aria-checked",
        "true",
      );
      fireEvent.click(within(form).getByRole("button", { name: /^Accept: Books in the series/ }));
      expect(within(form).getByLabelText("Books in the series")).toHaveValue("7");
      fireEvent.click(within(form).getByRole("button", { name: /^Accept: Expected, #5/ }));
      fireEvent.click(within(form).getByRole("button", { name: /^Reject: Expected, #6/ }));
      fireEvent.click(within(form).getByRole("button", { name: /^Accept: Expected, #7/ }));
      expect(within(form).getByText("AI filled 1 field")).toBeInTheDocument();
      expect(patches(calls)).toEqual([]);
      fireEvent.click(within(form).getByRole("button", { name: /^Accept: Expected, Remove #2/ }));

      expect(within(form).queryByText(/AI filled/)).not.toBeInTheDocument();
      fireEvent.click(within(form).getByRole("button", { name: "Done" }));
      await waitFor(() =>
        expect(patches(calls)[0]).toMatchObject({
          status: "ongoing",
          totalBooks: 7,
          expected: [
            { number: 4, expectedYear: 2027, source: "manual" },
            { number: 5, expectedYear: 2029, source: "ai" },
            { number: 7, expectedYear: 2031, source: "ai" },
          ],
        }),
      );
    });

    it("accepts everything at once, or rejects everything and changes nothing", async () => {
      const calls = await open(UNSURE, { onLookup: () => ({ body: ANSWER }) });
      const form = await editing();
      fireEvent.click(fillButton(form));
      fireEvent.click(await within(form).findByRole("button", { name: "Reject all" }));
      expect(within(form).queryByText(/AI filled/)).not.toBeInTheDocument();
      expect(within(form).getByLabelText("Books in the series")).toHaveValue("5");

      fireEvent.click(fillButton(form));
      fireEvent.click(await within(form).findByRole("button", { name: "Accept all" }));
      expect(within(form).queryByText(/AI filled/)).not.toBeInTheDocument();
      fireEvent.click(within(form).getByRole("button", { name: "Done" }));

      await waitFor(() =>
        expect(patches(calls)[0]).toMatchObject({
          status: "ongoing",
          totalBooks: 7,
          expected: [
            { number: 4, expectedYear: 2027, source: "manual" },
            { number: 5, expectedYear: 2029, source: "ai" },
            { number: 6, source: "ai" },
            { number: 7, expectedYear: 2031, source: "ai" },
          ],
        }),
      );
    });

    describe("genres, tropes and age", () => {
      const BARE = series({ ...SAGA, ageRating: "none", genres: [], tropes: [] });
      const READER_BOOKS = [
        ...BOOKS,
        book({ id: "other", title: "Other", tropes: ["Found Family"] }),
      ];
      const READER_SERIES = [series({ id: "other-saga", title: "Other Saga", tropes: ["heist"] })];
      const READER_SPELLING = ["Found Family", "heist"];

      function tropeChips(form: HTMLElement) {
        const row = within(form)
          .getByRole("button", { name: /^Accept: Tropes/ })
          .closest("li") as HTMLElement;
        return within(row)
          .getAllByRole("listitem")
          .map((chip) => chip.textContent);
      }

      it("suggests them for empty fields, tropes as chips in the spelling of the reader's books and series", async () => {
        await open(BARE, {
          books: READER_BOOKS,
          otherSeries: READER_SERIES,
          onLookup: () => ({ body: ANSWER }),
        });
        const form = await editing();

        fireEvent.click(fillButton(form));
        await within(form).findByText(/AI filled/);

        expect(
          within(form)
            .getAllByRole("button", { name: /^Accept: (Age|Genres|Tropes)/ })
            .map((button) => button.getAttribute("aria-label")),
        ).toEqual([
          "Accept: Age, 18+",
          "Accept: Genres, Fantasy, Young adult",
          "Accept: Tropes, Found Family, heist",
        ]);
        expect(tropeChips(form)).toEqual(READER_SPELLING);
      });

      it("matches the reader's tropes as they are when the answer arrives, not when it was asked", async () => {
        let loadLists: () => void = () => {};
        const listsWait = new Promise((resolve) => (loadLists = () => resolve(null)));
        let answer: () => void = () => {};
        const wait = new Promise((resolve) => (answer = () => resolve(null)));
        await open(BARE, {
          books: READER_BOOKS,
          otherSeries: READER_SERIES,
          listsWait,
          onLookup: () => ({ body: ANSWER, wait }),
        });
        const form = await editing();
        fireEvent.click(fillButton(form));

        await act(async () => loadLists());
        await act(async () => answer());
        await within(form).findByText(/AI filled/);

        expect(tropeChips(form)).toEqual(READER_SPELLING);
      });

      it("puts accepted ones into the form and saves them with Done", async () => {
        const calls = await open(BARE, { onLookup: () => ({ body: ANSWER }) });
        const form = await editing();
        fireEvent.click(fillButton(form));
        await within(form).findByText(/AI filled/);

        fireEvent.click(within(form).getByRole("button", { name: /^Accept: Age/ }));
        fireEvent.click(within(form).getByRole("button", { name: /^Accept: Genres/ }));
        fireEvent.click(within(form).getByRole("button", { name: /^Accept: Tropes/ }));
        expect(within(form).getByRole("radio", { name: "18+" })).toHaveAttribute(
          "aria-checked",
          "true",
        );
        fireEvent.click(within(form).getByRole("button", { name: "Done" }));

        await waitFor(() =>
          expect(patches(calls)[0]).toMatchObject({
            ageRating: "18",
            genres: ["Fantasy", "Young adult"],
            tropes: ["found family", "Heist"],
          }),
        );
      });

      it("keeps a trope typed before Accept instead of the suggested ones", async () => {
        let answer: () => void = () => {};
        const wait = new Promise((resolve) => (answer = () => resolve(null)));
        const calls = await open(BARE, { onLookup: () => ({ body: ANSWER, wait }) });
        const form = await editing();
        fireEvent.click(fillButton(form));
        await act(async () => answer());
        await within(form).findByText(/AI filled/);

        const tropes = within(form).getByRole("textbox", { name: "Tropes" });
        fireEvent.change(tropes, { target: { value: "rivals" } });
        fireEvent.keyDown(tropes, { key: "Enter" });
        fireEvent.click(within(form).getByRole("button", { name: /^Accept: Tropes/ }));
        fireEvent.click(within(form).getByRole("button", { name: "Done" }));

        await waitFor(() => expect(patches(calls)[0]).toMatchObject({ tropes: ["rivals"] }));
      });

      it("suggests none of them when the answer is unsure", async () => {
        await open(BARE, { onLookup: () => ({ body: { ...ANSWER, confidence: "low" } }) });
        const form = await editing();
        fireEvent.click(fillButton(form));
        await within(form).findByText(/AI filled/);

        expect(
          within(form).queryByRole("button", { name: /^Accept: (Age|Genres|Tropes)/ }),
        ).toBeNull();
      });
    });

    describe("the annotation", () => {
      const PLAIN = series({ ...SAGA, annotation: undefined });
      const TEXT = "A schism splits the realm while a dragon wakes under the capital.";
      const DRAFT = {
        result: "draft",
        text: TEXT,
        foundAs: { title: "Roots of Ash", author: "A. Writer" },
        sources: [{ url: "https://example.net/roots-review", domain: "example.net" }],
      };

      function drafts(calls: Call[]) {
        return calls.filter((call) => call.path === "/api/annotations/draft");
      }

      afterEach(() => {
        localStorage.clear();
        act(() => resetLocale());
      });

      function acceptLabels(form: HTMLElement) {
        return within(form)
          .getAllByRole("button", { name: /^Accept: / })
          .map((button) => button.getAttribute("aria-label"));
      }

      it("is asked for the series with the lookup, and offered last with its sources", async () => {
        const calls = await open(PLAIN, {
          onLookup: () => ({ body: ANSWER }),
          onDraft: () => ({ body: DRAFT }),
        });
        const form = await editing();

        fireEvent.click(fillButton(form));
        await within(form).findByText(/AI filled/);

        expect(drafts(calls).map((call) => call.body)).toEqual([
          { title: "Roots of Ash", authors: ["A. Writer"], locale: "en", subject: "series" },
        ]);
        expect(lookups(calls)).toHaveLength(1);
        expect(acceptLabels(form).at(-1)).toBe("Accept: Annotation");
        expect(within(form).getByText(TEXT)).toBeInTheDocument();
        expect(within(form).getByRole("link", { name: "example.net" })).toHaveAttribute(
          "href",
          "https://example.net/roots-review",
        );
        expect(within(form).getByLabelText("Annotation")).toHaveValue("");
      });

      it("is asked for in the interface's language", async () => {
        setLocale("uk");
        const calls = await open(PLAIN, {
          onLookup: () => ({ body: ANSWER }),
          onDraft: () => ({ body: DRAFT }),
        });
        fireEvent.click(screen.getByRole("button", { name: "Редагувати серію" }));
        const form = await screen.findByRole("form", { name: "Редагування серії" });

        fireEvent.click(within(form).getByRole("button", { name: "Заповнити порожнє з ШІ" }));

        await waitFor(() => expect(drafts(calls)[0]?.body).toMatchObject({ locale: "uk" }));
      });

      it("is not asked for when the series has an annotation", async () => {
        const calls = await open(SAGA, {
          onLookup: () => ({ body: ANSWER }),
          onDraft: () => ({ body: DRAFT }),
        });
        const form = await editing();

        fireEvent.click(fillButton(form));
        await within(form).findByText(/AI filled/);

        expect(drafts(calls)).toEqual([]);
        expect(within(form).queryByRole("button", { name: "Accept: Annotation" })).toBeNull();
      });

      it("goes into the Annotation field with ✓ and is saved only with Done", async () => {
        const calls = await open(PLAIN, {
          onLookup: () => ({ body: ANSWER }),
          onDraft: () => ({ body: DRAFT }),
        });
        const form = await editing();
        fireEvent.click(fillButton(form));
        await within(form).findByText(/AI filled/);

        fireEvent.click(within(form).getByRole("button", { name: "Accept: Annotation" }));

        expect(within(form).getByLabelText("Annotation")).toHaveValue(TEXT);
        expect(patches(calls)).toEqual([]);
        fireEvent.click(within(form).getByRole("button", { name: "Done" }));
        await waitFor(() => expect(patches(calls)[0]).toMatchObject({ annotation: TEXT }));
      });

      it("never replaces an annotation typed before ✓", async () => {
        const calls = await open(PLAIN, {
          onLookup: () => ({ body: ANSWER }),
          onDraft: () => ({ body: DRAFT }),
        });
        const form = await editing();
        fireEvent.click(fillButton(form));
        await within(form).findByText(/AI filled/);

        fireEvent.change(within(form).getByLabelText("Annotation"), {
          target: { value: "My own words." },
        });
        fireEvent.click(within(form).getByRole("button", { name: "Accept: Annotation" }));
        fireEvent.click(within(form).getByRole("button", { name: "Done" }));

        await waitFor(() =>
          expect(patches(calls)[0]).toMatchObject({ annotation: "My own words." }),
        );
      });

      it("is taken by Accept all and saved with Done", async () => {
        const calls = await open(PLAIN, {
          onLookup: () => ({ body: ANSWER }),
          onDraft: () => ({ body: DRAFT }),
        });
        const form = await editing();
        fireEvent.click(fillButton(form));

        fireEvent.click(await within(form).findByRole("button", { name: "Accept all" }));
        expect(within(form).getByLabelText("Annotation")).toHaveValue(TEXT);
        fireEvent.click(within(form).getByRole("button", { name: "Done" }));

        await waitFor(() =>
          expect(patches(calls)[0]).toMatchObject({ status: "ongoing", annotation: TEXT }),
        );
      });

      it("is not offered when an annotation was typed while AI thought", async () => {
        let written: () => void = () => {};
        const wait = new Promise((resolve) => (written = () => resolve(null)));
        await open(PLAIN, {
          onLookup: () => ({ body: ANSWER }),
          onDraft: () => ({ body: DRAFT, wait }),
        });
        const form = await editing();
        fireEvent.click(fillButton(form));
        fireEvent.change(within(form).getByLabelText("Annotation"), {
          target: { value: "My own words." },
        });

        await act(async () => written());
        await within(form).findByText(/AI filled/);
        expect(within(form).queryByRole("button", { name: "Accept: Annotation" })).toBeNull();
        expect(within(form).getByLabelText("Annotation")).toHaveValue("My own words.");
      });

      it("offers the annotation alone when the lookup fails", async () => {
        await open(PLAIN, {
          onLookup: () => ({
            status: 502,
            body: { error: "Series lookup is unavailable right now" },
          }),
          onDraft: () => ({ body: DRAFT }),
        });
        const form = await editing();

        fireEvent.click(fillButton(form));

        expect(await within(form).findByText("AI filled 1 field")).toBeInTheDocument();
        expect(acceptLabels(form)).toEqual(["Accept: Annotation"]);
        expect(within(form).queryByRole("alert")).toBeNull();
      });

      it("asks for no more drafts once the lookup is over its daily limit", async () => {
        const calls = await open(PLAIN, {
          onLookup: () => ({ status: 429, body: { error: "Daily series lookup limit reached" } }),
          onDraft: () => ({ body: DRAFT }),
        });
        const form = await editing();
        fireEvent.click(fillButton(form));
        expect(await within(form).findByText("AI filled 1 field")).toBeInTheDocument();
        fireEvent.click(within(form).getByRole("button", { name: "Reject all" }));
        await waitFor(() => expect(within(form).queryByText(/AI filled/)).toBeNull());

        fireEvent.click(fillButton(form));

        expect(await within(form).findByRole("alert")).toHaveTextContent(
          "Today's search limit is used up.",
        );
        expect(lookups(calls)).toHaveLength(2);
        expect(drafts(calls)).toHaveLength(1);
      });

      it("waits for both answers and shows the panel once", async () => {
        let written: () => void = () => {};
        const wait = new Promise((resolve) => (written = () => resolve(null)));
        await open(PLAIN, {
          onLookup: () => ({ body: ANSWER }),
          onDraft: () => ({ body: DRAFT, wait }),
        });
        const form = await editing();
        fireEvent.click(fillButton(form));
        await later(30);

        expect(within(form).getByRole("status")).toHaveTextContent("Looking up the series…");
        expect(within(form).queryByText(/AI filled/)).toBeNull();

        await act(async () => written());
        await within(form).findByText(/AI filled/);
        expect(acceptLabels(form)).toContain("Accept: Annotation");
      });

      it("leaves out the row, and nothing else, when the draft fails, finds nothing or has no text", async () => {
        let reply: Reply = { status: 429, body: { error: "Daily annotation draft limit reached" } };
        await open(PLAIN, { onLookup: () => ({ body: ANSWER }), onDraft: () => reply });
        const form = await editing();

        fireEvent.click(fillButton(form));
        await within(form).findByText(/AI filled/);
        expect(within(form).queryByRole("button", { name: "Accept: Annotation" })).toBeNull();
        expect(within(form).queryByRole("alert")).toBeNull();

        reply = { body: { result: "unknown" } };
        fireEvent.click(within(form).getByRole("button", { name: "Reject all" }));
        await waitFor(() => expect(within(form).queryByText(/AI filled/)).toBeNull());
        fireEvent.click(fillButton(form));
        await within(form).findByText(/AI filled/);
        expect(within(form).queryByRole("button", { name: "Accept: Annotation" })).toBeNull();

        reply = { body: { ...DRAFT, text: undefined } };
        fireEvent.click(within(form).getByRole("button", { name: "Reject all" }));
        await waitFor(() => expect(within(form).queryByText(/AI filled/)).toBeNull());
        fireEvent.click(fillButton(form));
        await within(form).findByText(/AI filled/);
        expect(within(form).queryByRole("button", { name: "Accept: Annotation" })).toBeNull();
      });

      it("offers the annotation alone when the lookup cannot tell which series this is", async () => {
        await open(PLAIN, {
          onLookup: () => ({ body: { result: "unknown" } }),
          onDraft: () => ({ body: DRAFT }),
        });
        const form = await editing();

        fireEvent.click(fillButton(form));

        expect(await within(form).findByText("AI filled 1 field")).toBeInTheDocument();
        expect(acceptLabels(form)).toEqual(["Accept: Annotation"]);
        expect(within(form).queryByText(/^Found:/)).toBeNull();
      });

      it("offers the annotation when the series has everything else AI knows", async () => {
        await open(PLAIN, {
          onLookup: () => ({
            body: { ...ANSWER, series: { ...ANSWER.series, books: [out(1), out(2), out(3)] } },
          }),
          onDraft: () => ({ body: DRAFT }),
        });
        const form = await editing();

        fireEvent.click(fillButton(form));

        expect(await within(form).findByText("AI filled 1 field")).toBeInTheDocument();
        expect(within(form).getByText("Found: Корни хаоса (Roots of Ash)")).toBeInTheDocument();
      });
    });

    it("never overwrites what was filled in while it thought or after it answered", async () => {
      let answer: () => void = () => {};
      const wait = new Promise((resolve) => (answer = () => resolve(null)));
      const calls = await open(UNSURE, { onLookup: () => ({ body: ANSWER, wait }) });
      const form = await editing();
      fireEvent.click(fillButton(form));
      fireEvent.click(within(form).getByRole("radio", { name: "Complete" }));

      await act(async () => answer());
      await within(form).findByText(/AI filled/);
      expect(within(form).queryByRole("button", { name: /^Accept: Status/ })).toBeNull();
      fireEvent.change(within(form).getByLabelText("Books in the series"), {
        target: { value: "9" },
      });
      fireEvent.click(within(form).getByRole("button", { name: /^Accept: Books in the series/ }));
      expect(within(form).getByLabelText("Books in the series")).toHaveValue("9");
      fireEvent.click(within(form).getByRole("button", { name: "Done" }));

      await waitFor(() =>
        expect(patches(calls)[0]).toMatchObject({ status: "complete", totalBooks: 9 }),
      );
    });

    it("leaves expected numbers alone when the answer is unsure", async () => {
      await open(UNSURE, { onLookup: () => ({ body: { ...ANSWER, confidence: "low" } }) });
      const form = await editing();
      fireEvent.click(fillButton(form));

      expect(await within(form).findByText("AI filled 2 fields")).toBeInTheDocument();
      expect(within(form).queryByRole("button", { name: /^Accept: Expected/ })).toBeNull();
    });

    it("says when it cannot tell which series this is, and asks again with Try again", async () => {
      const calls = await open(UNSURE, { onLookup: () => ({ body: { result: "unknown" } }) });
      const form = await editing();
      fireEvent.click(fillButton(form));

      expect(
        await within(form).findByText("AI is not sure which series this is"),
      ).toBeInTheDocument();
      fireEvent.click(within(form).getByRole("button", { name: "Try again" }));
      await waitFor(() => expect(lookups(calls)).toHaveLength(2));
    });

    it("says so when the series already has everything AI knows", async () => {
      await open(SAGA, {
        onLookup: () => ({
          body: { ...ANSWER, series: { ...ANSWER.series, books: [out(1), out(2), out(3)] } },
        }),
      });
      const form = await editing();
      fireEvent.click(fillButton(form));

      expect(
        await within(form).findByText("Everything AI knows is already here"),
      ).toBeInTheDocument();
      fireEvent.click(within(form).getByRole("button", { name: "Hide" }));
      expect(within(form).queryByText("Everything AI knows is already here")).toBeNull();
    });

    it("explains a failed fill, with Try again except over the daily limit", async () => {
      let reply: Reply = { status: 429, body: { error: "Daily series lookup limit reached" } };
      await open(UNSURE, { onLookup: () => reply });
      const form = await editing();
      fireEvent.click(fillButton(form));

      expect(await within(form).findByRole("alert")).toHaveTextContent(
        "Today's search limit is used up. Fill the fields in by hand or try again tomorrow.",
      );
      expect(within(form).queryByRole("button", { name: "Try again" })).toBeNull();

      reply = { status: 502, body: { error: "Series lookup is unavailable right now" } };
      fireEvent.click(fillButton(form));
      expect(await within(form).findByRole("alert")).toHaveTextContent(
        "Series search is unavailable right now",
      );
      expect(within(form).getByRole("button", { name: "Try again" })).toBeInTheDocument();
    });

    it("stops with Cancel, and an answer that comes later changes nothing", async () => {
      let answer: () => void = () => {};
      const wait = new Promise((resolve) => (answer = () => resolve(null)));
      await open(UNSURE, { onLookup: () => ({ body: ANSWER, wait, late: true }) });
      const form = await editing();
      fireEvent.click(fillButton(form));
      expect(within(form).getByRole("status")).toHaveTextContent("Looking up the series…");
      expect(fillButton(form)).toBeDisabled();

      fireEvent.click(within(form).getByRole("button", { name: "Stop the AI fill" }));
      await act(async () => answer());
      await later(30);

      expect(within(form).queryByText("Looking up the series…")).toBeNull();
      expect(within(form).queryByText(/AI filled/)).toBeNull();
      expect(fillButton(form)).toBeEnabled();
    });

    it("saves with Done without waiting for the answer", async () => {
      const calls = await open(UNSURE, {
        onLookup: () => ({ body: ANSWER, wait: new Promise(() => {}) }),
      });
      const form = await editing();
      fireEvent.click(fillButton(form));
      fireEvent.click(within(form).getByRole("button", { name: "Done" }));

      await waitFor(() => expect(patches(calls)).toHaveLength(1));
      await waitFor(() => expect(screen.queryByRole("form")).not.toBeInTheDocument());
    });

    it("cannot be asked without a title and an author", async () => {
      await open();
      const form = await editing();
      const author = within(form).getByLabelText("Author");
      const title = within(form).getByLabelText("Title");

      fireEvent.change(author, { target: { value: " " } });
      expect(fillButton(form)).toBeDisabled();
      fireEvent.change(author, { target: { value: "A. Writer" } });
      fireEvent.change(title, { target: { value: "" } });
      expect(fillButton(form)).toBeDisabled();
      fireEvent.change(title, { target: { value: "Roots of Ash" } });
      expect(fillButton(form)).toBeEnabled();
    });
  });

  describe("states", () => {
    it("says so when the series does not exist", async () => {
      serve();
      renderApp(<SeriesPage id="gone" />);

      expect(await screen.findByRole("heading", { name: "Series not found" })).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Back to the library" })).toHaveAttribute(
        "href",
        "/library",
      );
    });

    it("offers to try again when the series cannot be loaded", async () => {
      let down = true;
      mockApi(({ path }) => {
        if (path === "/api/series/saga") {
          return down
            ? { status: 500, body: { error: "Failed to fetch series" } }
            : { body: { series: SAGA, books: [] } };
        }
        if (path === "/api/progress") return { body: { entries: [] } };
      });
      renderApp(<SeriesPage id="saga" />);

      expect(await screen.findByText("Could not load this series")).toBeInTheDocument();
      down = false;
      fireEvent.click(screen.getByRole("button", { name: "Try again" }));
      expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("Roots of Ash");
    });
  });
});
