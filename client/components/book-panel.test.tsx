import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { SWRConfig } from "swr";
import { AuthProvider, useAuth } from "@/lib/auth-context";
import { resetLocale, setLocale } from "@/lib/i18n";
import {
  book,
  booksResponse,
  choose,
  finishAnimation,
  mockApi,
  pretendAnimations,
  renderApp,
  series,
  type Call,
} from "@/test/helpers";
import { BOOK_LIST_KEY, useBook, useBooks, type Book } from "@/lib/books";
import { BookPanel, BookPanelLoading } from "./book-panel";

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }));
const location = vi.hoisted(() => ({ pathname: "/books/b1", search: "" }));

vi.mock("next/navigation", () => ({
  useRouter: () => router,
  usePathname: () => location.pathname,
  useParams: () => ({ id: location.pathname.split("/")[2] }),
  useSearchParams: () => new URLSearchParams(location.search),
}));

const saga = series({ id: "saga", title: "Saga of Ash" });

type Reply = { status?: number; body?: unknown; wait?: Promise<unknown>; late?: boolean };

function later(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

type Options = {
  percent?: number;
  onPatch?: (call: Call) => Reply | undefined;
  onDelete?: (call: Call) => Reply | undefined;
  onDraft?: (call: Call) => Reply;
  covers?: (string | { coverUrl?: string; title: string; authors: string[] })[] | "down";
  seriesWait?: Promise<unknown>;
};

function serve(
  initial: Book,
  { percent, onPatch, onDelete, onDraft, covers = [], seriesWait }: Options = {},
) {
  let current = initial;
  const calls = mockApi((call) => {
    const { method, path, body } = call;
    if (method === "PATCH" && path === `/api/books/${initial.id}`) {
      const reply = onPatch?.(call);
      if (reply) return reply;
      const next: Record<string, unknown> = { ...current };
      for (const [key, value] of Object.entries(body as object)) {
        if (value === null) delete next[key];
        else next[key] = value;
      }
      current = next as Book;
      return { body: current, wait: later(30) };
    }
    if (method === "POST" && path === "/api/annotations/draft") {
      return onDraft?.(call) ?? { status: 500, body: { error: "Failed to write the annotation" } };
    }
    if (method === "DELETE" && path === `/api/books/${initial.id}`) {
      return onDelete?.(call) ?? { status: 204 };
    }
    if (path === `/api/books/${initial.id}`) return { body: current };
    if (path === "/api/series") return { body: { series: [saga] }, wait: seriesWait };
    if (path === "/api/progress") {
      return {
        body: {
          entries:
            percent === undefined
              ? []
              : [{ id: "p1", bookId: initial.id, date: "2026-11-01", percent }],
        },
      };
    }
    if (path.startsWith("/api/books/search")) {
      if (covers === "down") return { status: 502, body: { error: "Book search is unavailable" } };
      return {
        body: {
          results: covers.map((cover, index) => ({
            volumeId: `v${index}`,
            ...(typeof cover === "string"
              ? { title: initial.title, authors: [initial.author], coverUrl: cover }
              : cover),
          })),
        },
      };
    }
    if (path.startsWith("/api/books?")) return booksResponse([current]);
  });
  return calls;
}

function patches(calls: Call[]) {
  return calls.filter((call) => call.method === "PATCH").map((call) => call.body);
}

async function open(initial: Book, options?: Parameters<typeof serve>[1]) {
  const calls = serve(initial, options);
  renderApp(<BookPanel id={initial.id} closeBy="back" />);
  await screen.findByRole("heading", { name: initial.title });
  return calls;
}

function rowNames() {
  return [...document.querySelectorAll("dt")].map((term) => term.textContent);
}

describe("BookPanel", () => {
  beforeEach(() => {
    router.back.mockReset();
    router.replace.mockReset();
    location.pathname = "/books/b1";
    location.search = "";
  });

  afterEach(async () => {
    await act(() => later(80));
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe("opened for a review", () => {
    const finished = { id: "b1", title: "Ash", status: "read" as const, rating: 4 };

    it("scrolls Impressions to the top and puts the cursor at the end of My note", async () => {
      const scrolled = vi.mocked(Element.prototype.scrollIntoView);
      scrolled.mockClear();
      location.search = "review";
      await open(book({ ...finished, notes: "Half way" }));

      const note = screen.getByRole("textbox", { name: "My note" });
      await waitFor(() => expect(note).toHaveFocus());
      expect((note as HTMLTextAreaElement).selectionStart).toBe("Half way".length);
      expect((note as HTMLTextAreaElement).selectionEnd).toBe("Half way".length);
      const target = scrolled.mock.contexts.at(-1) as Element;
      expect(target.contains(screen.getByRole("heading", { name: "Impressions" }))).toBe(true);
      expect(target.contains(screen.getByRole("group", { name: "Rating" }))).toBe(false);
      expect(scrolled).toHaveBeenLastCalledWith({ block: "start" });
    });

    it("focuses an empty note too, and leaves the rating where it is", async () => {
      location.search = "review";
      await open(book({ ...finished, rating: undefined }));

      await waitFor(() => expect(screen.getByRole("textbox", { name: "My note" })).toHaveFocus());
      const rating = screen.getByRole("group", { name: "Rating" });
      expect(rating.contains(document.activeElement)).toBe(false);
    });

    it("waits for the book from the server, so a note written elsewhere is not saved over", async () => {
      location.search = "review";
      const fresh = book({ ...finished, notes: "Written on the phone" });
      const calls = mockApi((call) => {
        if (call.method === "PATCH") return { body: { ...fresh, ...(call.body as object) } };
        if (call.path === "/api/books/b1") return { body: fresh, wait: later(120) };
        if (call.path === "/api/series") return { body: { series: [saga] } };
        if (call.path === "/api/progress") return { body: { entries: [] } };
      });
      const cache = new Map<string, unknown>([
        [
          "/api/books/b1",
          { data: { ...fresh, notes: "Old" }, isValidating: false, isLoading: false },
        ],
      ]);
      render(
        <SWRConfig value={{ provider: () => cache as never, dedupingInterval: 0 }}>
          <AuthProvider>
            <BookPanel id="b1" closeBy="back" />
          </AuthProvider>
        </SWRConfig>,
      );

      const note = await screen.findByRole("textbox", { name: "My note" });
      await waitFor(() => expect(note).toHaveFocus());
      expect(note).toHaveValue("Written on the phone");
      expect((note as HTMLTextAreaElement).selectionStart).toBe("Written on the phone".length);

      fireEvent.keyDown(document, { key: "Escape" });
      await waitFor(() => expect(router.back).toHaveBeenCalledOnce());
      expect(calls.filter((call) => call.method === "PATCH")).toEqual([]);
    });

    it("does not land on a cached note when the book cannot be loaded", async () => {
      location.search = "review";
      const cached = book({ ...finished, notes: "Old" });
      mockApi((call) => {
        if (call.path === "/api/books/b1") {
          return { status: 500, body: { error: "Failed to load book" } };
        }
        if (call.path === "/api/series") return { body: { series: [saga] } };
        if (call.path === "/api/progress") return { body: { entries: [] } };
      });
      const cache = new Map<string, unknown>([
        ["/api/books/b1", { data: cached, isValidating: false, isLoading: false }],
      ]);
      render(
        <SWRConfig value={{ provider: () => cache as never, dedupingInterval: 0 }}>
          <AuthProvider>
            <BookPanel id="b1" closeBy="back" />
          </AuthProvider>
        </SWRConfig>,
      );

      const note = await screen.findByRole("textbox", { name: "My note" });
      await later(200);
      expect(note).not.toHaveFocus();
      expect(note).toHaveValue("Old");
    });

    it("takes review out of the address once it has landed, so Back to it does not jump again", async () => {
      window.history.replaceState(null, "", "/books/b1?review");
      location.search = "review";
      await open(book({ ...finished }));

      await waitFor(() => expect(screen.getByRole("textbox", { name: "My note" })).toHaveFocus());
      expect(window.location.pathname).toBe("/books/b1");
      expect(window.location.search).toBe("");
      window.history.replaceState(null, "", "/");
    });

    it("leaves Impressions alone when the panel is opened the usual way", async () => {
      const scrolled = vi.mocked(Element.prototype.scrollIntoView);
      scrolled.mockClear();
      await open(book(finished));
      await later(30);

      expect(screen.getByRole("textbox", { name: "My note" })).not.toHaveFocus();
      expect(scrolled).not.toHaveBeenCalled();
    });
  });

  describe("fields by status", () => {
    it("shows progress from the log and both dates while reading, and no rating", async () => {
      await open(book({ id: "b1", title: "Ash", status: "reading", pages: 830 }), {
        percent: 50,
      });

      expect(rowNames()).toEqual([
        "I have it",
        "Format",
        "Pages",
        "Status",
        "Progress",
        "Started",
        "Finished",
      ]);
      expect(await screen.findByRole("progressbar", { name: "Progress" })).toHaveAttribute(
        "aria-valuetext",
        "50% read",
      );
      expect(screen.getByRole("button", { name: "Finished: Pick a date" })).toBeInTheDocument();
    });

    it("shows nothing past the status for a book still to read", async () => {
      await open(book({ id: "b1", title: "Ash", status: "want" }));

      expect(rowNames()).toEqual(["I have it", "Format", "Pages", "Status"]);
    });

    it("shows where a dropped book stopped, its rating and dates", async () => {
      await open(
        book({
          id: "b1",
          title: "Ash",
          status: "dropped",
          rating: 2,
          startedAt: "2026-10-03T00:00:00.000Z",
        }),
        { percent: 31 },
      );

      expect(rowNames()).toEqual([
        "I have it",
        "Format",
        "Pages",
        "Status",
        "Progress",
        "Rating",
        "Started",
        "Finished",
      ]);
      expect(await screen.findByText("31%")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Started: Oct 3, 2026" })).toBeInTheDocument();
    });

    it("shows the rating and dates of a read book without progress", async () => {
      await open(book({ id: "b1", title: "Ash", status: "read", rating: 4 }));

      expect(rowNames()).toEqual([
        "I have it",
        "Format",
        "Pages",
        "Status",
        "Rating",
        "Started",
        "Finished",
      ]);
    });

    it("shows no reading status for a book on the wishlist", async () => {
      await open(book({ id: "b1", title: "Ash", ownership: "wanted", status: "read" }));

      expect(rowNames()).toEqual(["I have it", "Format", "Pages"]);
      expect(screen.getByRole("radio", { name: "Want" })).toBeChecked();
    });
  });

  describe("fields by format", () => {
    it("gives an audiobook a duration and says Listening", async () => {
      await open(
        book({
          id: "b1",
          title: "Ash",
          format: "audio",
          status: "reading",
          durationMinutes: 870,
        }),
      );

      expect(rowNames()).toContain("Duration");
      expect(rowNames()).not.toContain("Pages");
      expect(screen.getByRole("spinbutton", { name: "Hours" })).toHaveValue(14);
      expect(screen.getByRole("spinbutton", { name: "Minutes" })).toHaveValue(30);
      expect(screen.getByRole("combobox", { name: "Status" })).toHaveTextContent("Listening");
    });

    it("lets an audiobook be chosen and saves the duration in minutes", async () => {
      const calls = await open(book({ id: "b1", title: "Ash", status: "read" }));

      choose(screen.getByRole("combobox", { name: "Format" }), "Audiobook");
      await waitFor(() => expect(patches(calls)).toEqual([{ format: "audio" }]));
      expect(screen.getByRole("combobox", { name: "Status" })).toHaveTextContent("Listened");

      const hours = await screen.findByRole("spinbutton", { name: "Hours" });
      fireEvent.focus(hours);
      fireEvent.change(hours, { target: { value: "2" } });
      fireEvent.change(screen.getByRole("spinbutton", { name: "Minutes" }), {
        target: { value: "5" },
      });
      fireEvent.blur(hours, { relatedTarget: document.body });

      await waitFor(() =>
        expect(patches(calls)).toEqual([{ format: "audio" }, { durationMinutes: 125 }]),
      );
    });
  });

  describe("autosave", () => {
    it("saves a choice at once and undoes it from the toast", async () => {
      const calls = await open(book({ id: "b1", title: "Ash", status: "read", rating: 2 }));

      fireEvent.click(screen.getByRole("button", { name: "Rate 4 out of 5" }));

      expect(await screen.findByText("Saved")).toBeInTheDocument();
      expect(patches(calls)).toEqual([{ rating: 4 }]);

      fireEvent.click(screen.getByRole("button", { name: "Undo" }));

      await waitFor(() => expect(patches(calls)).toEqual([{ rating: 4 }, { rating: 2 }]));
      expect(await screen.findByText("Change undone")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Rate 2 out of 5" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
    });

    it("undoes a value that was empty by clearing it", async () => {
      const calls = await open(book({ id: "b1", title: "Ash", status: "read" }));

      fireEvent.click(screen.getByRole("button", { name: "Rate 5 out of 5" }));
      fireEvent.click(await screen.findByRole("button", { name: "Undo" }));

      await waitFor(() => expect(patches(calls)).toEqual([{ rating: 5 }, { rating: null }]));
    });

    it("clears the rating when the chosen star is pressed again", async () => {
      const calls = await open(book({ id: "b1", title: "Ash", status: "read", rating: 3 }));

      expect(screen.queryByRole("button", { name: "Clear" })).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Rate 3 out of 5" }));

      await waitFor(() => expect(patches(calls)).toEqual([{ rating: null }]));
    });

    it("sends quick changes one after another, in the order they were made", async () => {
      let release: () => void = () => {};
      const first = new Promise<void>((resolve) => {
        release = resolve;
      });
      let held = false;
      const calls = await open(book({ id: "b1", title: "Ash", status: "read" }), {
        onPatch: () => {
          if (held) return undefined;
          held = true;
          return { body: book({ id: "b1", title: "Ash", status: "read", rating: 3 }), wait: first };
        },
      });

      fireEvent.click(screen.getByRole("button", { name: "Rate 3 out of 5" }));
      fireEvent.click(screen.getByRole("button", { name: "Rate 5 out of 5" }));

      await waitFor(() => expect(patches(calls)).toEqual([{ rating: 3 }]));
      release();
      await waitFor(() => expect(patches(calls)).toEqual([{ rating: 3 }, { rating: 5 }]));
      await waitFor(() =>
        expect(screen.getByRole("button", { name: "Rate 5 out of 5" })).toHaveAttribute(
          "aria-pressed",
          "true",
        ),
      );
    });

    it("saves the note when the field is left", async () => {
      const calls = await open(book({ id: "b1", title: "Ash" }));
      const note = screen.getByRole("textbox", { name: "My note" });

      fireEvent.focus(note);
      fireEvent.change(note, { target: { value: "A gift from Mum" } });
      expect(patches(calls)).toEqual([]);
      fireEvent.blur(note);

      await waitFor(() => expect(patches(calls)).toEqual([{ notes: "A gift from Mum" }]));
      expect(await screen.findByText("Saved")).toBeInTheDocument();
    });

    it("keeps the typed text and offers Retry when saving fails", async () => {
      let failing = true;
      const calls = await open(book({ id: "b1", title: "Ash" }), {
        onPatch: () =>
          failing ? { status: 500, body: { error: "Failed to update book" } } : undefined,
      });
      const note = screen.getByRole("textbox", { name: "My note" });

      fireEvent.focus(note);
      fireEvent.change(note, { target: { value: "Lent to Olena" } });
      fireEvent.blur(note);

      expect(await screen.findByRole("alert")).toHaveTextContent("Could not save");
      expect(note).toHaveValue("Lent to Olena");

      failing = false;
      fireEvent.click(screen.getByRole("button", { name: "Retry" }));

      await waitFor(() =>
        expect(patches(calls)).toEqual([{ notes: "Lent to Olena" }, { notes: "Lent to Olena" }]),
      );
      expect(await screen.findByText("Saved")).toBeInTheDocument();
      expect(note).toHaveValue("Lent to Olena");
    });

    it("puts a failed choice back as it was", async () => {
      await open(book({ id: "b1", title: "Ash", ownership: "owned" }), {
        onPatch: () => ({ status: 500, body: { error: "Failed to update book" } }),
      });

      fireEvent.click(screen.getByRole("radio", { name: "Want" }));

      expect(await screen.findByRole("alert")).toBeInTheDocument();
      expect(screen.getByRole("radio", { name: "Yes" })).toBeChecked();
    });

    it("saves an unsaved note before closing, then closes", async () => {
      const calls = await open(book({ id: "b1", title: "Ash" }));
      const note = screen.getByRole("textbox", { name: "My note" });

      fireEvent.focus(note);
      fireEvent.change(note, { target: { value: "Half way" } });
      fireEvent.keyDown(note, { key: "Escape" });

      await waitFor(() => expect(router.back).toHaveBeenCalledOnce());
      expect(patches(calls)).toEqual([{ notes: "Half way" }]);
    });

    it("stays open when the unsaved note cannot be saved", async () => {
      await open(book({ id: "b1", title: "Ash" }), {
        onPatch: () => ({ status: 500, body: { error: "Failed to update book" } }),
      });
      const note = screen.getByRole("textbox", { name: "My note" });

      fireEvent.focus(note);
      fireEvent.change(note, { target: { value: "Half way" } });
      fireEvent.click(screen.getByRole("button", { name: "Close" }));

      expect(await screen.findByRole("alert")).toBeInTheDocument();
      expect(router.back).not.toHaveBeenCalled();
      expect(note).toHaveValue("Half way");
    });

    it("slides away and goes back without sliding in again when the note is saved", async () => {
      const animations = pretendAnimations();
      await open(book({ id: "b1", title: "Ash" }));
      const note = screen.getByRole("textbox", { name: "My note" });
      const dialog = screen.getByRole("dialog");

      fireEvent.focus(note);
      fireEvent.change(note, { target: { value: "Half way" } });
      fireEvent.click(screen.getByRole("button", { name: "Close" }));
      await waitFor(() => expect(dialog.className).toContain("animate-panel-out"));
      expect(router.back).not.toHaveBeenCalled();
      finishAnimation(dialog);

      expect(router.back).toHaveBeenCalledOnce();
      expect(dialog.className).toContain("animate-panel-out");
      animations.mockRestore();
    });

    it("stays open and usable when the unsaved note cannot be saved, even with animations", async () => {
      const animations = pretendAnimations();
      await open(book({ id: "b1", title: "Ash" }), {
        onPatch: () => ({ status: 500, body: { error: "Failed to update book" } }),
      });
      const note = screen.getByRole("textbox", { name: "My note" });
      const dialog = screen.getByRole("dialog");

      fireEvent.focus(note);
      fireEvent.change(note, { target: { value: "Half way" } });
      fireEvent.click(screen.getByRole("button", { name: "Close" }));
      expect(await screen.findByRole("alert")).toBeInTheDocument();
      finishAnimation(dialog);

      expect(router.back).not.toHaveBeenCalled();
      expect(dialog.className).not.toContain("-out");
      expect(dialog).toBeVisible();
      animations.mockRestore();
    });

    it("renames the book in place", async () => {
      const calls = await open(book({ id: "b1", title: "Ash", author: "A. Writer" }));

      fireEvent.click(screen.getByRole("button", { name: "Rename" }));
      const title = screen.getByRole("textbox", { name: "Title" });
      expect(title).toHaveFocus();
      fireEvent.focus(title);
      fireEvent.change(title, { target: { value: "Ash and Ember" } });
      fireEvent.keyDown(title, { key: "Enter" });

      expect(await screen.findByRole("heading", { name: "Ash and Ember" })).toBeInTheDocument();
      expect(patches(calls)).toEqual([{ title: "Ash and Ember" }]);
      expect(screen.getByRole("button", { name: "Rename" })).toBeInTheDocument();
    });

    it("saves a date picked for the start", async () => {
      const calls = await open(book({ id: "b1", title: "Ash", status: "reading" }));

      fireEvent.click(screen.getByRole("button", { name: "Started: Pick a date" }));
      const input = screen.getByLabelText("Started");
      fireEvent.change(input, { target: { value: "2026-10-03" } });
      fireEvent.blur(input);

      await waitFor(() => expect(patches(calls)).toEqual([{ startedAt: "2026-10-03" }]));
      expect(
        await screen.findByRole("button", { name: "Started: Oct 3, 2026" }),
      ).toBeInTheDocument();
    });

    it("leaves the focus where it went when the date field is left", async () => {
      await open(book({ id: "b1", title: "Ash", status: "reading" }));

      fireEvent.click(screen.getByRole("button", { name: "Started: Pick a date" }));
      const input = screen.getByLabelText("Started");
      const note = screen.getByRole("textbox", { name: "My note" });
      note.focus();
      fireEvent.blur(input, { relatedTarget: note });

      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(note).toHaveFocus();
    });

    it("keeps a number being typed when an earlier save of it comes back", async () => {
      let release: () => void = () => {};
      const slow = new Promise<void>((resolve) => {
        release = resolve;
      });
      const calls = await open(book({ id: "b1", title: "Ash" }), {
        onPatch: () => ({ body: book({ id: "b1", title: "Ash", pages: 830 }), wait: slow }),
      });
      const pages = screen.getByRole("spinbutton", { name: "Pages" });

      fireEvent.focus(pages);
      fireEvent.change(pages, { target: { value: "830" } });
      fireEvent.blur(pages);
      fireEvent.focus(pages);
      fireEvent.change(pages, { target: { value: "831" } });
      release();

      await waitFor(() => expect(patches(calls)).toEqual([{ pages: 830 }]));
      await screen.findByText("Saved");
      expect(pages).toHaveValue(831);
    });

    it("never offers to enter progress", async () => {
      await open(book({ id: "b1", title: "Ash", status: "reading" }), { percent: 40 });

      const progress = await screen.findByRole("progressbar", { name: "Progress" });
      expect(within(progress.parentElement as HTMLElement).queryByRole("spinbutton")).toBeNull();
      expect(screen.queryByRole("button", { name: /mark page/i })).not.toBeInTheDocument();
    });
  });

  describe("links", () => {
    it("adds a link with two languages and removes it", async () => {
      const calls = await open(book({ id: "b1", title: "Ash" }));

      fireEvent.click(screen.getByRole("button", { name: "link" }));
      choose(screen.getByRole("combobox", { name: "Type" }), "Online");
      fireEvent.change(screen.getByRole("textbox", { name: "Link" }), {
        target: { value: "https://bookmate.ru/books/ash" },
      });
      fireEvent.click(screen.getByRole("button", { name: "language" }));
      fireEvent.change(screen.getByRole("searchbox", { name: "Find a language" }), {
        target: { value: "eng" },
      });
      expect(screen.queryByRole("checkbox", { name: /Russian/ })).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("checkbox", { name: /English/ }));
      fireEvent.change(screen.getByRole("searchbox", { name: "Find a language" }), {
        target: { value: "" },
      });
      fireEvent.click(screen.getByRole("checkbox", { name: /Russian/ }));
      fireEvent.click(screen.getByRole("button", { name: "Add" }));

      await waitFor(() =>
        expect(patches(calls)).toEqual([
          {
            links: [
              { kind: "online", languages: ["ru", "en"], url: "https://bookmate.ru/books/ash" },
            ],
          },
        ]),
      );
      const row = (await screen.findByRole("link", { name: "Open Online on bookmate.ru" }))
        .parentElement as HTMLElement;
      expect(within(row).getByText("RU")).toBeInTheDocument();
      expect(within(row).getByText("EN")).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Remove the link to bookmate.ru" }));
      await waitFor(() => expect(patches(calls).at(-1)).toEqual({ links: [] }));
    });

    it("offers paper, e-book, audio and online links, and no free download", async () => {
      await open(book({ id: "b1", title: "Ash" }));

      fireEvent.click(screen.getByRole("button", { name: "link" }));
      fireEvent.click(screen.getByRole("combobox", { name: "Type" }));

      expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual([
        "Paper",
        "E-book",
        "Audio",
        "Online",
      ]);
    });

    it("asks for a language before adding a link", async () => {
      const calls = await open(book({ id: "b1", title: "Ash" }));

      fireEvent.click(screen.getByRole("button", { name: "link" }));
      fireEvent.change(screen.getByRole("textbox", { name: "Link" }), {
        target: { value: "https://example.com/ash" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Add" }));

      expect(screen.getByRole("alert")).toHaveTextContent("Choose at least one language.");
      expect(patches(calls)).toEqual([]);
    });
  });

  describe("impressions", () => {
    it("turns preset and own moods on and off", async () => {
      const calls = await open(book({ id: "b1", title: "Ash", moods: ["Tense"] }));

      fireEvent.click(screen.getByRole("button", { name: "Gripping" }));
      await waitFor(() => expect(patches(calls)).toEqual([{ moods: ["Tense", "Gripping"] }]));

      fireEvent.click(screen.getByRole("button", { name: "own" }));
      const field = screen.getByRole("textbox", { name: "Your own mood" });
      fireEvent.change(field, { target: { value: "tense" } });
      fireEvent.keyDown(field, { key: "Enter" });
      expect(screen.getByRole("alert")).toHaveTextContent("This mood is already here.");

      fireEvent.change(field, { target: { value: "Strange and quiet" } });
      fireEvent.keyDown(field, { key: "Enter" });
      await waitFor(() =>
        expect(patches(calls).at(-1)).toEqual({
          moods: ["Tense", "Gripping", "Strange and quiet"],
        }),
      );
      expect(screen.getByRole("button", { name: "Strange and quiet" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );

      fireEvent.click(screen.getByRole("button", { name: "Tense" }));
      await waitFor(() =>
        expect(patches(calls).at(-1)).toEqual({ moods: ["Gripping", "Strange and quiet"] }),
      );
    });

    it("answers whether to recommend and clears the answer on a second press", async () => {
      const calls = await open(book({ id: "b1", title: "Ash" }));

      fireEvent.click(screen.getByRole("button", { name: "Maybe" }));
      await waitFor(() => expect(patches(calls)).toEqual([{ recommend: "maybe" }]));
      fireEvent.click(screen.getByRole("button", { name: "Maybe" }));
      await waitFor(() => expect(patches(calls).at(-1)).toEqual({ recommend: null }));
    });

    it("adds a quote with its page and removes it", async () => {
      const kept = { text: "Old words.", page: 3 };
      const calls = await open(book({ id: "b1", title: "Ash", quotes: [kept] }));

      fireEvent.click(screen.getByRole("button", { name: "quote" }));
      fireEvent.change(screen.getByRole("textbox", { name: "Quote" }), {
        target: { value: "To see the dawn, live through the night." },
      });
      fireEvent.change(screen.getByRole("spinbutton", { name: "Page" }), {
        target: { value: "214" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Add" }));

      await waitFor(() =>
        expect(patches(calls)).toEqual([
          { quotes: [kept, { text: "To see the dawn, live through the night.", page: 214 }] },
        ]),
      );
      expect(await screen.findByText("p. 214")).toBeInTheDocument();

      fireEvent.click(screen.getAllByRole("button", { name: "Remove the quote" })[0]);
      await waitFor(() =>
        expect(patches(calls).at(-1)).toEqual({
          quotes: [{ text: "To see the dawn, live through the night.", page: 214 }],
        }),
      );
    });
  });

  describe("delete", () => {
    it("asks first with Cancel focused, and Cancel keeps the book", async () => {
      const calls = await open(book({ id: "b1", title: "Ash", seriesId: "saga", seriesNumber: 1 }));

      fireEvent.click(screen.getByRole("button", { name: "Delete book" }));

      const dialog = screen.getByRole("alertdialog", { name: "Delete “Ash”?" });
      expect(dialog).toHaveAccessibleDescription(/from the series “Saga of Ash”/);
      expect(within(dialog).getByRole("button", { name: "Cancel" })).toHaveFocus();
      fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));

      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      expect(calls.some((call) => call.method === "DELETE")).toBe(false);
    });

    it("deletes the book and closes the panel", async () => {
      const calls = await open(book({ id: "b1", title: "Ash" }));

      fireEvent.click(screen.getByRole("button", { name: "Delete book" }));
      fireEvent.click(
        within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete" }),
      );

      await waitFor(() => expect(router.back).toHaveBeenCalledOnce());
      expect(calls).toContainEqual({ method: "DELETE", path: "/api/books/b1", body: undefined });
    });

    it("lets the dialog and the panel slide away before it goes back, once the book is deleted", async () => {
      const animations = pretendAnimations();
      await open(book({ id: "b1", title: "Ash" }));
      const panel = screen.getByRole("dialog");

      fireEvent.click(screen.getByRole("button", { name: "Delete book" }));
      const dialog = screen.getByRole("alertdialog");
      fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));

      await waitFor(() => expect(panel.className).toContain("animate-panel-out"));
      await waitFor(() => expect(dialog.className).toContain("animate-pop-out"));
      expect(router.back).not.toHaveBeenCalled();
      finishAnimation(panel);
      expect(router.back).toHaveBeenCalledOnce();
      animations.mockRestore();
    });

    it("stays, with its error, when the book cannot be deleted, even with animations", async () => {
      const animations = pretendAnimations();
      await open(book({ id: "b1", title: "Ash" }), {
        onDelete: () => ({ status: 500, body: { error: "Failed to delete book" } }),
      });
      const panel = screen.getByRole("dialog");

      fireEvent.click(screen.getByRole("button", { name: "Delete book" }));
      fireEvent.click(
        within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete" }),
      );

      expect(await screen.findByRole("alert")).toHaveTextContent("Could not delete the book.");
      const dialog = screen.getByRole("alertdialog");
      await waitFor(() => expect(dialog.className).toContain("animate-pop-out"));
      finishAnimation(dialog);
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      expect(panel.className).not.toContain("-out");
      expect(router.back).not.toHaveBeenCalled();
      animations.mockRestore();
    });

    it("asks again with a dialog that stays, after a delete that failed while Cancel was pressed", async () => {
      let release: () => void = () => {};
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      await open(book({ id: "b1", title: "Ash" }), {
        onDelete: () => ({ status: 500, body: { error: "Failed to delete book" }, wait: held }),
      });

      fireEvent.click(screen.getByRole("button", { name: "Delete book" }));
      const dialog = screen.getByRole("alertdialog");
      fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
      fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
      await act(async () => {
        release();
        await later(20);
      });
      expect(await screen.findByRole("alert")).toHaveTextContent("Could not delete the book.");
      await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());

      fireEvent.click(screen.getByRole("button", { name: "Delete book" }));
      await act(() => later(20));
      expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    });

    it("Escape in the dialog closes only the dialog", async () => {
      await open(book({ id: "b1", title: "Ash" }));

      fireEvent.click(screen.getByRole("button", { name: "Delete book" }));
      fireEvent.keyDown(screen.getByRole("button", { name: "Cancel" }), { key: "Escape" });

      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(screen.getByRole("dialog", { name: "Ash" })).toBeInTheDocument();
      expect(router.back).not.toHaveBeenCalled();
    });
  });

  describe("enlarging the cover", () => {
    const GOOGLE_COVER = "https://books.google.com/books/content?id=vol1&zoom=1&edge=curl";

    function loadCoverAt(width: number, height: number) {
      const image = screen.getAllByRole("dialog", { name: "Ash" })[0].querySelector("img")!;
      Object.defineProperty(image, "naturalWidth", { value: width, configurable: true });
      Object.defineProperty(image, "naturalHeight", { value: height, configurable: true });
      fireEvent.load(image);
    }

    it("offers the cover larger once its large image has loaded, and Escape closes only the enlarged cover", async () => {
      await open(book({ id: "b1", title: "Ash", coverUrl: GOOGLE_COVER }));
      expect(screen.queryByRole("button", { name: "Open the cover larger" })).toBeNull();

      loadCoverAt(400, 600);
      const enlarge = screen.getByRole("button", { name: "Open the cover larger" });
      enlarge.focus();
      fireEvent.click(enlarge);

      expect(screen.getAllByRole("dialog", { name: "Ash" })).toHaveLength(2);
      fireEvent.keyDown(screen.getAllByRole("button", { name: "Close" }).at(-1)!, {
        key: "Escape",
      });

      await act(() => later(50));
      expect(screen.getAllByRole("dialog", { name: "Ash" })).toHaveLength(1);
      expect(enlarge).toHaveFocus();
      expect(router.back).not.toHaveBeenCalled();
    });

    it("keeps the enlarged cover open when the book's cover changes meanwhile, and gives the focus back on closing", async () => {
      let current = book({ id: "b1", title: "Ash", coverUrl: GOOGLE_COVER });
      mockApi(({ path }) => {
        if (path === "/api/books/b1") return { body: current };
        if (path === "/api/series") return { body: { series: [] } };
        if (path === "/api/progress") return { body: { entries: [] } };
        if (path.startsWith("/api/books?")) return booksResponse([current]);
      });
      render(
        <SWRConfig
          value={{ provider: () => new Map(), dedupingInterval: 0, focusThrottleInterval: 0 }}
        >
          <AuthProvider>
            <BookPanel id="b1" closeBy="back" />
          </AuthProvider>
        </SWRConfig>,
      );
      await screen.findByRole("heading", { name: "Ash" });
      loadCoverAt(400, 600);
      const enlarge = screen.getByRole("button", { name: "Open the cover larger" });
      enlarge.focus();
      fireEvent.click(enlarge);

      current = { ...current, coverUrl: "https://books.google.com/books/content?id=vol2&zoom=1" };
      act(() => {
        window.dispatchEvent(new Event("focus"));
      });
      const panelCover = () =>
        screen.getAllByRole("dialog", { name: "Ash" })[0].querySelector("img")!;
      await waitFor(() => expect(panelCover().getAttribute("src")).toContain("id=vol2"));

      expect(screen.getAllByRole("dialog", { name: "Ash" })).toHaveLength(2);
      loadCoverAt(400, 600);
      fireEvent.click(screen.getAllByRole("button", { name: "Close" }).at(-1)!);
      await act(() => later(50));
      expect(screen.getAllByRole("dialog", { name: "Ash" })).toHaveLength(1);
      expect(enlarge).toHaveFocus();
    });

    it("does not offer a cover that fell back to Google's small image", async () => {
      await open(book({ id: "b1", title: "Ash", coverUrl: GOOGLE_COVER }));

      loadCoverAt(300, 462);
      loadCoverAt(128, 197);

      expect(screen.queryByRole("button", { name: "Open the cover larger" })).toBeNull();
    });

    it("does not offer the cover while the cover card is open", async () => {
      await open(book({ id: "b1", title: "Ash", coverUrl: GOOGLE_COVER }));
      loadCoverAt(400, 600);

      fireEvent.click(screen.getByRole("button", { name: "Change cover" }));

      expect(screen.queryByRole("button", { name: "Open the cover larger" })).toBeNull();
    });
  });

  describe("states and closing", () => {
    it("says the book is not there when the API answers 404", async () => {
      location.pathname = "/books/gone";
      mockApi(({ path }) => {
        if (path === "/api/books/gone") return { status: 404, body: { error: "Book not found" } };
        if (path === "/api/series") return { body: { series: [] } };
      });
      renderApp(<BookPanel id="gone" closeBy="back" />);

      expect(await screen.findByRole("heading", { name: "Book not found" })).toBeInTheDocument();
      fireEvent.click(screen.getAllByRole("button", { name: "Close" }).at(-1) as HTMLElement);
      expect(router.back).toHaveBeenCalledOnce();
    });

    it("offers to try again when the book cannot be loaded", async () => {
      let down = true;
      mockApi(({ path }) => {
        if (path === "/api/books/b1") {
          return down
            ? { status: 500, body: { error: "Failed to fetch book" } }
            : { body: book({ id: "b1", title: "Ash" }) };
        }
        if (path === "/api/series") return { body: { series: [] } };
        if (path === "/api/progress") return { body: { entries: [] } };
      });
      renderApp(<BookPanel id="b1" closeBy="back" />);

      expect(await screen.findByText("Could not load this book")).toBeInTheDocument();
      down = false;
      fireEvent.click(screen.getByRole("button", { name: "Try again" }));
      expect(await screen.findByRole("heading", { name: "Ash" })).toBeInTheDocument();
    });

    it("shows a loading skeleton before the book arrives", async () => {
      let arrive: () => void = () => {};
      const arrived = new Promise<void>((resolve) => {
        arrive = resolve;
      });
      mockApi(({ path }) => {
        if (path === "/api/books/b1")
          return { body: book({ id: "b1", title: "Ash" }), wait: arrived };
        if (path === "/api/series") return { body: { series: [] } };
        if (path === "/api/progress") return { body: { entries: [] } };
      });
      renderApp(<BookPanel id="b1" closeBy="back" />);

      expect(await screen.findByText("Loading the book…")).toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "Ash" })).not.toBeInTheDocument();
      arrive();
      expect(await screen.findByRole("heading", { name: "Ash" })).toBeInTheDocument();
      expect(screen.queryByText("Loading the book…")).not.toBeInTheDocument();
    });

    it("names the series above a series book, shows the series' tags and edits the book's own annotation", async () => {
      const calls = await open(
        book({
          id: "b1",
          title: "Ash",
          seriesId: "saga",
          seriesNumber: 1,
          genres: ["Fantasy"],
          tropes: ["dragons"],
          annotation: "The first book wakes the dragon.",
        }),
      );

      expect(await screen.findByRole("link", { name: "Saga of Ash #1" })).toHaveAttribute(
        "href",
        "/series/saga",
      );
      expect(screen.getByText("Fantasy")).toBeInTheDocument();
      expect(screen.getByText("dragons")).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: /Choose genres|Fantasy/ }),
      ).not.toBeInTheDocument();
      expect(screen.queryByRole("textbox", { name: "Tropes" })).not.toBeInTheDocument();

      const area = screen.getByRole("textbox", { name: "Annotation" });
      expect(area).toHaveValue("The first book wakes the dragon.");
      fireEvent.focus(area);
      fireEvent.change(area, { target: { value: "The dragon wakes." } });
      fireEvent.blur(area);
      await waitFor(() => expect(patches(calls)).toEqual([{ annotation: "The dragon wakes." }]));
    });

    it("chooses genres and tropes of a standalone book", async () => {
      const calls = await open(book({ id: "b1", title: "Ash" }));

      fireEvent.click(screen.getByRole("button", { name: /Choose genres/ }));
      fireEvent.click(screen.getByRole("checkbox", { name: "Fantasy" }));
      await waitFor(() => expect(patches(calls)).toEqual([{ genres: ["Fantasy"] }]));

      const tropes = screen.getByRole("textbox", { name: "Tropes" });
      fireEvent.change(tropes, { target: { value: "found family" } });
      fireEvent.keyDown(tropes, { key: "Enter" });
      await waitFor(() => expect(patches(calls).at(-1)).toEqual({ tropes: ["found family"] }));
    });

    it("closes the trope suggestions with Escape and leaves the panel open", async () => {
      await open(book({ id: "b1", title: "Ash", tropes: [] }));
      const tropes = screen.getByRole("textbox", { name: "Tropes" });

      fireEvent.focus(tropes);
      fireEvent.change(tropes, { target: { value: "road" } });
      expect(screen.getByRole("listbox")).toBeInTheDocument();
      fireEvent.keyDown(tropes, { key: "Escape" });

      expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(router.back).not.toHaveBeenCalled();
      expect(screen.getByRole("dialog", { name: "Ash" })).toBeInTheDocument();
    });

    it("closes the genre list with Escape and leaves the panel open", async () => {
      await open(book({ id: "b1", title: "Ash" }));

      fireEvent.click(screen.getByRole("button", { name: /Choose genres/ }));
      fireEvent.keyDown(document.body, { key: "Escape" });

      expect(screen.queryByRole("checkbox", { name: "Fantasy" })).not.toBeInTheDocument();
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(router.back).not.toHaveBeenCalled();
    });

    it("edits the annotation of a standalone book", async () => {
      const calls = await open(book({ id: "b1", title: "Ash" }));
      const area = screen.getByRole("textbox", { name: "Annotation" });

      fireEvent.focus(area);
      fireEvent.change(area, { target: { value: "A quiet book." } });
      fireEvent.blur(area);

      await waitFor(() => expect(patches(calls)).toEqual([{ annotation: "A quiet book." }]));
    });

    it("goes away when a link inside it leads to another page", async () => {
      serve(book({ id: "b1", title: "Ash" }));
      const panel = <BookPanel id="b1" closeBy="back" />;
      const { rerender } = renderApp(panel);
      await screen.findByRole("heading", { name: "Ash" });

      location.pathname = "/series/saga";
      rerender(
        <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
          <AuthProvider>{panel}</AuthProvider>
        </SWRConfig>,
      );

      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it("closes back to the page underneath with Escape", async () => {
      await open(book({ id: "b1", title: "Ash" }));

      fireEvent.keyDown(document, { key: "Escape" });

      await waitFor(() => expect(router.back).toHaveBeenCalledOnce());
    });

    it("closes to the library when it was opened by its own address", async () => {
      serve(book({ id: "b1", title: "Ash" }));
      renderApp(<BookPanel id="b1" closeBy="library" />);
      await screen.findByRole("heading", { name: "Ash" });

      fireEvent.click(screen.getByRole("button", { name: "Close" }));

      await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/library"));
      expect(router.back).not.toHaveBeenCalled();
    });
  });

  describe("fill empty fields with AI", () => {
    const TEXT = "A daughter of the sun is exiled to an island of herbs and spells.";
    const FOUND = {
      result: "draft",
      foundAs: { title: "Circe", author: "Madeline Miller" },
      sources: [{ url: "https://en.wikipedia.org/wiki/Circe", domain: "en.wikipedia.org" }],
    };
    const FULL = {
      ...FOUND,
      genres: ["Fantasy", "Historical fiction"],
      tropes: ["Myth retelling", "Exile"],
      text: TEXT,
    };

    afterEach(() => {
      localStorage.clear();
      act(() => resetLocale());
    });

    function drafts(calls: Call[]) {
      return calls.filter((call) => call.path === "/api/annotations/draft");
    }

    function fillButton() {
      return screen.getByRole("button", { name: "Fill empty fields with AI" });
    }

    function annotationArea() {
      return screen.getByRole("textbox", { name: "Annotation" });
    }

    async function review(initial: Book, draft: unknown = FULL) {
      const calls = await open(initial, { onDraft: () => ({ body: draft }) });
      fireEvent.click(fillButton());
      await screen.findByText("Found: Circe — Madeline Miller");
      return calls;
    }

    it("offers a standalone book to fill its empty genre, tropes and annotation", async () => {
      await open(book({ id: "b1", title: "Circe" }));

      expect(fillButton()).toHaveAccessibleDescription(
        "Will fill genre, tropes, and the annotation",
      );
      expect(screen.queryByRole("button", { name: "Write with AI" })).toBeNull();
      expect(annotationArea()).toHaveAttribute("placeholder", "What the book is about");
    });

    it("is not offered when every field it fills is already filled", async () => {
      await open(
        book({
          id: "b1",
          title: "Circe",
          genres: ["Fantasy"],
          tropes: ["Exile"],
          annotation: "My own words.",
        }),
      );

      expect(screen.queryByRole("button", { name: "Fill empty fields with AI" })).toBeNull();
    });

    it("offers a series book only its annotation, under the series' tags that are edited on the series page", async () => {
      await open(
        book({ id: "b1", title: "Ash", seriesId: "saga", genres: ["Fantasy"], tropes: [] }),
      );

      expect(
        await screen.findByRole("button", { name: "Fill empty fields with AI" }),
      ).toHaveAccessibleDescription("Will fill the annotation");
      const note = screen.getByText(/edited on the series page/);
      expect(note).toHaveTextContent("From the series “Saga of Ash”, edited on the series page");
      expect(within(note).getByRole("link", { name: "Saga of Ash" })).toHaveAttribute(
        "href",
        "/series/saga",
      );
    });

    it("asks a series book only for its annotation before the series list arrives, and keeps asking when it does", async () => {
      let listed: () => void = () => {};
      const seriesWait = new Promise((resolve) => (listed = () => resolve(null)));
      let answer: () => void = () => {};
      const wait = new Promise((resolve) => (answer = () => resolve(null)));
      const calls = await open(
        book({ id: "b1", title: "Ash", seriesId: "saga", genres: ["Fantasy"] }),
        {
          seriesWait,
          onDraft: () => ({
            body: { ...FULL, foundAs: { title: "Ash", author: "Ann Lee" } },
            wait,
          }),
        },
      );

      expect(fillButton()).toHaveAccessibleDescription("Will fill the annotation");
      fireEvent.click(fillButton());
      await act(async () => listed());
      await screen.findByText(/edited on the series page/);
      await act(async () => answer());

      expect(await screen.findByText("Found: Ash — Ann Lee")).toBeInTheDocument();
      expect(drafts(calls).map((call) => (call.body as { fields: string[] }).fields)).toEqual([
        ["annotation"],
      ]);
      expect(screen.queryByRole("button", { name: /Accept: Genres/ })).toBeNull();
    });

    it("asks once for the empty fields in the interface's language, and saves nothing before ✓", async () => {
      let answer: () => void = () => {};
      const wait = new Promise((resolve) => (answer = () => resolve(null)));
      const calls = await open(
        book({ id: "b1", title: "Circe", author: "Madeline Miller", tropes: ["Exile"] }),
        {
          onDraft: () => ({ body: FULL, wait }),
        },
      );

      fireEvent.click(fillButton());

      expect(
        screen.getByText("Looking up the book to fill genre and the annotation…"),
      ).toBeInTheDocument();
      await act(async () => answer());
      expect(await screen.findByText("Found: Circe — Madeline Miller")).toBeInTheDocument();
      expect(drafts(calls).map((call) => call.body)).toEqual([
        {
          title: "Circe",
          authors: ["Madeline Miller"],
          locale: "en",
          fields: ["genres", "annotation"],
        },
      ]);
      expect(screen.getByText("AI filled 2 fields")).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: "Accept: Genres, Fantasy, Historical fiction" }),
      ).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Accept: Annotation" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Accept: Tropes/ })).toBeNull();
      expect(screen.getByRole("link", { name: "en.wikipedia.org" })).toBeInTheDocument();
      expect(patches(calls)).toEqual([]);
    });

    it("saves a field at once with ✓, moves on to the next row, and Undo empties the field again", async () => {
      const calls = await review(book({ id: "b1", title: "Circe" }));

      fireEvent.click(
        screen.getByRole("button", { name: "Accept: Genres, Fantasy, Historical fiction" }),
      );

      await waitFor(() =>
        expect(patches(calls)).toEqual([{ genres: ["Fantasy", "Historical fiction"] }]),
      );
      expect(await screen.findByText("AI filled 2 fields")).toBeInTheDocument();
      await waitFor(() =>
        expect(
          screen.getByRole("button", { name: "Accept: Tropes, Myth retelling, Exile" }),
        ).toHaveFocus(),
      );

      fireEvent.click(await screen.findByRole("button", { name: "Undo" }));

      await waitFor(() =>
        expect(patches(calls)).toEqual([
          { genres: ["Fantasy", "Historical fiction"] },
          { genres: [] },
        ]),
      );
    });

    it("accepts every row in one change, puts the text into the field and goes away", async () => {
      const calls = await review(book({ id: "b1", title: "Circe" }));

      fireEvent.click(screen.getByRole("button", { name: "Accept all" }));

      await waitFor(() =>
        expect(patches(calls)).toEqual([
          {
            genres: ["Fantasy", "Historical fiction"],
            tropes: ["Myth retelling", "Exile"],
            annotation: TEXT,
          },
        ]),
      );
      expect(annotationArea()).toHaveValue(TEXT);
      expect(screen.queryByText("Found: Circe — Madeline Miller")).toBeNull();
      expect(screen.queryByRole("button", { name: "Fill empty fields with AI" })).toBeNull();
    });

    it("takes back every row accepted together with one Undo", async () => {
      const calls = await review(book({ id: "b1", title: "Circe" }));

      fireEvent.click(screen.getByRole("button", { name: "Accept all" }));
      fireEvent.click(await screen.findByRole("button", { name: "Undo" }));

      await waitFor(() =>
        expect(patches(calls)).toEqual([
          {
            genres: ["Fantasy", "Historical fiction"],
            tropes: ["Myth retelling", "Exile"],
            annotation: TEXT,
          },
          { genres: [], tropes: [], annotation: null },
        ]),
      );
      await waitFor(() => expect(annotationArea()).toHaveValue(""));
      expect(
        await screen.findByRole("button", { name: "Fill empty fields with AI" }),
      ).toHaveAccessibleDescription("Will fill genre, tropes, and the annotation");
    });

    it("leaves a field the reader filled after AI answered, and keeps the typed text", async () => {
      const calls = await review(book({ id: "b1", title: "Circe" }));
      const area = annotationArea();
      fireEvent.focus(area);
      fireEvent.change(area, { target: { value: "Typed meanwhile." } });

      fireEvent.click(screen.getByRole("button", { name: "Accept: Annotation" }));
      await later(60);

      expect(patches(calls)).toEqual([]);
      expect(area).toHaveValue("Typed meanwhile.");
    });

    it("drops a row with ✕, saves nothing and brings the button back for the field still empty", async () => {
      const calls = await review(
        book({ id: "b1", title: "Circe", tropes: ["Exile"], annotation: "Mine." }),
        FULL,
      );

      fireEvent.click(
        screen.getByRole("button", { name: "Reject: Genres, Fantasy, Historical fiction" }),
      );

      await waitFor(() => expect(fillButton()).toHaveFocus());
      expect(fillButton()).toHaveAccessibleDescription("Will fill genre");
      expect(patches(calls)).toEqual([]);
    });

    it("gives the focus to the field after its last row is accepted", async () => {
      await review(book({ id: "b1", title: "Circe", genres: ["Fantasy"], tropes: ["Exile"] }));

      fireEvent.click(screen.getByRole("button", { name: "Accept: Annotation" }));

      await waitFor(() => expect(annotationArea()).toHaveFocus());
      expect(annotationArea()).toHaveValue(TEXT);
    });

    it("empties an accepted annotation again with Undo, on the server too", async () => {
      const calls = await review(
        book({ id: "b1", title: "Circe", genres: ["Fantasy"], tropes: ["Exile"] }),
      );
      fireEvent.click(screen.getByRole("button", { name: "Accept: Annotation" }));
      await waitFor(() => expect(annotationArea()).toHaveFocus());

      const undo = await screen.findByRole("button", { name: "Undo" });
      fireEvent.click(undo);

      await waitFor(() =>
        expect(patches(calls)).toEqual([{ annotation: TEXT }, { annotation: null }]),
      );
      await later(60);
      expect(patches(calls)).toEqual([{ annotation: TEXT }, { annotation: null }]);
      expect(annotationArea()).toHaveValue("");
    });

    it("says when it cannot tell which book this is, asks again with Try again and hides", async () => {
      const calls = await open(book({ id: "b1", title: "Circe" }), {
        onDraft: () => ({ body: { result: "unknown" } }),
      });
      fireEvent.click(fillButton());

      expect(await screen.findByText("AI is not sure which book this is")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Try again" }));
      await waitFor(() => expect(drafts(calls)).toHaveLength(2));
      fireEvent.click(await screen.findByRole("button", { name: "Hide" }));
      expect(
        await screen.findByRole("button", { name: "Fill empty fields with AI" }),
      ).toBeInTheDocument();
    });

    it("names the book it found when there is nothing to fill", async () => {
      await open(book({ id: "b1", title: "Circe", genres: ["Fantasy"] }), {
        onDraft: () => ({ body: FOUND }),
      });
      fireEvent.click(fillButton());

      expect(await screen.findByText("Nothing new found")).toBeInTheDocument();
      expect(
        screen.getByText(
          "The book was found (Circe — Madeline Miller), but there was nothing to fill tropes and the annotation with",
        ),
      ).toBeInTheDocument();
    });

    it("says the day's AI requests are used up, and shows that again without asking", async () => {
      const calls = await open(book({ id: "b1", title: "Circe" }), {
        onDraft: () => ({ status: 429, body: { error: "Daily annotation draft limit reached" } }),
      });
      fireEvent.click(fillButton());

      expect(await screen.findByRole("alert")).toHaveTextContent("No AI requests left for today");
      expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Hide" }));
      fireEvent.click(await screen.findByRole("button", { name: "Fill empty fields with AI" }));

      expect(await screen.findByRole("alert")).toHaveTextContent("No AI requests left for today");
      expect(drafts(calls)).toHaveLength(1);
    });

    it("asks nothing on Try again once the reader has filled every field, and hides", async () => {
      const calls = await open(
        book({ id: "b1", title: "Circe", genres: ["Fantasy"], tropes: ["Exile"] }),
        {
          onDraft: () => ({
            status: 502,
            body: { error: "Annotation drafts are unavailable right now" },
          }),
        },
      );
      fireEvent.click(fillButton());
      await screen.findByRole("alert");

      const area = annotationArea();
      fireEvent.focus(area);
      fireEvent.change(area, { target: { value: "My own words." } });
      fireEvent.click(screen.getByRole("button", { name: "Try again" }));

      await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
      expect(drafts(calls)).toHaveLength(1);
    });

    it("explains a failure and offers Try again", async () => {
      await open(book({ id: "b1", title: "Circe" }), {
        onDraft: () => ({
          status: 502,
          body: { error: "Annotation drafts are unavailable right now" },
        }),
      });
      fireEvent.click(fillButton());

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Filling with AI is unavailable right now",
      );
      expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    });

    it("stops with Cancel, and an answer that comes later changes nothing", async () => {
      let answer: () => void = () => {};
      const wait = new Promise((resolve) => (answer = () => resolve(null)));
      const calls = await open(book({ id: "b1", title: "Circe" }), {
        onDraft: () => ({ body: FULL, wait, late: true }),
      });
      fireEvent.click(fillButton());

      fireEvent.click(screen.getByRole("button", { name: "Stop filling with AI" }));
      await act(async () => answer());
      await later(30);

      expect(screen.queryByText("Found: Circe — Madeline Miller")).toBeNull();
      expect(fillButton()).toBeInTheDocument();
      expect(patches(calls)).toEqual([]);
    });

    function finishExits() {
      act(() => {
        document
          .querySelectorAll('[class*="animate-fade-out"], [class*="animate-collapse"]')
          .forEach(finishAnimation);
      });
    }

    it("leaves a row rejected a moment ago out of Accept all", async () => {
      pretendAnimations();
      const calls = await review(book({ id: "b1", title: "Circe" }));

      fireEvent.click(
        screen.getByRole("button", { name: "Reject: Genres, Fantasy, Historical fiction" }),
      );
      fireEvent.click(screen.getByRole("button", { name: "Accept all" }));

      await waitFor(() =>
        expect(patches(calls)).toEqual([{ tropes: ["Myth retelling", "Exile"], annotation: TEXT }]),
      );
    });

    it("goes away once the last row is decided while another is still leaving", async () => {
      pretendAnimations();
      const calls = await review(book({ id: "b1", title: "Circe", annotation: "Mine." }));

      fireEvent.click(
        screen.getByRole("button", { name: "Reject: Genres, Fantasy, Historical fiction" }),
      );
      fireEvent.click(
        screen.getByRole("button", { name: "Accept: Tropes, Myth retelling, Exile" }),
      );
      finishExits();
      finishExits();

      await waitFor(() => expect(screen.queryByText("Found: Circe — Madeline Miller")).toBeNull());
      expect(screen.queryByText("AI filled 0 fields")).toBeNull();
      expect(patches(calls)).toEqual([{ tropes: ["Myth retelling", "Exile"] }]);
    });

    it("folds a decided row away and moves the focus to the next row's ✓", async () => {
      pretendAnimations();
      await review(book({ id: "b1", title: "Circe" }));
      const tropes = screen.getByRole("button", { name: "Accept: Tropes, Myth retelling, Exile" });

      fireEvent.click(tropes);

      expect(screen.getByRole("button", { name: "Accept: Annotation" })).toHaveFocus();
      expect(tropes.closest("li")).toHaveClass("animate-collapse");
      finishExits();
      expect(screen.queryByRole("button", { name: /Accept: Tropes/ })).toBeNull();
    });

    it("keeps the focus in the card from the button to the answer, and on Try again", async () => {
      let answer: () => void = () => {};
      const wait = new Promise((resolve) => (answer = () => resolve(null)));
      let asked = 0;
      await open(book({ id: "b1", title: "Circe" }), {
        onDraft: () => {
          asked += 1;
          if (asked === 1)
            return { status: 502, body: { error: "Annotation drafts are unavailable right now" } };
          return { body: FULL, wait };
        },
      });
      fillButton().focus();

      fireEvent.click(fillButton());
      expect(screen.getByRole("button", { name: "Stop filling with AI" })).toHaveFocus();
      await waitFor(() => expect(screen.getByRole("button", { name: "Try again" })).toHaveFocus());

      fireEvent.click(screen.getByRole("button", { name: "Try again" }));
      expect(screen.getByRole("button", { name: "Stop filling with AI" })).toHaveFocus();
      await act(async () => answer());
      await waitFor(() => expect(screen.getByText("AI filled 3 fields")).toHaveFocus());
    });

    it("hides quietly when the reader filled every asked field while AI was looking", async () => {
      let answer: () => void = () => {};
      const wait = new Promise((resolve) => (answer = () => resolve(null)));
      await open(book({ id: "b1", title: "Circe", genres: ["Fantasy"], tropes: ["Exile"] }), {
        onDraft: () => ({ body: FOUND, wait }),
      });
      fireEvent.click(fillButton());

      const area = annotationArea();
      fireEvent.focus(area);
      fireEvent.change(area, { target: { value: "Typed meanwhile." } });
      await act(async () => answer());
      await later(30);

      expect(screen.queryByText("Nothing new found")).toBeNull();
      expect(screen.queryByText("Looking up the book to fill the annotation…")).toBeNull();
      expect(area).toHaveValue("Typed meanwhile.");
    });

    it("names only the fields still empty when nothing new was found", async () => {
      let answer: () => void = () => {};
      const wait = new Promise((resolve) => (answer = () => resolve(null)));
      await open(book({ id: "b1", title: "Circe" }), { onDraft: () => ({ body: FOUND, wait }) });
      fireEvent.click(fillButton());

      const area = annotationArea();
      fireEvent.focus(area);
      fireEvent.change(area, { target: { value: "Typed meanwhile." } });
      await act(async () => answer());

      expect(
        await screen.findByText(
          "The book was found (Circe — Madeline Miller), but there was nothing to fill genre and tropes with",
        ),
      ).toBeInTheDocument();
    });

    it("does not offer an annotation typed while AI was looking, and keeps the typed text", async () => {
      let answer: () => void = () => {};
      const wait = new Promise((resolve) => (answer = () => resolve(null)));
      const calls = await open(book({ id: "b1", title: "Circe" }), {
        onDraft: () => ({ body: FULL, wait }),
      });
      fireEvent.click(fillButton());

      const area = annotationArea();
      fireEvent.focus(area);
      fireEvent.change(area, { target: { value: "Typed meanwhile." } });
      await act(async () => answer());

      expect(await screen.findByText("AI filled 2 fields")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Accept: Annotation" })).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Accept all" }));
      await waitFor(() =>
        expect(patches(calls)).toEqual([
          { genres: ["Fantasy", "Historical fiction"], tropes: ["Myth retelling", "Exile"] },
        ]),
      );
      expect(area).toHaveValue("Typed meanwhile.");
    });

    it("stops the request when the panel goes away while AI is looking", async () => {
      serve(book({ id: "b1", title: "Circe" }), {
        onDraft: () => ({ body: FULL, wait: new Promise(() => {}) }),
      });
      const view = renderApp(<BookPanel id="b1" closeBy="back" />);
      await screen.findByRole("heading", { name: "Circe" });
      fireEvent.click(fillButton());

      view.unmount();

      const draftCall = vi
        .mocked(fetch)
        .mock.calls.find(([path]) => path === "/api/annotations/draft");
      expect((draftCall?.[1] as RequestInit).signal?.aborted).toBe(true);
    });

    it("asks once for a double click", async () => {
      const calls = await open(book({ id: "b1", title: "Circe" }), {
        onDraft: () => ({ body: FULL }),
      });
      const button = fillButton();

      fireEvent.click(button);
      fireEvent.click(button);

      await screen.findByText("Found: Circe — Madeline Miller");
      expect(drafts(calls)).toHaveLength(1);
    });

    it("marks the field it has just filled", async () => {
      await review(book({ id: "b1", title: "Circe" }));

      fireEvent.click(
        screen.getByRole("button", { name: "Accept: Genres, Fantasy, Historical fiction" }),
      );

      await waitFor(() =>
        expect(document.querySelector("[data-ai-filled]")).toHaveTextContent("Genres"),
      );
    });

    it("shows a compact bar with the same actions once the card's head scrolls away", async () => {
      let notify: (entries: Partial<IntersectionObserverEntry>[]) => void = () => {};
      vi.stubGlobal(
        "IntersectionObserver",
        class {
          constructor(callback: (entries: Partial<IntersectionObserverEntry>[]) => void) {
            notify = callback;
          }
          observe() {}
          disconnect() {}
        },
      );
      const calls = await review(book({ id: "b1", title: "Circe" }));

      act(() => notify([{ isIntersecting: false, boundingClientRect: { top: -200 } as DOMRect }]));

      expect(await screen.findByText("AI · 3 fields")).toBeInTheDocument();
      const [barAccept] = screen.getAllByRole("button", { name: "Accept all" });
      fireEvent.click(barAccept);
      await waitFor(() => expect(patches(calls)).toHaveLength(1));
      expect(patches(calls)[0]).toEqual({
        genres: ["Fantasy", "Historical fiction"],
        tropes: ["Myth retelling", "Exile"],
        annotation: TEXT,
      });
    });

    it("speaks Russian with plural forms", async () => {
      act(() => setLocale("ru"));
      const calls = await open(book({ id: "b1", title: "Circe" }), {
        onDraft: () => ({ body: FULL }),
      });
      fireEvent.click(screen.getByRole("button", { name: "Заполнить пустое с ИИ" }));

      expect(await screen.findByText("Найдено: Circe — Madeline Miller")).toBeInTheDocument();
      expect(screen.getByText("ИИ заполнил 3 поля")).toBeInTheDocument();
      expect(drafts(calls)[0].body).toMatchObject({ locale: "ru" });
    });
  });

  describe("after review", () => {
    afterEach(() => {
      localStorage.clear();
      act(() => resetLocale());
    });

    function panelTree(fallback: Record<string, unknown> = {}) {
      return (
        <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0, fallback }}>
          <AuthProvider>
            <BookPanel id="b1" closeBy="back" />
          </AuthProvider>
        </SWRConfig>
      );
    }

    it("opens a placeholder panel at once with the book's series from the cached lists, and no fields yet", async () => {
      const cache = new Map<string, unknown>([
        [
          BOOK_LIST_KEY,
          {
            data: booksResponse([
              book({ id: "b1", title: "Ash", seriesId: "saga", seriesNumber: 2 }),
            ]).body,
          },
        ],
        ["/api/series", { data: { series: [saga] } }],
      ]);
      render(
        <SWRConfig value={{ provider: () => cache as never }}>
          <BookPanelLoading />
        </SWRConfig>,
      );

      const dialog = screen.getByRole("dialog", { name: "Ash" });
      expect(within(dialog).getByRole("link", { name: "Saga of Ash #2" })).toHaveAttribute(
        "href",
        "/series/saga",
      );
      expect(within(dialog).getByText("Loading the book…")).toBeInTheDocument();
      expect(within(dialog).queryByRole("textbox")).not.toBeInTheDocument();

      fireEvent.keyDown(document, { key: "Escape" });
      expect(router.back).toHaveBeenCalled();
    });

    it("hands the placeholder over to the panel without sliding in a second time, and still slides out", async () => {
      const animations = pretendAnimations();
      serve(book({ id: "b1", title: "Ash" }));
      const cache = new Map<string, unknown>([
        [BOOK_LIST_KEY, { data: booksResponse([book({ id: "b1", title: "Ash" })]).body }],
      ]);
      const tree = (child: React.ReactNode) => (
        <SWRConfig value={{ provider: () => cache as never, dedupingInterval: 0 }}>
          <AuthProvider>{child}</AuthProvider>
        </SWRConfig>
      );
      const { rerender } = render(tree(<BookPanelLoading />));
      expect(screen.getByRole("dialog").className).toContain("animate-sheet-in");
      await act(() => later(20));

      rerender(tree(<BookPanel id="b1" closeBy="back" />));
      const panel = await screen.findByRole("dialog", { name: "Ash" });
      expect(panel.className).toContain("animate-still");
      expect(panel.className).not.toContain("animate-sheet-in");

      fireEvent.click(within(panel).getByRole("button", { name: "Close" }));
      await waitFor(() => expect(panel.className).toContain("animate-panel-out"));
      finishAnimation(panel);
      expect(router.back).toHaveBeenCalled();
      animations.mockRestore();
    });

    it("slides a panel that took over from the placeholder away with its dialog once the book is deleted, then goes back once", async () => {
      const animations = pretendAnimations();
      serve(book({ id: "b1", title: "Ash" }));
      const cache = new Map<string, unknown>([
        [BOOK_LIST_KEY, { data: booksResponse([book({ id: "b1", title: "Ash" })]).body }],
      ]);
      const tree = (child: React.ReactNode) => (
        <SWRConfig value={{ provider: () => cache as never, dedupingInterval: 0 }}>
          <AuthProvider>{child}</AuthProvider>
        </SWRConfig>
      );
      const { rerender } = render(tree(<BookPanelLoading />));
      await act(() => later(20));
      rerender(tree(<BookPanel id="b1" closeBy="back" />));
      const panel = await screen.findByRole("dialog", { name: "Ash" });
      expect(panel.className).toContain("animate-still");

      fireEvent.click(await within(panel).findByRole("button", { name: "Delete book" }));
      const dialog = screen.getByRole("alertdialog");
      fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));

      await waitFor(() => expect(panel.className).toContain("animate-panel-out"));
      await waitFor(() => expect(dialog.className).toContain("animate-pop-out"));
      expect(router.back).not.toHaveBeenCalled();
      finishAnimation(panel);
      expect(router.back).toHaveBeenCalledOnce();
      animations.mockRestore();
    });

    it("slides in as usual when it opens without a placeholder before it", async () => {
      const placeholder = render(
        <SWRConfig value={{ provider: () => new Map() }}>
          <BookPanelLoading />
        </SWRConfig>,
      );
      placeholder.unmount();
      serve(book({ id: "b1", title: "Ash" }));
      renderApp(<BookPanel id="b1" closeBy="back" />);

      const panel = await screen.findByRole("dialog", { name: "Ash" });
      expect(panel.className).toContain("animate-sheet-in");
    });

    it("opens a placeholder panel named Book when the book is not in the cached list", () => {
      render(
        <SWRConfig value={{ provider: () => new Map() }}>
          <BookPanelLoading />
        </SWRConfig>,
      );

      expect(screen.getByRole("dialog", { name: "Book" })).toBeInTheDocument();
      expect(screen.getByText("Loading the book…")).toBeInTheDocument();
    });

    function cachedPanel() {
      let arrive: () => void = () => {};
      const arrived = new Promise<void>((resolve) => {
        arrive = resolve;
      });
      const calls = mockApi(({ method, path, body }) => {
        if (method === "PATCH" && path === "/api/books/b1") {
          return {
            body: { ...book({ id: "b1", title: "Ash", status: "read" }), ...(body as object) },
          };
        }
        if (path === "/api/books/b1") {
          return { body: book({ id: "b1", title: "Ash", status: "read" }), wait: arrived };
        }
        if (path === "/api/series") return { body: { series: [] } };
        if (path === "/api/progress") return { body: { entries: [] } };
      });
      const cache = new Map<string, unknown>([
        [
          BOOK_LIST_KEY,
          { data: booksResponse([book({ id: "b1", title: "Ash", status: "read" })]).body },
        ],
      ]);
      render(
        <SWRConfig value={{ provider: () => cache as never, dedupingInterval: 0 }}>
          <AuthProvider>
            <BookPanel id="b1" closeBy="back" />
          </AuthProvider>
        </SWRConfig>,
      );
      return { calls, arrive };
    }

    async function waitForOwnRequest(calls: Call[]) {
      await screen.findByRole("heading", { name: "Ash" });
      await waitFor(() => expect(calls.some((call) => call.path === "/api/books/b1")).toBe(true));
    }

    it("saves a rating chosen while the panel is drawn from the cached list, before its own copy arrives", async () => {
      const { calls, arrive } = cachedPanel();
      await waitForOwnRequest(calls);

      fireEvent.click(screen.getByRole("button", { name: "Rate 4 out of 5" }));
      await waitFor(() => expect(patches(calls)).toEqual([{ rating: 4 }]));
      arrive();
      await act(() => later(50));

      expect(patches(calls)).toEqual([{ rating: 4 }]);
      expect(screen.getByRole("button", { name: "Rate 4 out of 5" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
    });

    it("saves a note typed while the panel is drawn from the cached list, and then closes", async () => {
      const { calls } = cachedPanel();
      await waitForOwnRequest(calls);
      const note = screen.getByRole("textbox", { name: "My note" });

      fireEvent.focus(note);
      fireEvent.change(note, { target: { value: "Half way" } });
      fireEvent.keyDown(note, { key: "Escape" });

      await waitFor(() => expect(router.back).toHaveBeenCalledOnce());
      expect(patches(calls)).toEqual([{ notes: "Half way" }]);
    });

    it("asks for a book that is not in the cached list only once when it opens", async () => {
      let arrive: () => void = () => {};
      const arrived = new Promise<void>((resolve) => {
        arrive = resolve;
      });
      const calls = mockApi(({ path }) => {
        if (path === "/api/books/b1")
          return { body: book({ id: "b1", title: "Ash" }), wait: arrived };
        if (path === "/api/series") return { body: { series: [] } };
        if (path === "/api/progress") return { body: { entries: [] } };
      });
      function OpenAfterSignIn() {
        const { status } = useAuth();
        return status === "authenticated" ? <BookPanel id="b1" closeBy="back" /> : null;
      }
      renderApp(<OpenAfterSignIn />);

      await waitFor(() => expect(calls.some((call) => call.path === "/api/books/b1")).toBe(true));
      await act(() => later(50));
      arrive();
      expect(await screen.findByRole("heading", { name: "Ash" })).toBeInTheDocument();
      expect(calls.filter((call) => call.path === "/api/books/b1")).toHaveLength(1);
    });

    it("draws the book from the library's list at once and asks for its own copy only once", async () => {
      let arrive: () => void = () => {};
      const arrived = new Promise<void>((resolve) => {
        arrive = resolve;
      });
      const calls = mockApi(({ path }) => {
        if (path === "/api/books/b1")
          return { body: book({ id: "b1", title: "Ash, revised" }), wait: arrived };
        if (path === "/api/series") return { body: { series: [] } };
        if (path === "/api/progress") return { body: { entries: [] } };
      });
      const cache = new Map<string, unknown>([
        [BOOK_LIST_KEY, { data: booksResponse([book({ id: "b1", title: "Ash" })]).body }],
      ]);
      render(
        <SWRConfig value={{ provider: () => cache as never, dedupingInterval: 0 }}>
          <AuthProvider>
            <BookPanel id="b1" closeBy="back" />
          </AuthProvider>
        </SWRConfig>,
      );

      expect(await screen.findByRole("heading", { name: "Ash" })).toBeInTheDocument();
      expect(screen.queryByText("Loading the book…")).not.toBeInTheDocument();
      arrive();
      expect(await screen.findByRole("heading", { name: "Ash, revised" })).toBeInTheDocument();
      expect(calls.filter((call) => call.path === "/api/books/b1")).toHaveLength(1);
    });

    it("closes again after it was closed and opened once more", async () => {
      serve(book({ id: "b1", title: "Ash" }));
      const { rerender } = render(panelTree());
      await screen.findByRole("heading", { name: "Ash" });

      fireEvent.keyDown(document, { key: "Escape" });
      await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
      location.pathname = "/series/saga";
      rerender(panelTree());
      location.pathname = "/books/b1";
      rerender(panelTree());
      await screen.findByRole("heading", { name: "Ash" });

      fireEvent.keyDown(document, { key: "Escape" });
      await waitFor(() => expect(router.back).toHaveBeenCalledTimes(2));
    });

    it("saves the same text again after it was undone", async () => {
      const calls = await open(book({ id: "b1", title: "Ash" }));
      const note = screen.getByRole("textbox", { name: "My note" });

      fireEvent.focus(note);
      fireEvent.change(note, { target: { value: "Lent" } });
      fireEvent.blur(note);
      fireEvent.click(await screen.findByRole("button", { name: "Undo" }));
      await screen.findByText("Change undone");
      expect(note).toHaveValue("");

      fireEvent.focus(note);
      fireEvent.change(note, { target: { value: "Lent" } });
      fireEvent.blur(note);

      await waitFor(() =>
        expect(patches(calls)).toEqual([{ notes: "Lent" }, { notes: null }, { notes: "Lent" }]),
      );
    });

    it("saves the text being typed when the page changes under the panel", async () => {
      const calls = serve(book({ id: "b1", title: "Ash" }));
      const { rerender } = render(panelTree());
      await screen.findByRole("heading", { name: "Ash" });
      const note = screen.getByRole("textbox", { name: "My note" });

      fireEvent.focus(note);
      fireEvent.change(note, { target: { value: "Half way" } });
      location.pathname = "/library";
      rerender(panelTree());

      await waitFor(() => expect(patches(calls)).toEqual([{ notes: "Half way" }]));
    });

    it("drops a quote that was cancelled", async () => {
      const calls = await open(book({ id: "b1", title: "Ash" }));

      fireEvent.click(screen.getByRole("button", { name: "quote" }));
      fireEvent.change(screen.getByRole("textbox", { name: "Quote" }), {
        target: { value: "Not this one." },
      });
      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
      await later(60);

      expect(patches(calls)).toEqual([]);
      expect(screen.getByRole("button", { name: "quote" })).toBeInTheDocument();
    });

    it("shows only Not found when an old copy of a deleted book is still cached", async () => {
      mockApi(({ path }) => {
        if (path === "/api/books/b1") return { status: 404, body: { error: "Book not found" } };
        if (path === "/api/series") return { body: { series: [] } };
        if (path === "/api/progress") return { body: { entries: [] } };
      });
      render(panelTree({ "/api/books/b1": book({ id: "b1", title: "Ash" }) }));

      expect(await screen.findByRole("heading", { name: "Book not found" })).toBeInTheDocument();
      expect(screen.queryByRole("textbox", { name: "My note" })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Delete book" })).not.toBeInTheDocument();
    });

    it("asks for the book again when the panel comes back to it, and shows a deletion", async () => {
      let gone = false;
      mockApi(({ path }) => {
        if (path === "/api/books/b1") {
          return gone
            ? { status: 404, body: { error: "Book not found" } }
            : { body: book({ id: "b1", title: "Ash" }) };
        }
        if (path === "/api/series") return { body: { series: [] } };
        if (path === "/api/progress") return { body: { entries: [] } };
      });
      const { rerender } = render(panelTree());
      await screen.findByRole("heading", { name: "Ash" });

      location.pathname = "/library";
      rerender(panelTree());
      gone = true;
      location.pathname = "/books/b1";
      rerender(panelTree());

      expect(await screen.findByRole("heading", { name: "Book not found" })).toBeInTheDocument();
      expect(screen.queryByRole("textbox", { name: "My note" })).not.toBeInTheDocument();
    });

    it("renames on leaving the fields and cancels with Escape", async () => {
      const calls = await open(book({ id: "b1", title: "Ash", author: "A. Writer" }));

      fireEvent.click(screen.getByRole("button", { name: "Rename" }));
      const title = screen.getByRole("textbox", { name: "Title" });
      fireEvent.focus(title);
      fireEvent.change(title, { target: { value: "Ember" } });
      fireEvent.keyDown(title, { key: "Escape" });
      expect(screen.getByRole("heading", { name: "Ash" })).toBeInTheDocument();
      await later(60);
      expect(patches(calls)).toEqual([]);

      fireEvent.click(screen.getByRole("button", { name: "Rename" }));
      const again = screen.getByRole("textbox", { name: "Title" });
      fireEvent.focus(again);
      fireEvent.change(again, { target: { value: "Ash and Ember" } });
      fireEvent.blur(again, { relatedTarget: document.body });

      expect(await screen.findByRole("heading", { name: "Ash and Ember" })).toBeInTheDocument();
      expect(patches(calls)).toEqual([{ title: "Ash and Ember" }]);
    });

    it("renames with no Done button, keeping Change cover alone under the fields", async () => {
      await open(book({ id: "b1", title: "Ash", author: "A. Writer" }));

      fireEvent.click(screen.getByRole("button", { name: "Rename" }));

      expect(screen.getByRole("textbox", { name: "Title" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Done" })).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Change cover" })).toBeInTheDocument();
    });

    it("stays in renaming while the focus moves from the title to the author", async () => {
      const calls = await open(book({ id: "b1", title: "Ash", author: "A. Writer" }));
      fireEvent.click(screen.getByRole("button", { name: "Rename" }));
      const title = screen.getByRole("textbox", { name: "Title" });
      const author = screen.getByRole("textbox", { name: "Author" });

      fireEvent.focus(title);
      fireEvent.blur(title, { relatedTarget: author });
      fireEvent.focus(author);

      await later(60);
      expect(screen.getByRole("textbox", { name: "Author" })).toBeInTheDocument();
      expect(patches(calls)).toEqual([]);
    });

    it("gives the focus back to the pencil after Enter or Escape", async () => {
      await open(book({ id: "b1", title: "Ash", author: "A. Writer" }));

      fireEvent.click(screen.getByRole("button", { name: "Rename" }));
      fireEvent.keyDown(screen.getByRole("textbox", { name: "Title" }), { key: "Escape" });
      await waitFor(() => expect(screen.getByRole("button", { name: "Rename" })).toHaveFocus());

      fireEvent.click(screen.getByRole("button", { name: "Rename" }));
      const title = screen.getByRole("textbox", { name: "Title" });
      fireEvent.focus(title);
      fireEvent.change(title, { target: { value: "Ember" } });
      fireEvent.keyDown(title, { key: "Enter" });
      await screen.findByRole("heading", { name: "Ember" });
      await waitFor(() => expect(screen.getByRole("button", { name: "Rename" })).toHaveFocus());
    });

    it("refuses an empty title on Enter: the old one comes back with a short error", async () => {
      const calls = await open(book({ id: "b1", title: "Ash", author: "A. Writer" }));
      fireEvent.click(screen.getByRole("button", { name: "Rename" }));
      const title = screen.getByRole("textbox", { name: "Title" });

      fireEvent.focus(title);
      fireEvent.change(title, { target: { value: "  " } });
      fireEvent.keyDown(title, { key: "Enter" });

      expect(await screen.findByRole("alert")).toHaveTextContent("The book needs a title.");
      expect(title).toHaveValue("Ash");
      expect(title).toHaveAttribute("aria-invalid", "true");
      expect(title).toHaveAccessibleDescription("The book needs a title.");
      expect(title).toHaveFocus();
      await later(60);
      expect(patches(calls)).toEqual([]);

      fireEvent.change(title, { target: { value: "Ash and Ember" } });
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("drops the empty-title error when Escape cancels the rename", async () => {
      await open(book({ id: "b1", title: "Ash", author: "A. Writer" }));
      fireEvent.click(screen.getByRole("button", { name: "Rename" }));
      const title = screen.getByRole("textbox", { name: "Title" });
      fireEvent.focus(title);
      fireEvent.change(title, { target: { value: "" } });
      fireEvent.keyDown(title, { key: "Enter" });
      expect(await screen.findByRole("alert")).toBeInTheDocument();

      fireEvent.keyDown(title, { key: "Escape" });

      expect(await screen.findByRole("heading", { name: "Ash" })).toBeInTheDocument();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("refuses an empty title on leaving the fields and says so under the heading", async () => {
      const calls = await open(book({ id: "b1", title: "Ash", author: "A. Writer" }));
      fireEvent.click(screen.getByRole("button", { name: "Rename" }));
      const title = screen.getByRole("textbox", { name: "Title" });

      fireEvent.focus(title);
      fireEvent.change(title, { target: { value: "" } });
      fireEvent.blur(title, { relatedTarget: document.body });

      expect(await screen.findByRole("heading", { name: "Ash" })).toBeInTheDocument();
      expect(screen.getByRole("alert")).toHaveTextContent("The book needs a title.");
      await later(60);
      expect(patches(calls)).toEqual([]);

      fireEvent.click(screen.getByRole("button", { name: "Rename" }));
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("undoes a rename of both title and author in one step, sending only what changed", async () => {
      const calls = await open(book({ id: "b1", title: "Ash", author: "A. Writer" }));
      fireEvent.click(screen.getByRole("button", { name: "Rename" }));
      const title = screen.getByRole("textbox", { name: "Title" });
      const author = screen.getByRole("textbox", { name: "Author" });
      fireEvent.focus(title);
      fireEvent.change(title, { target: { value: "Ember" } });
      fireEvent.focus(author);
      fireEvent.change(author, { target: { value: "B. Writer" } });
      fireEvent.keyDown(author, { key: "Enter" });

      expect(await screen.findByRole("heading", { name: "Ember" })).toBeInTheDocument();
      expect(patches(calls)).toEqual([{ title: "Ember", author: "B. Writer" }]);
      fireEvent.click(await screen.findByRole("button", { name: "Undo" }));

      await waitFor(() =>
        expect(patches(calls)).toEqual([
          { title: "Ember", author: "B. Writer" },
          { title: "Ash", author: "A. Writer" },
        ]),
      );
      expect(await screen.findByRole("heading", { name: "Ash" })).toBeInTheDocument();
      expect(screen.getByText("A. Writer")).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Rename" }));
      const again = screen.getByRole("textbox", { name: "Author" });
      fireEvent.focus(again);
      fireEvent.change(again, { target: { value: "C. Writer" } });
      fireEvent.keyDown(again, { key: "Enter" });
      await waitFor(() => expect(patches(calls)).toHaveLength(3));
      expect(patches(calls)[2]).toEqual({ author: "C. Writer" });
    });

    it("drops the empty-title error once the rename is saved", async () => {
      await open(book({ id: "b1", title: "Ash", author: "A. Writer" }));
      fireEvent.click(screen.getByRole("button", { name: "Rename" }));
      const title = screen.getByRole("textbox", { name: "Title" });
      fireEvent.focus(title);
      fireEvent.change(title, { target: { value: "" } });
      fireEvent.keyDown(title, { key: "Enter" });
      expect(await screen.findByRole("alert")).toBeInTheDocument();

      const author = screen.getByRole("textbox", { name: "Author" });
      fireEvent.focus(author);
      fireEvent.change(author, { target: { value: "B. Writer" } });
      fireEvent.keyDown(author, { key: "Enter" });

      expect(await screen.findByText("B. Writer")).toBeInTheDocument();
      expect(screen.queryByRole("textbox", { name: "Author" })).not.toBeInTheDocument();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("undoes a rename from the toast", async () => {
      const calls = await open(book({ id: "b1", title: "Ash", author: "A. Writer" }));
      fireEvent.click(screen.getByRole("button", { name: "Rename" }));
      const title = screen.getByRole("textbox", { name: "Title" });
      fireEvent.focus(title);
      fireEvent.change(title, { target: { value: "Ember" } });
      fireEvent.keyDown(title, { key: "Enter" });

      fireEvent.click(await screen.findByRole("button", { name: "Undo" }));

      await waitFor(() => expect(patches(calls)).toEqual([{ title: "Ember" }, { title: "Ash" }]));
      expect(await screen.findByRole("heading", { name: "Ash" })).toBeInTheDocument();
    });

    it("shows the year after the author", async () => {
      await open(book({ id: "b1", title: "Ash", author: "A. Writer", year: 2023 }));
      expect(screen.getByText("A. Writer · 2023")).toBeInTheDocument();
    });

    it("shows the author alone when there is no year", async () => {
      await open(book({ id: "b1", title: "Ash", author: "A. Writer" }));
      expect(screen.getByText("A. Writer")).toBeInTheDocument();
      expect(screen.queryByText(/A\. Writer ·/)).not.toBeInTheDocument();
    });

    it("changes the year beside the author with Enter, and undoes it from the toast", async () => {
      const calls = await open(book({ id: "b1", title: "Ash", author: "A. Writer", year: 2023 }));
      fireEvent.click(screen.getByRole("button", { name: "Rename" }));
      const author = screen.getByRole("textbox", { name: "Author" });
      const year = screen.getByRole("textbox", { name: "Year" });
      expect(year).toHaveValue("2023");
      expect(year).toHaveAttribute("inputmode", "numeric");

      fireEvent.focus(author);
      fireEvent.blur(author, { relatedTarget: year });
      fireEvent.focus(year);
      await later(60);
      expect(patches(calls)).toEqual([]);

      fireEvent.change(year, { target: { value: " 2019 " } });
      fireEvent.keyDown(year, { key: "Enter" });

      expect(await screen.findByText("A. Writer · 2019")).toBeInTheDocument();
      expect(patches(calls)).toEqual([{ year: 2019 }]);
      await waitFor(() => expect(screen.getByRole("button", { name: "Rename" })).toHaveFocus());

      fireEvent.click(await screen.findByRole("button", { name: "Undo" }));
      await waitFor(() => expect(patches(calls)).toEqual([{ year: 2019 }, { year: 2023 }]));
      expect(await screen.findByText("A. Writer · 2023")).toBeInTheDocument();
    });

    it("gives a book a year it did not have, and sends nothing when the year is left as it was", async () => {
      const calls = await open(book({ id: "b1", title: "Ash", author: "A. Writer" }));
      fireEvent.click(screen.getByRole("button", { name: "Rename" }));
      const year = screen.getByRole("textbox", { name: "Year" });
      expect(year).toHaveValue("");
      fireEvent.focus(year);
      fireEvent.change(year, { target: { value: "1965" } });
      fireEvent.keyDown(year, { key: "Enter" });

      expect(await screen.findByText("A. Writer · 1965")).toBeInTheDocument();
      expect(patches(calls)).toEqual([{ year: 1965 }]);

      fireEvent.click(screen.getByRole("button", { name: "Rename" }));
      const again = screen.getByRole("textbox", { name: "Year" });
      fireEvent.focus(again);
      fireEvent.keyDown(again, { key: "Enter" });
      await waitFor(() => expect(screen.getByRole("button", { name: "Rename" })).toHaveFocus());
      await later(60);
      expect(patches(calls)).toEqual([{ year: 1965 }]);
    });

    it("clears the year when the field is emptied", async () => {
      const calls = await open(book({ id: "b1", title: "Ash", author: "A. Writer", year: 2023 }));
      fireEvent.click(screen.getByRole("button", { name: "Rename" }));
      const year = screen.getByRole("textbox", { name: "Year" });
      fireEvent.focus(year);
      fireEvent.change(year, { target: { value: " " } });
      fireEvent.blur(year, { relatedTarget: document.body });

      await waitFor(() => expect(patches(calls)).toEqual([{ year: null }]));
      expect(await screen.findByText("A. Writer")).toBeInTheDocument();
      expect(screen.queryByText(/A\. Writer ·/)).not.toBeInTheDocument();
    });

    it("refuses a year that is not a whole number from 1000 to 2100: the old one comes back with a short error", async () => {
      const calls = await open(book({ id: "b1", title: "Ash", author: "A. Writer", year: 2023 }));
      fireEvent.click(screen.getByRole("button", { name: "Rename" }));
      const year = screen.getByRole("textbox", { name: "Year" });
      act(() => year.focus());

      for (const text of ["999", "0999", "2101", "20x3", "1965.5", "0", "12345"]) {
        fireEvent.change(year, { target: { value: text } });
        fireEvent.keyDown(year, { key: "Enter" });

        expect(await screen.findByRole("alert")).toHaveTextContent("A year from 1000 to 2100");
        expect(year).toHaveValue("2023");
        expect(year).toHaveAttribute("aria-invalid", "true");
        expect(year).toHaveAccessibleDescription("A year from 1000 to 2100");
        expect(year).toHaveFocus();
      }
      await later(60);
      expect(patches(calls)).toEqual([]);

      fireEvent.change(year, { target: { value: "2" } });
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(year).toHaveAttribute("aria-invalid", "false");
    });

    it("saves the title when leaving the fields with a wrong year, and says so under the author", async () => {
      const calls = await open(book({ id: "b1", title: "Ash", author: "A. Writer", year: 2023 }));
      fireEvent.click(screen.getByRole("button", { name: "Rename" }));
      const title = screen.getByRole("textbox", { name: "Title" });
      const year = screen.getByRole("textbox", { name: "Year" });
      fireEvent.focus(title);
      fireEvent.change(title, { target: { value: "Ember" } });
      fireEvent.focus(year);
      fireEvent.change(year, { target: { value: "3000" } });
      fireEvent.blur(year, { relatedTarget: document.body });

      expect(await screen.findByRole("heading", { name: "Ember" })).toBeInTheDocument();
      expect(patches(calls)).toEqual([{ title: "Ember" }]);
      expect(screen.getByText("A. Writer · 2023")).toBeInTheDocument();
      expect(screen.getByRole("alert")).toHaveTextContent("A year from 1000 to 2100");

      fireEvent.click(screen.getByRole("button", { name: "Rename" }));
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("sends nothing when the fields are left with only a wrong year", async () => {
      const calls = await open(book({ id: "b1", title: "Ash", author: "A. Writer", year: 2023 }));
      fireEvent.click(screen.getByRole("button", { name: "Rename" }));
      const year = screen.getByRole("textbox", { name: "Year" });
      fireEvent.focus(year);
      fireEvent.change(year, { target: { value: "3000" } });
      fireEvent.blur(year, { relatedTarget: document.body });

      expect(await screen.findByText("A. Writer · 2023")).toBeInTheDocument();
      expect(screen.getByRole("alert")).toHaveTextContent("A year from 1000 to 2100");
      await later(60);
      expect(calls.filter((call) => call.method === "PATCH")).toEqual([]);
    });

    it("drops the year error once the rename is saved", async () => {
      await open(book({ id: "b1", title: "Ash", author: "A. Writer", year: 2023 }));
      fireEvent.click(screen.getByRole("button", { name: "Rename" }));
      const year = screen.getByRole("textbox", { name: "Year" });
      fireEvent.focus(year);
      fireEvent.change(year, { target: { value: "3000" } });
      fireEvent.keyDown(year, { key: "Enter" });
      expect(await screen.findByRole("alert")).toBeInTheDocument();

      const author = screen.getByRole("textbox", { name: "Author" });
      fireEvent.focus(author);
      fireEvent.change(author, { target: { value: "B. Writer" } });
      fireEvent.keyDown(author, { key: "Enter" });

      expect(await screen.findByText("B. Writer · 2023")).toBeInTheDocument();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("does not save a year put back with Escape when the panel closes", async () => {
      const calls = await open(book({ id: "b1", title: "Ash", author: "A. Writer", year: 2023 }));
      fireEvent.click(screen.getByRole("button", { name: "Rename" }));
      const year = screen.getByRole("textbox", { name: "Year" });
      fireEvent.focus(year);
      fireEvent.change(year, { target: { value: "1999" } });
      fireEvent.keyDown(year, { key: "Escape" });

      fireEvent.click(screen.getByRole("button", { name: "Close" }));

      await waitFor(() => expect(router.back).toHaveBeenCalledOnce());
      expect(patches(calls)).toEqual([]);
    });

    it("undoes a rename of the title and the year in one step", async () => {
      const calls = await open(book({ id: "b1", title: "Ash", author: "A. Writer", year: 2023 }));
      fireEvent.click(screen.getByRole("button", { name: "Rename" }));
      const title = screen.getByRole("textbox", { name: "Title" });
      const year = screen.getByRole("textbox", { name: "Year" });
      fireEvent.focus(title);
      fireEvent.change(title, { target: { value: "Ember" } });
      fireEvent.focus(year);
      fireEvent.change(year, { target: { value: "2019" } });
      fireEvent.keyDown(year, { key: "Enter" });

      expect(await screen.findByText("A. Writer · 2019")).toBeInTheDocument();
      expect(patches(calls)).toEqual([{ title: "Ember", year: 2019 }]);
      expect(screen.getAllByRole("button", { name: "Undo" })).toHaveLength(1);
      fireEvent.click(screen.getByRole("button", { name: "Undo" }));

      await waitFor(() =>
        expect(patches(calls)).toEqual([
          { title: "Ember", year: 2019 },
          { title: "Ash", year: 2023 },
        ]),
      );
      expect(await screen.findByRole("heading", { name: "Ash" })).toBeInTheDocument();
      expect(screen.getByText("A. Writer · 2023")).toBeInTheDocument();
    });

    it("keeps the stored year when the panel closes with a wrong one typed", async () => {
      const calls = await open(book({ id: "b1", title: "Ash", author: "A. Writer", year: 2023 }));
      fireEvent.click(screen.getByRole("button", { name: "Rename" }));
      const year = screen.getByRole("textbox", { name: "Year" });
      fireEvent.focus(year);
      fireEvent.change(year, { target: { value: "3000" } });

      fireEvent.click(screen.getByRole("button", { name: "Close" }));

      await waitFor(() => expect(router.back).toHaveBeenCalledOnce());
      await later(60);
      expect(calls.filter((call) => call.method === "PATCH")).toEqual([]);
    });

    it("saves a rename left by clicking Close once, and undoes all of it in one step", async () => {
      const calls = await open(book({ id: "b1", title: "Ash", author: "A. Writer", year: 2023 }));
      fireEvent.click(screen.getByRole("button", { name: "Rename" }));
      const title = screen.getByRole("textbox", { name: "Title" });
      const author = screen.getByRole("textbox", { name: "Author" });
      const year = screen.getByRole("textbox", { name: "Year" });
      fireEvent.focus(title);
      fireEvent.change(title, { target: { value: "Ember" } });
      fireEvent.focus(author);
      fireEvent.change(author, { target: { value: "B. Writer" } });
      fireEvent.focus(year);
      fireEvent.change(year, { target: { value: "2019" } });

      const close = screen.getByRole("button", { name: "Close" });
      fireEvent.blur(year, { relatedTarget: close });
      fireEvent.click(close);

      await waitFor(() => expect(router.back).toHaveBeenCalledOnce());
      await later(60);
      expect(patches(calls)).toEqual([{ title: "Ember", author: "B. Writer", year: 2019 }]);

      fireEvent.click(await screen.findByRole("button", { name: "Undo" }));
      await waitFor(() =>
        expect(patches(calls)).toEqual([
          { title: "Ember", author: "B. Writer", year: 2019 },
          { title: "Ash", author: "A. Writer", year: 2023 },
        ]),
      );
    });

    it("stays open with the error when the rename sent on leaving for Close fails", async () => {
      const calls = await open(book({ id: "b1", title: "Ash", author: "A. Writer" }), {
        onPatch: () => ({ status: 500, body: { error: "Failed to update book" } }),
      });
      fireEvent.click(screen.getByRole("button", { name: "Rename" }));
      const title = screen.getByRole("textbox", { name: "Title" });
      fireEvent.focus(title);
      fireEvent.change(title, { target: { value: "Ember" } });

      const close = screen.getByRole("button", { name: "Close" });
      fireEvent.blur(title, { relatedTarget: close });
      fireEvent.click(close);

      expect(await screen.findByRole("alert")).toBeInTheDocument();
      await later(60);
      expect(router.back).not.toHaveBeenCalled();
      expect(patches(calls)).toEqual([{ title: "Ember" }]);
    });

    it("sends a title typed while the rename before it is still saving", async () => {
      const calls = await open(book({ id: "b1", title: "Ash", author: "A. Writer" }));
      fireEvent.click(screen.getByRole("button", { name: "Rename" }));
      const title = screen.getByRole("textbox", { name: "Title" });
      fireEvent.focus(title);
      fireEvent.change(title, { target: { value: "Ember" } });
      fireEvent.blur(title, { relatedTarget: document.body });
      fireEvent.focus(title);
      fireEvent.change(title, { target: { value: "Embers" } });
      fireEvent.click(screen.getByRole("button", { name: "Close" }));

      await waitFor(() => expect(router.back).toHaveBeenCalledOnce());
      await later(60);
      expect(patches(calls)).toEqual([{ title: "Ember" }, { title: "Embers" }]);
    });

    it("gives the same year again after an Undo", async () => {
      const calls = await open(book({ id: "b1", title: "Ash", author: "A. Writer", year: 2023 }));
      fireEvent.click(screen.getByRole("button", { name: "Rename" }));
      const year = screen.getByRole("textbox", { name: "Year" });
      fireEvent.focus(year);
      fireEvent.change(year, { target: { value: "2019" } });
      fireEvent.keyDown(year, { key: "Enter" });
      expect(await screen.findByText("A. Writer · 2019")).toBeInTheDocument();
      fireEvent.click(await screen.findByRole("button", { name: "Undo" }));
      expect(await screen.findByText("A. Writer · 2023")).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Rename" }));
      const again = screen.getByRole("textbox", { name: "Year" });
      fireEvent.focus(again);
      fireEvent.change(again, { target: { value: "2019" } });
      fireEvent.keyDown(again, { key: "Enter" });

      expect(await screen.findByText("A. Writer · 2019")).toBeInTheDocument();
      expect(patches(calls)).toEqual([{ year: 2019 }, { year: 2023 }, { year: 2019 }]);
    });

    it("renames to the same title again after an Undo", async () => {
      const calls = await open(book({ id: "b1", title: "Ash", author: "A. Writer" }));
      fireEvent.click(screen.getByRole("button", { name: "Rename" }));
      const title = screen.getByRole("textbox", { name: "Title" });
      fireEvent.focus(title);
      fireEvent.change(title, { target: { value: "Ember" } });
      fireEvent.keyDown(title, { key: "Enter" });
      expect(await screen.findByRole("heading", { name: "Ember" })).toBeInTheDocument();
      fireEvent.click(await screen.findByRole("button", { name: "Undo" }));
      expect(await screen.findByRole("heading", { name: "Ash" })).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Rename" }));
      const again = screen.getByRole("textbox", { name: "Title" });
      fireEvent.focus(again);
      fireEvent.change(again, { target: { value: "Ember" } });
      fireEvent.keyDown(again, { key: "Enter" });

      expect(await screen.findByRole("heading", { name: "Ember" })).toBeInTheDocument();
      expect(patches(calls)).toEqual([{ title: "Ember" }, { title: "Ash" }, { title: "Ember" }]);
    });

    it("sends a rename again with Enter after it failed to save", async () => {
      let failures = 1;
      const calls = await open(book({ id: "b1", title: "Ash", author: "A. Writer" }), {
        onPatch: () => {
          if (failures === 0) return undefined;
          failures -= 1;
          return { status: 500, body: { error: "Failed to update book" } };
        },
      });
      fireEvent.click(screen.getByRole("button", { name: "Rename" }));
      const title = screen.getByRole("textbox", { name: "Title" });
      fireEvent.focus(title);
      fireEvent.change(title, { target: { value: "Ember" } });
      fireEvent.keyDown(title, { key: "Enter" });
      expect(await screen.findByRole("alert")).toBeInTheDocument();

      fireEvent.keyDown(title, { key: "Enter" });

      expect(await screen.findByRole("heading", { name: "Ember" })).toBeInTheDocument();
      expect(patches(calls)).toEqual([{ title: "Ember" }, { title: "Ember" }]);
    });

    it("brings the year back with Escape", async () => {
      const calls = await open(book({ id: "b1", title: "Ash", author: "A. Writer", year: 2023 }));
      fireEvent.click(screen.getByRole("button", { name: "Rename" }));
      const year = screen.getByRole("textbox", { name: "Year" });
      fireEvent.focus(year);
      fireEvent.change(year, { target: { value: "1999" } });
      fireEvent.keyDown(year, { key: "Escape" });

      expect(await screen.findByText("A. Writer · 2023")).toBeInTheDocument();
      await later(60);
      expect(patches(calls)).toEqual([]);
    });

    it("changes the status and shows the rows of the new status", async () => {
      const calls = await open(book({ id: "b1", title: "Ash", status: "want" }));

      expect(rowNames()).not.toContain("Rating");
      choose(screen.getByRole("combobox", { name: "Status" }), "Read");

      await waitFor(() => expect(patches(calls)).toEqual([{ status: "read" }]));
      expect(rowNames()).toContain("Rating");
    });

    it("refreshes the library under the panel after a save", async () => {
      const calls = serve(book({ id: "b1", title: "Ash", status: "read" }));
      function Shelf() {
        const { books } = useBooks();
        return <p>{books.length} on the shelf</p>;
      }
      render(
        <SWRConfig value={{ provider: () => new Map() }}>
          <AuthProvider>
            <Shelf />
            <BookPanel id="b1" closeBy="back" />
          </AuthProvider>
        </SWRConfig>,
      );
      await screen.findByText("1 on the shelf");
      await screen.findByRole("heading", { name: "Ash" });
      const lists = () => calls.filter((call) => call.path.startsWith("/api/books?")).length;
      const before = lists();

      fireEvent.click(screen.getByRole("button", { name: "Rate 4 out of 5" }));

      await waitFor(() => expect(lists()).toBe(before + 1));
    });

    it("stores a preset mood typed in the interface language under its English name", async () => {
      act(() => setLocale("uk"));
      const calls = await open(book({ id: "b1", title: "Ash" }));

      fireEvent.click(screen.getByRole("button", { name: "своє" }));
      const field = screen.getByRole("textbox", { name: "Своє відчуття" });
      fireEvent.change(field, { target: { value: "захоплює" } });
      fireEvent.keyDown(field, { key: "Enter" });

      await waitFor(() => expect(patches(calls)).toEqual([{ moods: ["Gripping"] }]));
    });

    it("keeps a later change on screen when an earlier one fails", async () => {
      let release: () => void = () => {};
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      let first = true;
      await open(book({ id: "b1", title: "Ash", status: "read", rating: 2 }), {
        onPatch: ({ body }) => {
          if (first) {
            first = false;
            return { status: 500, body: { error: "Failed to update book" } };
          }
          return {
            body: { ...book({ id: "b1", title: "Ash", status: "read" }), ...(body as object) },
            wait: held,
          };
        },
      });

      fireEvent.click(screen.getByRole("button", { name: "Rate 3 out of 5" }));
      fireEvent.click(screen.getByRole("button", { name: "Yes" }));

      expect(await screen.findByRole("alert")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Yes" })).toHaveAttribute("aria-pressed", "true");
      expect(screen.getByRole("button", { name: "Rate 2 out of 5" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      release();
    });

    it("keeps the same field's later change when an earlier one fails", async () => {
      let release: () => void = () => {};
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      let first = true;
      await open(book({ id: "b1", title: "Ash", status: "read", rating: 2 }), {
        onPatch: () => {
          if (first) {
            first = false;
            return { status: 500, body: { error: "Failed to update book" } };
          }
          return { body: book({ id: "b1", title: "Ash", status: "read", rating: 5 }), wait: held };
        },
      });

      fireEvent.click(screen.getByRole("button", { name: "Rate 3 out of 5" }));
      fireEvent.click(screen.getByRole("button", { name: "Rate 5 out of 5" }));

      expect(await screen.findByRole("alert")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Rate 5 out of 5" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      release();
    });

    it("shows the server's own words for a refused save", async () => {
      await open(book({ id: "b1", title: "Ash", status: "read" }), {
        onPatch: () => ({ status: 404, body: { error: "Book not found" } }),
      });

      fireEvent.click(screen.getByRole("button", { name: "Rate 4 out of 5" }));

      expect(await screen.findByRole("alert")).toHaveTextContent("Book not found");
    });

    it("puts the focus back in the panel after Undo and after Retry", async () => {
      let failing = false;
      await open(book({ id: "b1", title: "Ash", status: "read" }), {
        onPatch: () =>
          failing ? { status: 500, body: { error: "Failed to update book" } } : undefined,
      });

      fireEvent.click(screen.getByRole("button", { name: "Rate 4 out of 5" }));
      const undo = await screen.findByRole("button", { name: "Undo" });
      undo.focus();
      fireEvent.click(undo);
      expect(screen.getByRole("dialog", { name: "Ash" })).toHaveFocus();

      failing = true;
      fireEvent.click(screen.getByRole("button", { name: "Rate 2 out of 5" }));
      const retry = await screen.findByRole("button", { name: "Retry" });
      retry.focus();
      fireEvent.click(retry);
      expect(screen.getByRole("dialog", { name: "Ash" })).toHaveFocus();
    });

    it("says 0% when the log has no entry for the book", async () => {
      await open(book({ id: "b1", title: "Ash", status: "reading" }));

      expect(await screen.findByRole("progressbar", { name: "Progress" })).toHaveAttribute(
        "aria-valuetext",
        "0% read",
      );
    });

    describe("dates", () => {
      it("ignores a year outside 1900 to 2100", async () => {
        const calls = await open(book({ id: "b1", title: "Ash", status: "reading" }));

        fireEvent.click(screen.getByRole("button", { name: "Started: Pick a date" }));
        const input = screen.getByLabelText("Started");
        fireEvent.change(input, { target: { value: "1899-12-31" } });
        fireEvent.blur(input);
        await later(60);

        expect(patches(calls)).toEqual([]);

        fireEvent.click(screen.getByRole("button", { name: "Started: Pick a date" }));
        const edge = screen.getByLabelText("Started");
        fireEvent.change(edge, { target: { value: "1900-01-01" } });
        fireEvent.blur(edge);
        await waitFor(() => expect(patches(calls)).toEqual([{ startedAt: "1900-01-01" }]));
      });

      it("clears a date with its cross", async () => {
        const calls = await open(
          book({ id: "b1", title: "Ash", status: "read", finishedAt: "2026-10-20T00:00:00.000Z" }),
        );

        fireEvent.click(screen.getByRole("button", { name: "Finished: Clear the date" }));

        await waitFor(() => expect(patches(calls)).toEqual([{ finishedAt: null }]));
        expect(
          await screen.findByRole("button", { name: "Finished: Pick a date" }),
        ).toBeInTheDocument();
      });
    });

    it("refuses pages outside 1 to 10,000 and clears them when emptied", async () => {
      const calls = await open(book({ id: "b1", title: "Ash", pages: 300 }));
      const pages = screen.getByRole("spinbutton", { name: "Pages" });

      for (const wrong of ["0", "10001", "2.5"]) {
        fireEvent.focus(pages);
        fireEvent.change(pages, { target: { value: wrong } });
        fireEvent.blur(pages);
        expect(await screen.findByRole("alert")).toHaveTextContent(
          "A whole number from 1 to 10,000.",
        );
      }
      expect(patches(calls)).toEqual([]);

      fireEvent.focus(pages);
      fireEvent.change(pages, { target: { value: "10000" } });
      fireEvent.blur(pages);
      await waitFor(() => expect(patches(calls)).toEqual([{ pages: 10000 }]));

      fireEvent.focus(pages);
      fireEvent.change(pages, { target: { value: "" } });
      fireEvent.blur(pages);
      await waitFor(() => expect(patches(calls)).toEqual([{ pages: 10000 }, { pages: null }]));
    });

    describe("links", () => {
      it("asks for an http address", async () => {
        const calls = await open(book({ id: "b1", title: "Ash" }));

        fireEvent.click(screen.getByRole("button", { name: "link" }));
        fireEvent.change(screen.getByRole("textbox", { name: "Link" }), {
          target: { value: "bookmate.ru/ash" },
        });
        fireEvent.click(screen.getByRole("button", { name: "Add" }));

        expect(screen.getByRole("alert")).toHaveTextContent("Start the link with https://");
        expect(patches(calls)).toEqual([]);
      });

      it("replaces a link with the same address instead of adding it twice", async () => {
        const url = "https://bookmate.ru/ash";
        const calls = await open(
          book({ id: "b1", title: "Ash", links: [{ kind: "paper", languages: ["uk"], url }] }),
        );

        fireEvent.click(screen.getByRole("button", { name: "link" }));
        choose(screen.getByRole("combobox", { name: "Type" }), "Online");
        fireEvent.change(screen.getByRole("textbox", { name: "Link" }), { target: { value: url } });
        fireEvent.click(screen.getByRole("button", { name: "language" }));
        fireEvent.click(screen.getByRole("checkbox", { name: /English/ }));
        fireEvent.click(screen.getByRole("button", { name: "Add" }));

        await waitFor(() =>
          expect(patches(calls)).toEqual([{ links: [{ kind: "online", languages: ["en"], url }] }]),
        );
      });

      it("closes only the language list, then only the form, with Escape", async () => {
        await open(book({ id: "b1", title: "Ash" }));

        fireEvent.click(screen.getByRole("button", { name: "link" }));
        fireEvent.click(screen.getByRole("button", { name: "language" }));
        fireEvent.keyDown(screen.getByRole("searchbox", { name: "Find a language" }), {
          key: "Escape",
        });
        expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
        expect(screen.getByRole("textbox", { name: "Link" })).toBeInTheDocument();

        fireEvent.keyDown(screen.getByRole("textbox", { name: "Link" }), { key: "Escape" });
        expect(screen.queryByRole("textbox", { name: "Link" })).not.toBeInTheDocument();
        await later(60);
        expect(router.back).not.toHaveBeenCalled();
      });
    });

    describe("delete", () => {
      it("says so when the book could not be deleted", async () => {
        await open(book({ id: "b1", title: "Ash" }), {
          onDelete: () => ({ status: 500, body: { error: "Failed to delete book" } }),
        });

        fireEvent.click(screen.getByRole("button", { name: "Delete book" }));
        fireEvent.click(
          within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete" }),
        );

        expect(await screen.findByRole("alert")).toHaveTextContent(
          "Could not delete the book. Try again.",
        );
        expect(router.back).not.toHaveBeenCalled();
      });

      it("sends one delete however often Delete is pressed", async () => {
        let release: () => void = () => {};
        const held = new Promise<void>((resolve) => {
          release = resolve;
        });
        const calls = await open(book({ id: "b1", title: "Ash" }), {
          onDelete: () => ({ status: 204, wait: held }),
        });

        fireEvent.click(screen.getByRole("button", { name: "Delete book" }));
        const remove = within(screen.getByRole("alertdialog")).getByRole("button", {
          name: "Delete",
        });
        fireEvent.click(remove);
        await waitFor(() => expect(remove).toBeDisabled());
        fireEvent.click(remove);
        release();

        await waitFor(() => expect(router.back).toHaveBeenCalledOnce());
        expect(calls.filter((call) => call.method === "DELETE")).toHaveLength(1);
      });
    });

    describe("cover", () => {
      const GOOGLE_ONE = "https://books.google.com/books/content?id=one";
      const GOOGLE_TWO = "https://books.google.com/books/content?id=two";

      function plainSrc(image: Element | null | undefined) {
        return image?.getAttribute("src")?.replace("&fife=w400-h600", "") ?? null;
      }

      function headerCover() {
        const heading = screen.getByRole("dialog").querySelector("h2");
        if (!heading) throw new Error("no title");
        const before = [...screen.getByRole("dialog").querySelectorAll("img")].filter(
          (image) => image.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING,
        );
        return plainSrc(before[0]);
      }

      function linkStatus() {
        return within(screen.getByRole("tabpanel")).getByRole("status");
      }

      function linkPreview() {
        const image = screen.getByRole("tabpanel").querySelector("img");
        if (!image) throw new Error("no link preview");
        return image;
      }

      async function changeCover() {
        fireEvent.click(screen.getByRole("button", { name: "Change cover" }));
        return screen.findByRole("region", { name: "Change cover" });
      }

      it("opens on the tab of the current cover", async () => {
        await open(book({ id: "b1", title: "Ash" }));
        await changeCover();
        expect(screen.getByRole("tab", { name: "No cover" })).toHaveAttribute(
          "aria-selected",
          "true",
        );
        expect(screen.getByRole("tab", { name: "No cover" })).toHaveFocus();
        expect(screen.getByText("A plain cover with the book title")).toBeInTheDocument();
      });

      it("opens on Google Books for a Google cover, with it chosen", async () => {
        await open(book({ id: "b1", title: "Ash", coverUrl: GOOGLE_ONE }), {
          covers: [GOOGLE_ONE, GOOGLE_TWO],
        });
        await changeCover();

        expect(screen.getByRole("tab", { name: "Google Books" })).toHaveAttribute(
          "aria-selected",
          "true",
        );
        expect(await screen.findByText("2 covers found")).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Cover 1" })).toHaveAttribute(
          "aria-pressed",
          "true",
        );
        expect(screen.getByRole("button", { name: "Cover 2" })).toHaveAttribute(
          "aria-pressed",
          "false",
        );
      });

      it("opens on From a link for any other cover, with its address filled in", async () => {
        await open(book({ id: "b1", title: "Ash", coverUrl: "https://example.com/old.jpg" }));
        await changeCover();

        expect(screen.getByRole("tab", { name: "From a link" })).toHaveAttribute(
          "aria-selected",
          "true",
        );
        expect(screen.getByRole("textbox", { name: "Image link" })).toHaveValue(
          "https://example.com/old.jpg",
        );
      });

      it("moves between tabs with the arrow keys", async () => {
        await open(book({ id: "b1", title: "Ash" }));
        await changeCover();
        const none = screen.getByRole("tab", { name: "No cover" });

        fireEvent.keyDown(none, { key: "ArrowRight" });
        expect(screen.getByRole("tab", { name: "Google Books" })).toHaveAttribute(
          "aria-selected",
          "true",
        );
        expect(screen.getByRole("tab", { name: "Google Books" })).toHaveFocus();

        fireEvent.keyDown(screen.getByRole("tab", { name: "Google Books" }), { key: "ArrowLeft" });
        expect(none).toHaveFocus();
        fireEvent.keyDown(none, { key: "Home" });
        expect(screen.getByRole("tab", { name: "Google Books" })).toHaveFocus();
        fireEvent.keyDown(screen.getByRole("tab", { name: "Google Books" }), { key: "End" });
        expect(none).toHaveAttribute("aria-selected", "true");
        expect(screen.getByRole("tab", { name: "From a link" })).toHaveAttribute("tabindex", "-1");
      });

      it("shows only covers of this book, not of the author's other books", async () => {
        await open(book({ id: "b1", title: "Тёмные руны", author: "Марина Суржевская" }), {
          covers: [
            {
              coverUrl: GOOGLE_ONE,
              title: "Лекс Раут. Чернокнижник",
              authors: ["Марина Суржевская"],
            },
            {
              coverUrl: GOOGLE_TWO,
              title: "Темные руны",
              authors: ["Марина Суржевская"],
            },
          ],
        });
        await changeCover();
        fireEvent.click(screen.getByRole("tab", { name: "Google Books" }));

        expect(await screen.findByText("1 cover found")).toBeInTheDocument();
        expect(screen.getAllByRole("button", { name: /^Cover \d+$/ })).toHaveLength(1);
        fireEvent.click(screen.getByRole("button", { name: "Cover 1" }));
        await waitFor(() => expect(headerCover()).toBe(GOOGLE_TWO));
      });

      it("offers every cover, saying they may be other books, when no result is this book", async () => {
        await open(book({ id: "b1", title: "Тёмные руны", author: "Марина Суржевская" }), {
          covers: [
            {
              coverUrl: GOOGLE_ONE,
              title: "Лекс Раут. Наследник огненной крови",
              authors: ["Марина Суржевская"],
            },
            {
              coverUrl: GOOGLE_TWO,
              title: "Лекс Раут. Чернокнижник",
              authors: ["Марина Суржевская"],
            },
          ],
        });
        await changeCover();
        fireEvent.click(screen.getByRole("tab", { name: "Google Books" }));

        expect(await screen.findByText("2 covers found")).toBeInTheDocument();
        expect(
          screen.getByText("These may be other books: check before choosing."),
        ).toBeInTheDocument();
        expect(screen.getAllByRole("button", { name: /^Cover \d+$/ })).toHaveLength(2);
        expect(
          screen.queryByText("Google Books has no covers for this book."),
        ).not.toBeInTheDocument();
      });

      it("offers a translation whose author Google writes in another script, with no warning", async () => {
        await open(
          book({ id: "b1", title: "Гарри Поттер и философский камень", author: "Дж. К. Роулинг" }),
          {
            covers: [
              {
                coverUrl: GOOGLE_ONE,
                title: "Гарри Поттер и философский камень",
                authors: ["J. K. Rowling"],
              },
              {
                coverUrl: GOOGLE_TWO,
                title: "Как Гарри заколдовал мир. Скрытые смыслы произведений Дж.К. Роулинг",
                authors: ["Джон Грейнджер"],
              },
            ],
          },
        );
        await changeCover();
        fireEvent.click(screen.getByRole("tab", { name: "Google Books" }));

        expect(await screen.findByText("1 cover found")).toBeInTheDocument();
        expect(screen.queryByText(/may be other books/)).not.toBeInTheDocument();
      });

      it("says Google Books has no covers when no result has one", async () => {
        await open(book({ id: "b1", title: "Тёмные руны", author: "Марина Суржевская" }), {
          covers: [
            {
              title: "Тёмные руны",
              authors: ["Марина Суржевская"],
            },
          ],
        });
        await changeCover();
        fireEvent.click(screen.getByRole("tab", { name: "Google Books" }));

        expect(
          await screen.findByText("Google Books has no covers for this book."),
        ).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Cover 1" })).not.toBeInTheDocument();
      });

      function serveRenamable(holdFirst: Promise<void>) {
        let current = book({ id: "b1", title: "Ash", author: "A. Writer" });
        return mockApi(({ method, path, body }) => {
          if (method === "PATCH" && path === "/api/books/b1") {
            current = { ...current, ...(body as Partial<Book>) };
            return { body: current };
          }
          if (path === "/api/books/b1") return { body: current };
          if (path === "/api/series") return { body: { series: [] } };
          if (path === "/api/progress") return { body: { entries: [] } };
          if (path.startsWith("/api/books?")) return booksResponse([current]);
          if (path.includes("q=Ash")) {
            return {
              body: {
                results: [
                  { volumeId: "a", title: "Ash", authors: ["A. Writer"], coverUrl: GOOGLE_ONE },
                ],
              },
              wait: holdFirst,
            };
          }
          if (path.includes("q=Dust")) {
            return {
              body: {
                results: [
                  { volumeId: "d", title: "Dust", authors: ["A. Writer"], coverUrl: GOOGLE_TWO },
                ],
              },
              wait: later(80),
            };
          }
        });
      }

      async function renameTo(text: string) {
        fireEvent.click(screen.getByRole("button", { name: "Rename" }));
        const title = screen.getByRole("textbox", { name: "Title" });
        fireEvent.focus(title);
        fireEvent.change(title, { target: { value: text } });
        fireEvent.keyDown(title, { key: "Enter" });
        await screen.findByRole("heading", { name: text });
      }

      it("searches again, without the old covers, when the book is renamed with the card open", async () => {
        serveRenamable(Promise.resolve());
        renderApp(<BookPanel id="b1" closeBy="back" />);
        await screen.findByRole("heading", { name: "Ash" });
        await changeCover();
        fireEvent.click(screen.getByRole("tab", { name: "Google Books" }));
        expect(await screen.findByText("1 cover found")).toBeInTheDocument();

        await renameTo("Dust");

        expect(screen.getByText("Looking for covers…")).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Cover 1" })).not.toBeInTheDocument();
        expect(await screen.findByText("1 cover found")).toBeInTheDocument();
        expect(plainSrc(screen.getByRole("button", { name: "Cover 1" }).querySelector("img"))).toBe(
          GOOGLE_TWO,
        );
      });

      it("ignores the old title's covers when they arrive after a rename", async () => {
        let releaseFirst: () => void = () => {};
        const first = new Promise<void>((resolve) => {
          releaseFirst = resolve;
        });
        serveRenamable(first);
        renderApp(<BookPanel id="b1" closeBy="back" />);
        await screen.findByRole("heading", { name: "Ash" });
        await changeCover();
        fireEvent.click(screen.getByRole("tab", { name: "Google Books" }));

        await renameTo("Dust");
        expect(await screen.findByText("1 cover found")).toBeInTheDocument();
        releaseFirst();
        await later(50);

        expect(screen.getAllByRole("button", { name: /^Cover \d+$/ })).toHaveLength(1);
        expect(plainSrc(screen.getByRole("button", { name: "Cover 1" }).querySelector("img"))).toBe(
          GOOGLE_TWO,
        );
      });

      it("searches for the book now open after moving to another one, whatever comes late", async () => {
        let releaseFirst: () => void = () => {};
        const first = new Promise<void>((resolve) => {
          releaseFirst = resolve;
        });
        const books = {
          b1: book({ id: "b1", title: "Ash", author: "A. Writer" }),
          b2: book({ id: "b2", title: "Dust", author: "A. Writer" }),
        };
        mockApi(({ path }) => {
          if (path === "/api/books/b1") return { body: books.b1 };
          if (path === "/api/books/b2") return { body: books.b2 };
          if (path === "/api/series") return { body: { series: [] } };
          if (path === "/api/progress") return { body: { entries: [] } };
          if (path.startsWith("/api/books?")) return booksResponse([books.b1, books.b2]);
          if (path.includes("q=Ash")) {
            return {
              body: {
                results: [
                  { volumeId: "a", title: "Ash", authors: ["A. Writer"], coverUrl: GOOGLE_ONE },
                ],
              },
              wait: first,
            };
          }
          if (path.includes("q=Dust")) {
            return {
              body: {
                results: [
                  { volumeId: "d", title: "Dust", authors: ["A. Writer"], coverUrl: GOOGLE_TWO },
                ],
              },
            };
          }
        });
        const tree = (id: string) => (
          <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
            <AuthProvider>
              <BookPanel id={id} closeBy="back" />
            </AuthProvider>
          </SWRConfig>
        );
        const view = render(tree("b1"));
        await screen.findByRole("heading", { name: "Ash" });
        await changeCover();
        fireEvent.click(screen.getByRole("tab", { name: "Google Books" }));

        location.pathname = "/books/b2";
        view.rerender(tree("b2"));
        await screen.findByRole("heading", { name: "Dust" });
        await changeCover();
        fireEvent.click(screen.getByRole("tab", { name: "Google Books" }));
        expect(await screen.findByText("1 cover found")).toBeInTheDocument();

        releaseFirst();
        await later(50);
        expect(screen.getAllByRole("button", { name: /^Cover \d+$/ })).toHaveLength(1);
        expect(plainSrc(screen.getByRole("button", { name: "Cover 1" }).querySelector("img"))).toBe(
          GOOGLE_TWO,
        );
      });

      it("saves a Google cover on click and keeps the card open for another, searching once", async () => {
        const calls = await open(book({ id: "b1", title: "Ash", author: "A. Writer" }), {
          covers: [GOOGLE_ONE, GOOGLE_TWO],
        });
        const card = await changeCover();
        fireEvent.click(screen.getByRole("tab", { name: "Google Books" }));
        fireEvent.click(await screen.findByRole("button", { name: "Cover 2" }));

        expect(screen.getByRole("button", { name: "Cover 2" })).toHaveAttribute(
          "aria-pressed",
          "true",
        );
        expect(screen.getByRole("img", { name: "Powered by Google" })).toBeInTheDocument();
        await waitFor(() => expect(patches(calls)).toEqual([{ coverUrl: GOOGLE_TWO }]));
        expect(await screen.findByText("Saved")).toBeInTheDocument();
        await waitFor(() => expect(headerCover()).toBe(GOOGLE_TWO));
        expect(card).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Cancel" })).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "Cover 1" }));
        await waitFor(() =>
          expect(patches(calls)).toEqual([{ coverUrl: GOOGLE_TWO }, { coverUrl: GOOGLE_ONE }]),
        );
        await waitFor(() => expect(headerCover()).toBe(GOOGLE_ONE));
        expect(screen.getByRole("button", { name: "Cover 2" })).toHaveAttribute(
          "aria-pressed",
          "false",
        );
        expect(calls.filter((call) => call.path.startsWith("/api/books/search"))).toEqual([
          { method: "GET", path: "/api/books/search?q=Ash%20A.%20Writer", body: undefined },
        ]);
      });

      it("saves nothing when the cover clicked is already the book's", async () => {
        const calls = await open(book({ id: "b1", title: "Ash", coverUrl: GOOGLE_ONE }), {
          covers: [GOOGLE_ONE, GOOGLE_TWO],
        });
        await changeCover();
        fireEvent.click(await screen.findByRole("button", { name: "Cover 1" }));

        await later(50);
        expect(patches(calls)).toEqual([]);
        expect(screen.queryByText("Saved")).not.toBeInTheDocument();
      });

      it("puts the ring back on the saved cover when saving fails", async () => {
        await open(book({ id: "b1", title: "Ash", coverUrl: GOOGLE_ONE }), {
          covers: [GOOGLE_ONE, GOOGLE_TWO],
          onPatch: () => ({ status: 500, body: { error: "Failed to update book" } }),
        });
        const card = await changeCover();
        fireEvent.click(await screen.findByRole("button", { name: "Cover 2" }));

        expect(await screen.findByRole("button", { name: "Retry" })).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Cover 1" })).toHaveAttribute(
          "aria-pressed",
          "true",
        );
        expect(screen.getByRole("button", { name: "Cover 2" })).toHaveAttribute(
          "aria-pressed",
          "false",
        );
        expect(headerCover()).toBe(GOOGLE_ONE);
        expect(card).toBeInTheDocument();
      });

      it("undoes a saved cover from the toast, and the ring follows", async () => {
        const calls = await open(
          book({ id: "b1", title: "Ash", coverUrl: "https://example.com/old.jpg" }),
          { covers: [GOOGLE_ONE] },
        );
        await changeCover();
        fireEvent.click(screen.getByRole("tab", { name: "Google Books" }));
        fireEvent.click(await screen.findByRole("button", { name: "Cover 1" }));
        fireEvent.click(await screen.findByRole("button", { name: "Undo" }));

        await waitFor(() =>
          expect(patches(calls)).toEqual([
            { coverUrl: GOOGLE_ONE },
            { coverUrl: "https://example.com/old.jpg" },
          ]),
        );
        await waitFor(() => expect(headerCover()).toBe("https://example.com/old.jpg"));
        expect(screen.getByRole("button", { name: "Cover 1" })).toHaveAttribute(
          "aria-pressed",
          "false",
        );
      });

      it("takes no other cover while one is saving", async () => {
        let release: () => void = () => {};
        const held = new Promise<void>((resolve) => {
          release = resolve;
        });
        const calls = await open(book({ id: "b1", title: "Ash" }), {
          covers: [GOOGLE_ONE, GOOGLE_TWO],
          onPatch: () => ({
            body: book({ id: "b1", title: "Ash", coverUrl: GOOGLE_ONE }),
            wait: held,
          }),
        });
        await changeCover();
        fireEvent.click(screen.getByRole("tab", { name: "Google Books" }));
        fireEvent.click(await screen.findByRole("button", { name: "Cover 1" }));

        const second = screen.getByRole("button", { name: "Cover 2" });
        expect(second).toHaveAttribute("aria-disabled", "true");
        fireEvent.click(second);
        fireEvent.click(screen.getByRole("tab", { name: "No cover" }));
        const plain = screen.getByRole("button", { name: "Use a plain cover" });
        expect(plain).toHaveAttribute("aria-disabled", "true");
        fireEvent.click(plain);
        fireEvent.click(screen.getByRole("tab", { name: "From a link" }));
        expect(screen.getByRole("textbox", { name: "Image link" })).toHaveAttribute("readonly");

        await later(50);
        expect(patches(calls)).toEqual([{ coverUrl: GOOGLE_ONE }]);
        release();
        await waitFor(() => expect(headerCover()).toBe(GOOGLE_ONE));
        expect(screen.getByRole("textbox", { name: "Image link" })).not.toHaveAttribute("readonly");
        fireEvent.click(screen.getByRole("tab", { name: "Google Books" }));
        expect(screen.getByRole("button", { name: "Cover 2" })).toHaveAttribute(
          "aria-disabled",
          "false",
        );
        expect(patches(calls)).toEqual([{ coverUrl: GOOGLE_ONE }]);
      });

      it("keeps the old cover everywhere else until the server has saved the new one", async () => {
        let release: () => void = () => {};
        const held = new Promise<void>((resolve) => {
          release = resolve;
        });
        serve(book({ id: "b1", title: "Ash", coverUrl: "https://example.com/old.jpg" }), {
          covers: [GOOGLE_ONE],
          onPatch: () => ({
            body: book({ id: "b1", title: "Ash", coverUrl: GOOGLE_ONE }),
            wait: held,
          }),
        });
        function Elsewhere() {
          const { book: shown } = useBook("b1");
          return <output aria-label="Cover elsewhere">{shown?.coverUrl}</output>;
        }
        renderApp(
          <>
            <Elsewhere />
            <BookPanel id="b1" closeBy="back" />
          </>,
        );
        await screen.findByRole("heading", { name: "Ash" });
        const elsewhere = screen.getByRole("status", { name: "Cover elsewhere" });
        await changeCover();
        fireEvent.click(screen.getByRole("tab", { name: "Google Books" }));
        fireEvent.click(await screen.findByRole("button", { name: "Cover 1" }));

        await later(50);
        expect(elsewhere).toHaveTextContent("https://example.com/old.jpg");
        expect(headerCover()).toBe("https://example.com/old.jpg");

        release();
        await waitFor(() => expect(elsewhere).toHaveTextContent(GOOGLE_ONE));
        expect(headerCover()).toBe(GOOGLE_ONE);
      });

      it("saves a pasted link once the image loads", async () => {
        const calls = await open(book({ id: "b1", title: "Ash" }));
        await changeCover();
        fireEvent.click(screen.getByRole("tab", { name: "From a link" }));
        const field = screen.getByRole("textbox", { name: "Image link" });

        fireEvent.paste(field);
        fireEvent.change(field, { target: { value: "https://example.com/new.jpg" } });
        expect(linkStatus()).toHaveTextContent("Opening the image…");
        await later(50);
        expect(patches(calls)).toEqual([]);

        fireEvent.load(linkPreview());
        expect(linkStatus()).toHaveTextContent("Image loaded");
        await waitFor(() =>
          expect(patches(calls)).toEqual([{ coverUrl: "https://example.com/new.jpg" }]),
        );
        await waitFor(() => expect(headerCover()).toBe("https://example.com/new.jpg"));
      });

      it("checks a typed link on leaving the field", async () => {
        const calls = await open(book({ id: "b1", title: "Ash" }));
        await changeCover();
        fireEvent.click(screen.getByRole("tab", { name: "From a link" }));
        const field = screen.getByRole("textbox", { name: "Image link" });

        fireEvent.change(field, { target: { value: "https://example.com/new.jpg" } });
        expect(screen.getByRole("tabpanel").querySelector("img")).toBeNull();
        fireEvent.blur(field);
        fireEvent.load(linkPreview());

        await waitFor(() =>
          expect(patches(calls)).toEqual([{ coverUrl: "https://example.com/new.jpg" }]),
        );
      });

      it("does not save the book's own link again when the card opens on it", async () => {
        const calls = await open(
          book({ id: "b1", title: "Ash", coverUrl: "https://example.com/old.jpg" }),
        );
        await changeCover();
        fireEvent.load(linkPreview());

        expect(linkStatus()).toHaveTextContent("Image loaded");
        await later(50);
        expect(patches(calls)).toEqual([]);
      });

      it("saves a loaded link again with Enter after it was undone", async () => {
        const calls = await open(book({ id: "b1", title: "Ash" }));
        await changeCover();
        fireEvent.click(screen.getByRole("tab", { name: "From a link" }));
        const field = screen.getByRole("textbox", { name: "Image link" });
        fireEvent.change(field, { target: { value: "https://example.com/new.jpg" } });
        fireEvent.keyDown(field, { key: "Enter" });
        fireEvent.load(linkPreview());
        fireEvent.click(await screen.findByRole("button", { name: "Undo" }));
        await waitFor(() => expect(patches(calls)).toHaveLength(2));
        await waitFor(() => expect(headerCover()).toBeNull());

        fireEvent.keyDown(field, { key: "Enter" });

        await waitFor(() =>
          expect(patches(calls)).toEqual([
            { coverUrl: "https://example.com/new.jpg" },
            { coverUrl: null },
            { coverUrl: "https://example.com/new.jpg" },
          ]),
        );
      });

      it("keeps the previous cover when the link is not an image", async () => {
        const calls = await open(
          book({ id: "b1", title: "Ash", coverUrl: "https://example.com/old.jpg" }),
        );
        await changeCover();
        fireEvent.load(linkPreview());
        const field = screen.getByRole("textbox", { name: "Image link" });

        fireEvent.change(field, { target: { value: "https://example.com/page.html" } });
        fireEvent.keyDown(field, { key: "Enter" });
        fireEvent.error(linkPreview());

        expect(linkStatus()).toHaveTextContent("Could not open an image at this link");
        expect(field).toHaveAttribute("aria-invalid", "true");
        expect(field).toHaveAccessibleDescription("Could not open an image at this link");
        expect(headerCover()).toBe("https://example.com/old.jpg");
        await later(50);
        expect(patches(calls)).toEqual([]);
      });

      it("asks for an https address before opening it", async () => {
        const calls = await open(book({ id: "b1", title: "Ash" }));
        await changeCover();
        fireEvent.click(screen.getByRole("tab", { name: "From a link" }));
        const field = screen.getByRole("textbox", { name: "Image link" });

        fireEvent.change(field, { target: { value: "cover.jpg" } });
        fireEvent.blur(field);

        expect(linkStatus()).toHaveTextContent("Start the link with https://");
        expect(field).toHaveAccessibleDescription("Start the link with https://");
        expect(screen.getByRole("tabpanel").querySelector("img")).toBeNull();
        await later(50);
        expect(patches(calls)).toEqual([]);
      });

      it("makes a plain cover with one button, and only once", async () => {
        const calls = await open(
          book({ id: "b1", title: "Ash", coverUrl: "https://example.com/old.jpg" }),
        );
        const card = await changeCover();
        fireEvent.click(screen.getByRole("tab", { name: "No cover" }));

        expect(headerCover()).toBe("https://example.com/old.jpg");
        const plain = screen.getByRole("button", { name: "Use a plain cover" });
        expect(plain).toHaveAttribute("aria-disabled", "false");
        fireEvent.click(plain);

        await waitFor(() => expect(patches(calls)).toEqual([{ coverUrl: null }]));
        await waitFor(() => expect(headerCover()).toBeNull());
        expect(plain).toHaveAttribute("aria-disabled", "true");
        fireEvent.click(plain);
        await later(50);
        expect(patches(calls)).toEqual([{ coverUrl: null }]);
        expect(card).toBeInTheDocument();
      });

      it("closes with Done, fading out, and gives the focus back to Change cover", async () => {
        const animations = pretendAnimations();
        const calls = await open(book({ id: "b1", title: "Ash" }));
        const card = await changeCover();

        fireEvent.click(within(card).getByRole("button", { name: "Done" }));

        expect(card.className).toContain("animate-fade-out");
        finishAnimation(card);
        expect(card).not.toBeInTheDocument();
        await later(20);
        expect(screen.getByRole("button", { name: "Change cover" })).toHaveFocus();
        expect(patches(calls)).toEqual([]);
        animations.mockRestore();
      });

      it("closes on Escape without undoing the saved cover and keeps the panel open", async () => {
        const calls = await open(book({ id: "b1", title: "Ash" }), { covers: [GOOGLE_ONE] });
        const card = await changeCover();
        fireEvent.click(screen.getByRole("tab", { name: "Google Books" }));
        fireEvent.click(await screen.findByRole("button", { name: "Cover 1" }));
        await waitFor(() => expect(headerCover()).toBe(GOOGLE_ONE));

        fireEvent.keyDown(screen.getByRole("tab", { name: "Google Books" }), { key: "Escape" });

        await waitFor(() => expect(card).not.toBeInTheDocument());
        expect(headerCover()).toBe(GOOGLE_ONE);
        await later(50);
        expect(router.back).not.toHaveBeenCalled();
        expect(patches(calls)).toEqual([{ coverUrl: GOOGLE_ONE }]);
      });

      it("lets the card close while a cover saves, and the cover still lands", async () => {
        let release: () => void = () => {};
        const held = new Promise<void>((resolve) => {
          release = resolve;
        });
        const calls = await open(book({ id: "b1", title: "Ash" }), {
          covers: [GOOGLE_ONE],
          onPatch: () => ({
            body: book({ id: "b1", title: "Ash", coverUrl: GOOGLE_ONE }),
            wait: held,
          }),
        });
        const card = await changeCover();
        fireEvent.click(screen.getByRole("tab", { name: "Google Books" }));
        fireEvent.click(await screen.findByRole("button", { name: "Cover 1" }));

        fireEvent.keyDown(screen.getByRole("tab", { name: "Google Books" }), { key: "Escape" });
        await waitFor(() => expect(card).not.toBeInTheDocument());

        release();
        await waitFor(() => expect(headerCover()).toBe(GOOGLE_ONE));
        expect(patches(calls)).toEqual([{ coverUrl: GOOGLE_ONE }]);
        expect(router.back).not.toHaveBeenCalled();
      });

      it("closes the card, not the panel, on Escape when the focus is nowhere", async () => {
        await open(book({ id: "b1", title: "Ash", coverUrl: "https://example.com/old.jpg" }));
        const card = await changeCover();
        fireEvent.click(screen.getByRole("tab", { name: "No cover" }));
        (document.activeElement as HTMLElement).blur();

        fireEvent.keyDown(document.body, { key: "Escape" });

        await waitFor(() => expect(card).not.toBeInTheDocument());
        await later(50);
        expect(router.back).not.toHaveBeenCalled();
      });

      it("leaves the card alone on an Escape already handled elsewhere", async () => {
        await open(book({ id: "b1", title: "Ash" }));
        const card = await changeCover();
        const escape = new KeyboardEvent("keydown", {
          key: "Escape",
          bubbles: true,
          cancelable: true,
        });
        escape.preventDefault();

        act(() => {
          screen.getByRole("tab", { name: "No cover" }).dispatchEvent(escape);
        });

        await later(50);
        expect(card).toBeInTheDocument();
      });

      it("leaves the card alone on Escape while a dialog is open over the panel", async () => {
        await open(book({ id: "b1", title: "Ash" }));
        const card = await changeCover();
        fireEvent.click(screen.getByRole("button", { name: "Delete book" }));
        const confirm = screen.getByRole("alertdialog");
        (document.activeElement as HTMLElement).blur();

        fireEvent.keyDown(document.body, { key: "Escape" });

        await waitFor(() => expect(confirm).not.toBeInTheDocument());
        expect(card).toBeInTheDocument();
      });

      it("says when Google Books cannot be reached and keeps the other ways", async () => {
        await open(book({ id: "b1", title: "Ash" }), { covers: "down" });
        await changeCover();
        fireEvent.click(screen.getByRole("tab", { name: "Google Books" }));

        expect(
          await screen.findByText(
            "Could not reach Google Books. A link or a plain cover still works.",
          ),
        ).toBeInTheDocument();
        fireEvent.click(screen.getByRole("tab", { name: "From a link" }));
        expect(screen.getByRole("textbox", { name: "Image link" })).toBeInTheDocument();
      });
    });
  });
});
