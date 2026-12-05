import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { FlashToast } from "@/components/flash-toast";
import { dismissFlashToast } from "@/lib/flash-toast";
import { resetLocale, setLocale } from "@/lib/i18n";
import type { Book } from "@/lib/books";
import type { LookupResult } from "@/lib/series-lookup";
import type { Series } from "@/lib/series";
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
import { SeriesPage } from "@/components/series-page";
import { AddBookModal, type CloseBy } from "./add-book-modal";

const route = vi.hoisted(() => ({ params: new URLSearchParams(), pathname: "/add" }));
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => router,
  usePathname: () => route.pathname,
  useSearchParams: () => route.params,
}));

const RESULTS = [
  {
    volumeId: "vol-six",
    title: "Шестерка воронов",
    authors: ["Ли Бардуго"],
    year: 2017,
    link: "https://books.google.com/books?id=vol-six",
  },
  { volumeId: "vol-other", title: "Другая книга", authors: ["Кто-то"], year: 2020 },
];

const OUT = { original: true, ru: true, uk: true };
const NOWHERE = { original: false, ru: false, uk: false };

function seriesOutIn(): LookupResult {
  return {
    ...SIX,
    result: "series",
    series: {
      name: "Шестерка воронов",
      status: "complete",
      books: [
        { number: 1, title: "Шестерка воронов", released: true, published: OUT },
        {
          number: 2,
          title: "Продажное королевство",
          released: true,
          published: { original: true, ru: true, uk: false },
        },
        {
          number: 3,
          title: "Третья книга",
          released: true,
          published: { original: true, ru: false, uk: true },
        },
        {
          number: 4,
          title: "Четвёртая книга",
          released: true,
          published: { original: true, ru: false, uk: false },
        },
        { number: 5, title: "Пятая книга", released: true, published: OUT },
      ],
    },
    number: 1,
    confidence: "high",
    sources: [],
  };
}

const FOUND_AS = { title: "Six of Crows", author: "Leigh Bardugo" };

const SIX: LookupResult = {
  result: "series",
  series: {
    name: "Шестерка воронов",
    originalName: "Six of Crows",
    status: "complete",
    books: [
      { number: 1, title: "Шестерка воронов", released: true, published: OUT },
      { number: 2, title: "Продажное королевство", released: true, published: OUT },
      { number: 3, title: "Третья книга", released: false, published: NOWHERE, expectedYear: 2027 },
    ],
  },
  number: 1,
  confidence: "high",
  sources: [
    { url: "https://en.wikipedia.org/wiki/Six_of_Crows", domain: "en.wikipedia.org" },
    { url: "https://www.goodreads.com/series/1", domain: "goodreads.com" },
    { url: "https://example.org/third", domain: "example.org" },
  ],
};

type LookupReply = { status?: number; body?: unknown; wait?: Promise<unknown>; late?: boolean };

type World = {
  books: Book[];
  series: Series[];
  lookup: LookupReply | ((body: unknown) => LookupReply);
  failBookAt?: number;
  failDeletes?: boolean;
  failDeleteOf?: string;
  keepCreatedSeries?: boolean;
  covers?: Record<string, { status?: number; body?: unknown; wait?: Promise<unknown> }>;
};

let world: World;
let calls: Call[];

function serve() {
  let made = 0;
  calls = mockApi(({ method, path, body }) => {
    if (method === "GET" && path.startsWith("/api/books/search")) {
      const query = new URL(path, "http://test").searchParams.get("q") ?? "";
      return world.covers?.[query] ?? { body: { results: RESULTS } };
    }
    if (method === "GET" && path.startsWith("/api/books")) return booksResponse(world.books);
    if (method === "GET" && path === "/api/wishlist") {
      return { status: 500, body: { error: "Failed to build the list" } };
    }
    if (method === "GET" && path === "/api/series") return { body: { series: world.series } };
    if (method === "GET" && path.startsWith("/api/series/")) {
      const found = world.series.find((item) => path === `/api/series/${item.id}`);
      return found
        ? { body: { series: found, books: [] } }
        : { status: 404, body: { error: "Series not found" } };
    }
    if (method === "POST" && path === "/api/series/lookup")
      return typeof world.lookup === "function" ? world.lookup(body) : world.lookup;
    if (method === "POST" && path === "/api/series") {
      const created = series({ ...(body as Partial<Series>), id: "new-series" });
      if (world.keepCreatedSeries) world.series = [...world.series, created];
      return { body: created };
    }
    if (method === "POST" && path === "/api/books") {
      made += 1;
      if (world.failBookAt === made)
        return { status: 500, body: { error: "Failed to create book" } };
      return { body: book({ ...(body as Partial<Book>), id: `new-book-${made}` }) };
    }
    if (method === "PATCH" && path.startsWith("/api/series/")) {
      const id = path.split("/").pop();
      const found = world.series.find((item) => item.id === id);
      return { body: { ...found, ...(body as object) } };
    }
    if (method === "PATCH" && path.startsWith("/api/books/")) {
      return { body: book({ id: path.split("/").pop(), ...(body as Partial<Book>) }) };
    }
    if (method === "DELETE") {
      if (!world.failDeletes && path.startsWith("/api/series/")) {
        world.series = world.series.filter((item) => path !== `/api/series/${item.id}`);
      }
      return world.failDeletes || (world.failDeleteOf && path.endsWith(`/${world.failDeleteOf}`))
        ? { status: 500, body: { error: "Failed to delete book" } }
        : { status: 204 };
    }
    return undefined;
  });
}

function show(closeBy: CloseBy = "back", page?: React.ReactNode) {
  serve();
  return renderApp(
    <>
      {page}
      <AddBookModal closeBy={closeBy} />
      <FlashToast />
    </>,
  );
}

function searchedFor(query: string) {
  return sent("GET", `/api/books/search?q=${encodeURIComponent(query)}`);
}

function withOthers(titles: string[]): LookupResult {
  const found = SIX as Extract<LookupResult, { result: "series" }>;
  return {
    ...found,
    series: {
      ...found.series,
      books: [
        found.series.books[0],
        ...titles.map((title, index) => ({
          number: index + 2,
          title,
          released: true,
          published: OUT,
        })),
      ],
    },
  };
}

function holdAll(titles: string[], wait: Promise<unknown>, body: unknown = { results: [] }) {
  return Object.fromEntries(titles.map((title) => [`${title} Ли Бардуго`, { body, wait }]));
}

function signalOf(query: string) {
  const path = `/api/books/search?q=${encodeURIComponent(query)}`;
  const call = vi.mocked(fetch).mock.calls.find(([url]) => url === path);
  return (call?.[1] as RequestInit | undefined)?.signal;
}

const CROOKED = {
  volumeId: "vol-crooked",
  title: "Продажное королевство",
  authors: ["Ли Бардуго"],
  coverUrl: "https://books.google.com/crooked",
  year: 2016,
};

function sent(method: string, path: string) {
  return calls.filter((call) => call.method === method && call.path === path);
}

async function pickTitled(title: string, author = "Ли Бардуго") {
  world.covers = {
    ...world.covers,
    найти: { body: { results: [{ volumeId: "vol-titled", title, authors: [author] }] } },
  };
  const box = await screen.findByRole("searchbox", { name: "Search Google Books" });
  fireEvent.change(box, { target: { value: "найти" } });
  const row = (await screen.findByText(title)).closest("li")!;
  fireEvent.click(within(row).getByRole("button", { name: "Have" }));
}

async function searchAndPick(text = "шестерка", ownership: "Have" | "Want" = "Have") {
  const box = await screen.findByRole("searchbox", { name: "Search Google Books" });
  fireEvent.change(box, { target: { value: text } });
  const row = (await screen.findByText("Шестерка воронов")).closest("li")!;
  fireEvent.click(within(row).getByRole("button", { name: ownership }));
}

beforeEach(() => {
  world = { books: [], series: [], lookup: { body: SIX } };
  route.params = new URLSearchParams();
  route.pathname = "/add";
  router.push.mockReset();
  router.replace.mockReset();
  router.back.mockReset();
  window.history.replaceState({}, "", "/");
});

afterEach(() => {
  vi.useRealTimers();
  act(() => dismissFlashToast());
  vi.unstubAllGlobals();
  localStorage.clear();
  act(() => resetLocale());
});

describe("the Add a book window", () => {
  it("searches Google Books as you type and shows Have and Want on every result", async () => {
    show();

    fireEvent.change(await screen.findByRole("searchbox", { name: "Search Google Books" }), {
      target: { value: "шестерка" },
    });

    const results = await screen.findByRole("region", { name: "Found in Google Books" });
    expect(within(results).getAllByRole("listitem")).toHaveLength(2);
    expect(within(results).getAllByRole("button", { name: "Have" })).toHaveLength(2);
    expect(within(results).getAllByRole("button", { name: "Want" })).toHaveLength(2);
    expect(
      within(results)
        .getAllByRole("group")
        .map((group) => group.getAttribute("aria-label")),
    ).toEqual(["Шестерка воронов", "Другая книга"]);
    expect(within(results).getByRole("img", { name: "Powered by Google" })).toBeInTheDocument();
    expect(
      within(results).getByRole("link", { name: "“Шестерка воронов” on Google Books" }),
    ).toHaveAttribute("href", "https://books.google.com/books?id=vol-six");
    expect(
      sent("GET", "/api/books/search?q=%D1%88%D0%B5%D1%81%D1%82%D0%B5%D1%80%D0%BA%D0%B0"),
    ).toHaveLength(1);
  });

  it("asks for the series of the picked book and says it is looking", async () => {
    let release = () => {};
    world.lookup = { body: SIX, wait: new Promise((resolve) => (release = () => resolve(null))) };
    show();

    await searchAndPick();

    expect(await screen.findByText("Looking for the series…")).toBeInTheDocument();
    expect(sent("POST", "/api/series/lookup")[0].body).toEqual({
      title: "Шестерка воронов",
      authors: ["Ли Бардуго"],
      googleVolumeId: "vol-six",
    });
    act(() => release());
    expect(await screen.findByText("This is #1 in the series")).toBeInTheDocument();
  });

  it("shows the series card with two sources and Have and Want on every other book, an unreleased one wanted already", async () => {
    show();
    await searchAndPick();

    const card = await screen.findByRole("region", { name: "Шестерка воронов" });
    expect(within(card).getByText("Ли Бардуго · 3 books · complete")).toBeInTheDocument();
    const sources = within(card).getAllByRole("link");
    expect(sources.map((link) => link.textContent)).toEqual(["en.wikipedia.org", "goodreads.com"]);
    expect(sources[0]).toHaveAttribute("href", "https://en.wikipedia.org/wiki/Six_of_Crows");
    expect(within(card).getByRole("button", { name: "Yes, this series" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    const others = screen.getByRole("region", {
      name: "Other books of the series · mark what you have",
    });
    const second = within(others).getByText("Продажное королевство").closest("li")!;
    expect(
      within(second).getByRole("group", { name: "Продажное королевство" }),
    ).toBeInTheDocument();
    expect(within(second).getByRole("button", { name: "Have" })).toBeInTheDocument();
    expect(within(second).getByRole("button", { name: "Want" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    const third = within(others).getByRole("group", { name: "Третья книга" });
    expect(within(third).getByRole("button", { name: "Want" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(within(third).getByRole("button", { name: "Have" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    const thirdRow = third.closest("li")!;
    expect(within(thirdRow).getByText("announced, 2027")).toBeInTheDocument();
    expect(within(thirdRow).queryByText("not out yet")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add 2 books" })).toBeEnabled();
  });

  it("says an unreleased book without a year is announced", async () => {
    world.lookup = {
      body: {
        ...SIX,
        series: {
          ...SIX.series,
          books: [
            ...SIX.series.books.slice(0, 2),
            { number: 3, title: "Третья книга", released: false, published: NOWHERE },
          ],
        },
      },
    };
    show();
    await searchAndPick();

    const third = (await screen.findByRole("group", { name: "Третья книга" })).closest("li")!;
    expect(within(third).getByText("announced")).toBeInTheDocument();
    const second = screen.getByRole("group", { name: "Продажное королевство" }).closest("li")!;
    expect(within(second).queryByText(/announced/)).not.toBeInTheDocument();
  });

  it("says in which of Russian and Ukrainian a listed book is out", async () => {
    world.lookup = { body: seriesOutIn() };
    show();
    await searchAndPick();

    async function rowOf(title: string) {
      return (await screen.findByRole("group", { name: title })).closest("li")!;
    }
    expect(
      within(await rowOf("Продажное королевство")).getByText("Russian only"),
    ).toBeInTheDocument();
    expect(within(await rowOf("Третья книга")).getByText("Ukrainian only")).toBeInTheDocument();
    expect(within(await rowOf("Четвёртая книга")).getByText("original only")).toBeInTheDocument();
    const fifth = await rowOf("Пятая книга");
    expect(within(fifth).queryByText(/only|announced/)).not.toBeInTheDocument();
  });

  it("names on the series card the book the answer was found as, in plain text", async () => {
    world.lookup = {
      body: { ...SIX, foundAs: { title: "<b>Six of Crows</b>", author: "Leigh Bardugo" } },
    };
    show();
    await searchAndPick();

    const card = await screen.findByRole("region", { name: "Шестерка воронов" });
    const line = within(card).getByText("Found as: <b>Six of Crows</b> — Leigh Bardugo");
    expect(line.children).toHaveLength(0);
    expect(within(card).queryByRole("link", { name: /Six of Crows/ })).not.toBeInTheDocument();
  });

  it("keeps the found-as line on the card when another series is chosen", async () => {
    world.lookup = { body: { ...SIX, foundAs: FOUND_AS } };
    show();
    await searchAndPick();

    fireEvent.click(await screen.findByRole("button", { name: "Another series" }));

    expect(screen.getAllByText("Found as: Six of Crows — Leigh Bardugo")).toHaveLength(1);
  });

  it("shows no found-as line when the answer names no book", async () => {
    show();
    await searchAndPick();

    await screen.findByRole("region", { name: "Шестерка воронов" });
    expect(screen.queryByText(/Found as/)).not.toBeInTheDocument();
  });

  it("names the book a standalone answer was found as", async () => {
    world.lookup = {
      body: { result: "standalone", confidence: "high", sources: [], foundAs: FOUND_AS },
    };
    show();
    await searchAndPick();

    expect(await screen.findByRole("radio", { name: /Standalone book/ })).toBeChecked();
    expect(screen.getByText("Found as: Six of Crows — Leigh Bardugo")).toBeInTheDocument();
  });

  it("names the book an unsure guess was found as", async () => {
    world.lookup = { body: { ...SIX, confidence: "low", foundAs: FOUND_AS } };
    show();
    await searchAndPick();

    expect(await screen.findByText("AI can be wrong — please check")).toBeInTheDocument();
    expect(screen.getByText("Found as: Six of Crows — Leigh Bardugo")).toBeInTheDocument();
  });

  it("counts every marked book of the series on the button", async () => {
    show();
    await searchAndPick();
    const others = await screen.findByRole("region", {
      name: "Other books of the series · mark what you have",
    });
    expect(screen.getByRole("button", { name: "Add 2 books" })).toBeInTheDocument();

    const second = within(others).getByRole("group", { name: "Продажное королевство" });
    fireEvent.click(within(second).getByRole("button", { name: "Have" }));
    expect(screen.getByRole("button", { name: "Add 3 books" })).toBeInTheDocument();

    const third = within(others).getByRole("group", { name: "Третья книга" });
    fireEvent.click(within(third).getByRole("button", { name: "Want" }));
    expect(screen.getByRole("button", { name: "Add 2 books" })).toBeInTheDocument();
    fireEvent.click(within(third).getByRole("button", { name: "Have" }));
    expect(screen.getByRole("button", { name: "Add 3 books" })).toBeInTheDocument();
  });

  it("keeps a cleared unreleased book as an expected number of the new series", async () => {
    show();
    await searchAndPick();
    const others = await screen.findByRole("region", {
      name: "Other books of the series · mark what you have",
    });
    const third = within(others).getByRole("group", { name: "Третья книга" });
    fireEvent.click(within(third).getByRole("button", { name: "Want" }));

    fireEvent.click(screen.getByRole("button", { name: "Add" }));

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/series/new-series"));
    expect(sent("POST", "/api/series")[0].body).toEqual({
      title: "Шестерка воронов",
      author: "Ли Бардуго",
      status: "complete",
      expected: [{ number: 3, expectedYear: 2027, source: "ai" }],
    });
    expect(sent("POST", "/api/books")).toHaveLength(1);
  });

  it("does not expect the picked book's own number when the lookup calls it unreleased", async () => {
    world.lookup = {
      body: {
        ...SIX,
        series: {
          ...SIX.series,
          books: [
            {
              number: 1,
              title: "Шестерка воронов",
              released: false,
              published: NOWHERE,
              expectedYear: 2026,
            },
            ...SIX.series.books.slice(1),
          ],
        },
      },
    };
    show();
    await searchAndPick();
    fireEvent.click(
      within(await screen.findByRole("group", { name: "Третья книга" })).getByRole("button", {
        name: "Want",
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Add" }));

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/series/new-series"));
    expect(sent("POST", "/api/series")[0].body).toMatchObject({
      expected: [{ number: 3, expectedYear: 2027, source: "ai" }],
    });
  });

  it("adds an unreleased book marked Have to the library, since the lookup may be wrong about it", async () => {
    show();
    await searchAndPick();
    const others = await screen.findByRole("region", {
      name: "Other books of the series · mark what you have",
    });
    const third = within(others).getByRole("group", { name: "Третья книга" });
    fireEvent.click(within(third).getByRole("button", { name: "Have" }));

    fireEvent.click(screen.getByRole("button", { name: "Add 2 books" }));

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/series/new-series"));
    expect(sent("POST", "/api/series")[0].body).not.toHaveProperty("expected");
    expect(sent("POST", "/api/books")[1].body).toEqual({
      title: "Третья книга",
      author: "Ли Бардуго",
      ownership: "owned",
      seriesNumber: 3,
      seriesId: "new-series",
    });
  });

  it("adds the book, the marked ones and the unreleased one to a new series, the unreleased one to the wishlist and not as expected, then opens it with an Undo toast", async () => {
    show();
    await searchAndPick();
    const others = await screen.findByRole("region", {
      name: "Other books of the series · mark what you have",
    });
    const second = within(others).getByText("Продажное королевство").closest("li")!;
    fireEvent.click(within(second).getByRole("button", { name: "Want" }));

    fireEvent.click(screen.getByRole("button", { name: "Add 3 books" }));

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/series/new-series"));
    expect(sent("POST", "/api/series")[0].body).toEqual({
      title: "Шестерка воронов",
      author: "Ли Бардуго",
      status: "complete",
    });
    expect(sent("POST", "/api/books").map((call) => call.body)).toEqual([
      {
        title: "Шестерка воронов",
        author: "Ли Бардуго",
        ownership: "owned",
        googleVolumeId: "vol-six",
        year: 2017,
        seriesNumber: 1,
        seriesId: "new-series",
      },
      {
        title: "Продажное королевство",
        author: "Ли Бардуго",
        ownership: "wanted",
        seriesNumber: 2,
        seriesId: "new-series",
      },
      {
        title: "Третья книга",
        author: "Ли Бардуго",
        ownership: "wanted",
        seriesNumber: 3,
        seriesId: "new-series",
      },
    ]);
    expect(await screen.findByText("Added 3 books to “Шестерка воронов”")).toBeInTheDocument();
  });

  it("undoes the add: deletes the new books, the wanted unreleased one too, and the new series, and goes back to the page it was opened from", async () => {
    show();
    await searchAndPick();
    fireEvent.click(await screen.findByRole("button", { name: "Add 2 books" }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/series/new-series"));
    window.history.replaceState({}, "", "/series/new-series");

    fireEvent.click(await screen.findByRole("button", { name: "Undo" }));

    await waitFor(() => expect(router.back).toHaveBeenCalledOnce());
    expect(router.replace).toHaveBeenCalledTimes(1);
    expect(sent("DELETE", "/api/books/new-book-1")).toHaveLength(1);
    expect(sent("DELETE", "/api/books/new-book-2")).toHaveLength(1);
    expect(sent("DELETE", "/api/series/new-series")).toHaveLength(1);
  });

  it("keeps the new series' page as it was while Undo deletes the series and goes back", async () => {
    world.keepCreatedSeries = true;
    show("back", <SeriesPage id="new-series" />);
    await searchAndPick();
    fireEvent.click(await screen.findByRole("button", { name: "Add 2 books" }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/series/new-series"));
    window.history.replaceState({}, "", "/series/new-series");
    expect(
      await screen.findByRole("heading", { level: 1, name: "Шестерка воронов" }),
    ).toBeInTheDocument();

    fireEvent.click(await screen.findByRole("button", { name: "Undo" }));

    await waitFor(() => expect(router.back).toHaveBeenCalledOnce());
    await act(async () => {});
    expect(sent("DELETE", "/api/series/new-series")).toHaveLength(1);
    expect(screen.queryByText("Series not found")).not.toBeInTheDocument();
  });

  it("returns to the library on Undo after a direct visit to /add", async () => {
    show("library");
    await searchAndPick();
    fireEvent.click(await screen.findByRole("button", { name: "Add" }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/series/new-series"));
    window.history.replaceState({}, "", "/series/new-series");

    fireEvent.click(await screen.findByRole("button", { name: "Undo" }));

    await waitFor(() => expect(router.replace).toHaveBeenLastCalledWith("/library"));
    expect(router.back).not.toHaveBeenCalled();
  });

  it("leaves the reader where they are when Undo is pressed after they went on to another page", async () => {
    show();
    await searchAndPick();
    fireEvent.click(await screen.findByRole("button", { name: "Add" }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/series/new-series"));
    window.history.replaceState({}, "", "/wishlist");

    fireEvent.click(await screen.findByRole("button", { name: "Undo" }));

    await waitFor(() => expect(sent("DELETE", "/api/series/new-series")).toHaveLength(1));
    expect(router.back).not.toHaveBeenCalled();
    expect(router.replace).toHaveBeenCalledTimes(1);
  });

  it.each([
    [
      "adding",
      async () => {
        await searchAndPick();
        fireEvent.click(await screen.findByRole("button", { name: "Add" }));
      },
    ],
    [
      "moving a wishlist book to the library",
      async () => {
        fireEvent.change(await screen.findByRole("searchbox", { name: "Search Google Books" }), {
          target: { value: "шестерка" },
        });
        fireEvent.click(await screen.findByRole("button", { name: "Have it now" }));
      },
    ],
  ])("keeps the Undo toast after %s for ten seconds", async (_, run) => {
    world.books = [
      book({ id: "w", title: "Другая книга", ownership: "wanted", googleVolumeId: "vol-other" }),
    ];
    vi.useFakeTimers({ shouldAdvanceTime: true });
    show();
    await run();
    await screen.findByRole("button", { name: "Undo" });

    act(() => vi.advanceTimersByTime(8000));
    expect(screen.getByRole("button", { name: "Undo" })).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(2100));
    expect(screen.queryByRole("button", { name: "Undo" })).not.toBeInTheDocument();
  });

  it("adds to the reader's own series instead of making a second one", async () => {
    const own = series({
      id: "own",
      title: "шестерка  ВОРОНОВ",
      author: "Ли Бардуго",
      expected: [{ number: 4, source: "manual" }],
    });
    world.series = [own];
    world.books = [
      book({ id: "mine", title: "Продажное королевство", seriesId: "own", seriesNumber: 2 }),
    ];
    show();
    await searchAndPick();

    const card = await screen.findByRole("region", { name: "Шестерка воронов" });
    expect(within(card).getByText("Already in your library")).toBeInTheDocument();
    const others = screen.getByRole("region", {
      name: "Other books of the series · mark what you have",
    });
    const second = within(others).getByText("Продажное королевство").closest("li")!;
    expect(within(second).getByText("on your shelf")).toBeInTheDocument();
    fireEvent.click(
      within(within(others).getByRole("group", { name: "Третья книга" })).getByRole("button", {
        name: "Want",
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Add" }));

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/series/own"));
    expect(sent("POST", "/api/series")).toHaveLength(0);
    expect(sent("PATCH", "/api/series/own")[0].body).toEqual({
      expected: [
        { number: 4, source: "manual" },
        { number: 3, expectedYear: 2027, source: "ai" },
      ],
    });
    expect(sent("POST", "/api/books")[0].body).toMatchObject({ seriesId: "own", seriesNumber: 1 });
  });

  it("restores the series' expected numbers on Undo", async () => {
    const own = series({ id: "own", title: "Шестерка воронов", author: "Ли Бардуго" });
    world.series = [own];
    show();
    await searchAndPick();
    fireEvent.click(
      within(await screen.findByRole("group", { name: "Третья книга" })).getByRole("button", {
        name: "Want",
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/series/own"));

    fireEvent.click(await screen.findByRole("button", { name: "Undo" }));

    await waitFor(() => expect(sent("PATCH", "/api/series/own")).toHaveLength(2));
    expect(sent("PATCH", "/api/series/own")[1].body).toEqual({ expected: [] });
    expect(sent("DELETE", "/api/series/own")).toHaveLength(0);
  });

  it("offers a standalone answer as Standalone, which can be changed, and adds a wanted one to the wishlist", async () => {
    world.lookup = {
      body: {
        result: "standalone",
        confidence: "medium",
        sources: SIX.result === "series" ? SIX.sources.slice(0, 1) : [],
      },
    };
    show();
    await searchAndPick("шестерка", "Want");

    expect(await screen.findByRole("radio", { name: /Standalone book/ })).toBeChecked();
    expect(screen.getByRole("link", { name: "en.wikipedia.org" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /New series/ })).not.toBeChecked();

    fireEvent.click(screen.getByRole("button", { name: "Add" }));

    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith("/wishlist?section=standalone"),
    );
    expect(sent("POST", "/api/books")[0].body).toEqual({
      title: "Шестерка воронов",
      author: "Ли Бардуго",
      ownership: "wanted",
      googleVolumeId: "vol-six",
      year: 2017,
    });
    expect(await screen.findByText("“Шестерка воронов” is in your wishlist")).toBeInTheDocument();
  });

  it("asks where to add an unknown book and makes the new series the reader names", async () => {
    world.lookup = { body: { result: "unknown" } };
    show();
    await searchAndPick();

    expect(await screen.findByText("No series found for this book.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: /New series/ }));
    fireEvent.change(screen.getByRole("textbox", { name: "Series name" }), {
      target: { value: "Гришаверс" },
    });
    fireEvent.change(screen.getByRole("textbox", { name: "Book number" }), {
      target: { value: "4" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/series/new-series"));
    expect(sent("POST", "/api/series")[0].body).toEqual({
      title: "Гришаверс",
      author: "Ли Бардуго",
    });
    expect(sent("POST", "/api/books")[0].body).toMatchObject({ seriesNumber: 4 });
  });

  it("puts a book into a series from the library", async () => {
    world.lookup = { body: { result: "unknown" } };
    world.series = [series({ id: "a", title: "Alpha" }), series({ id: "b", title: "Beta" })];
    show();
    await searchAndPick();

    fireEvent.click(await screen.findByRole("radio", { name: /To a series from my library/ }));
    choose(screen.getByRole("combobox", { name: "Series" }), "Beta");
    fireEvent.change(screen.getByRole("textbox", { name: "Book number" }), {
      target: { value: "2" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/series/b"));
    expect(sent("POST", "/api/series")).toHaveLength(0);
    expect(sent("POST", "/api/books")[0].body).toMatchObject({ seriesId: "b", seriesNumber: 2 });
    expect(await screen.findByText("Added 1 book to “Beta”")).toBeInTheDocument();
  });

  it("adds a second edition of a number the series already has, with a quiet note", async () => {
    world.series = [series({ id: "own", title: "Шестерка воронов", author: "Ли Бардуго" })];
    world.books = [
      book({ id: "paper", title: "Шестерка воронов", seriesId: "own", seriesNumber: 1 }),
    ];
    show();
    await searchAndPick();

    const card = await screen.findByRole("region", { name: "Шестерка воронов" });
    expect(within(card).getByText("#1 is already in the series")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add 2 books" }));

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/series/own"));
    expect(sent("POST", "/api/books")[0].body).toMatchObject({ seriesId: "own", seriesNumber: 1 });
  });

  it("notes a number the chosen library series already has, without blocking it", async () => {
    world.lookup = { body: { result: "unknown" } };
    world.series = [series({ id: "a", title: "Alpha" }), series({ id: "b", title: "Beta" })];
    world.books = [
      book({ id: "two", title: "Second", seriesId: "a", seriesNumber: 2 }),
      book({ id: "three", title: "Third of Beta", seriesId: "b", seriesNumber: 3 }),
    ];
    show();
    await searchAndPick();

    fireEvent.click(await screen.findByRole("radio", { name: /To a series from my library/ }));
    const number = screen.getByRole("textbox", { name: "Book number" });
    fireEvent.change(number, { target: { value: "3" } });
    expect(screen.queryByText("#3 is already in the series")).not.toBeInTheDocument();
    fireEvent.change(number, { target: { value: "2" } });
    expect(screen.getByText("#2 is already in the series")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add" })).toBeEnabled();
  });

  it("notes the AI's guess when its number is already in the reader's series", async () => {
    world.lookup = { body: { ...SIX, confidence: "low" } };
    world.series = [series({ id: "own", title: "Шестерка воронов", author: "Ли Бардуго" })];
    world.books = [
      book({ id: "paper", title: "Шестерка воронов", seriesId: "own", seriesNumber: 1 }),
    ];
    show();
    await searchAndPick();

    fireEvent.click(await screen.findByRole("radio", { name: /Series “Шестерка воронов” #1/ }));

    expect(screen.getByText("#1 is already in the series")).toBeInTheDocument();
  });

  it("shows a low-confidence series as an AI guess to check, not as the card", async () => {
    world.lookup = { body: { ...SIX, confidence: "low" } };
    show();
    await searchAndPick();

    expect(await screen.findByText("AI can be wrong — please check")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Шестерка воронов" })).not.toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /New series/ })).toBeChecked();
    expect(screen.getByRole("textbox", { name: "Series name" })).toHaveValue("Шестерка воронов");

    fireEvent.click(screen.getByRole("radio", { name: /Series “Шестерка воронов” #1/ }));
    fireEvent.click(screen.getByRole("button", { name: "Add" }));

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/series/new-series"));
    expect(sent("POST", "/api/series")[0].body).toEqual({
      title: "Шестерка воронов",
      author: "Ли Бардуго",
    });
    expect(sent("POST", "/api/books")[0].body).toMatchObject({
      seriesId: "new-series",
      seriesNumber: 1,
    });
  });

  it("adds the AI's unsure guess to the reader's own series without touching its expected numbers", async () => {
    world.lookup = { body: { ...SIX, confidence: "low" } };
    world.series = [series({ id: "own", title: "Шестерка воронов", author: "Ли Бардуго" })];
    show();
    await searchAndPick();

    fireEvent.click(await screen.findByRole("radio", { name: /Series “Шестерка воронов” #1/ }));
    fireEvent.click(screen.getByRole("button", { name: "Add" }));

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/series/own"));
    expect(sent("PATCH", "/api/series/own")).toHaveLength(0);
    expect(sent("POST", "/api/books")[0].body).toMatchObject({ seriesId: "own", seriesNumber: 1 });
  });

  for (const [status, error, text] of [
    [429, "Daily series lookup limit reached", "You have used today's series searches"],
    [502, "Series lookup is unavailable right now", "Series search is unavailable right now"],
    [503, "Series lookup is not configured", "Series search is not available right now"],
  ] as const) {
    it(`falls back to Where to add when the lookup answers ${status}, saying why`, async () => {
      world.lookup = { status, body: { error } };
      show();
      await searchAndPick();

      expect(await screen.findByRole("alert")).toHaveTextContent(text);
      expect(screen.getByRole("radio", { name: /Standalone book/ })).toBeChecked();
      expect(screen.queryByRole("button", { name: /AI/ })).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Add" }));
      await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/library"));
    });
  }

  it("lets the reader cancel the search for a series", async () => {
    world.lookup = { body: SIX, wait: new Promise(() => {}) };
    show();
    await searchAndPick();

    fireEvent.click(await screen.findByRole("button", { name: "Cancel the series search" }));
    await act(async () => {});

    expect(screen.queryByText("Looking for the series…")).not.toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Standalone book/ })).toBeChecked();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("ignores a series answer that arrives after the search was cancelled", async () => {
    let release: () => void = () => {};
    world.lookup = {
      body: SIX,
      late: true,
      wait: new Promise((resolve) => (release = () => resolve(null))),
    };
    show();
    await searchAndPick();

    fireEvent.click(await screen.findByRole("button", { name: "Cancel the series search" }));
    await act(async () => release());

    expect(screen.queryByText("This is #1 in the series")).not.toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Standalone book/ })).toBeChecked();
  });

  it("does not search for the series again when Have and Want are switched", async () => {
    show();
    await searchAndPick();
    await screen.findByText("This is #1 in the series");

    const row = screen.getAllByRole("group", { name: "Шестерка воронов" })[0];
    fireEvent.click(within(row).getByRole("button", { name: "Want" }));
    fireEvent.click(within(row).getByRole("button", { name: "Have" }));
    await act(async () => {});

    expect(sent("POST", "/api/series/lookup")).toHaveLength(1);
    expect(screen.getByText("This is #1 in the series")).toBeInTheDocument();
  });

  it("retries a failed Undo from where it stopped", async () => {
    show();
    await searchAndPick();
    const others = await screen.findByRole("region", {
      name: "Other books of the series · mark what you have",
    });
    fireEvent.click(
      within(within(others).getByText("Продажное королевство").closest("li")!).getByRole("button", {
        name: "Have",
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Add 3 books" }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/series/new-series"));
    world.failDeleteOf = "new-book-2";

    fireEvent.click(await screen.findByRole("button", { name: "Undo" }));
    expect(await screen.findByText("Could not undo.")).toBeInTheDocument();
    world.failDeleteOf = undefined;
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    await waitFor(() => expect(sent("DELETE", "/api/series/new-series")).toHaveLength(1));
    expect(sent("DELETE", "/api/books/new-book-1")).toHaveLength(1);
    expect(sent("DELETE", "/api/books/new-book-2")).toHaveLength(2);
    expect(sent("DELETE", "/api/books/new-book-3")).toHaveLength(1);
  });

  it("neither expects nor adds again an unreleased number the reader already has on the shelf", async () => {
    world.series = [series({ id: "own", title: "Шестерка воронов", author: "Ли Бардуго" })];
    world.books = [
      book({
        id: "pre",
        title: "Третья книга",
        seriesId: "own",
        seriesNumber: 3,
        ownership: "wanted",
      }),
    ];
    show();
    await searchAndPick();
    fireEvent.click(await screen.findByRole("button", { name: "Add" }));

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/series/own"));
    expect(sent("PATCH", "/api/series/own")).toHaveLength(0);
    expect(sent("POST", "/api/books")).toHaveLength(1);
  });

  it("drops the note on a number the series has once Standalone is chosen", async () => {
    world.series = [series({ id: "own", title: "Шестерка воронов", author: "Ли Бардуго" })];
    world.books = [
      book({ id: "paper", title: "Шестерка воронов", seriesId: "own", seriesNumber: 1 }),
    ];
    show();
    await searchAndPick();
    expect(await screen.findByText("#1 is already in the series")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Standalone book" }));

    expect(screen.queryByText("#1 is already in the series")).not.toBeInTheDocument();
  });

  it("puts the cursor in the search box when it opens", async () => {
    show();

    const box = await screen.findByRole("searchbox", { name: "Search Google Books" });
    await waitFor(() => expect(box).toHaveFocus());
  });

  it("adds a book typed by hand and looks up its series too", async () => {
    world.lookup = { body: { result: "unknown" } };
    show();

    fireEvent.click(await screen.findByRole("button", { name: "+ manually" }));
    const form = screen.getByRole("form", { name: "Add a book by hand" });
    fireEvent.change(within(form).getByRole("textbox", { name: "Title" }), {
      target: { value: "Дикарь" },
    });
    fireEvent.change(within(form).getByRole("textbox", { name: "Author" }), {
      target: { value: "Марина Суржевская" },
    });
    fireEvent.click(within(form).getByRole("button", { name: "Have" }));

    await screen.findByText("No series found for this book.");
    expect(sent("POST", "/api/series/lookup")[0].body).toEqual({
      title: "Дикарь",
      authors: ["Марина Суржевская"],
    });
  });

  it("deletes what it made when a save fails halfway, and stays open with the error", async () => {
    world.failBookAt = 2;
    show();
    await searchAndPick();
    const others = await screen.findByRole("region", {
      name: "Other books of the series · mark what you have",
    });
    fireEvent.click(
      within(within(others).getByText("Продажное королевство").closest("li")!).getByRole("button", {
        name: "Have",
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Add 3 books" }));

    expect(
      await screen.findByText(/Could not add the book. Nothing was saved./),
    ).toBeInTheDocument();
    expect(sent("DELETE", "/api/books/new-book-1")).toHaveLength(1);
    expect(sent("DELETE", "/api/series/new-series")).toHaveLength(1);
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("says some books may be saved when the rollback fails too, removes them on request, and a retry reuses the series", async () => {
    world.failBookAt = 2;
    world.failDeletes = true;
    world.keepCreatedSeries = true;
    show();
    await searchAndPick();
    const others = await screen.findByRole("region", {
      name: "Other books of the series · mark what you have",
    });
    fireEvent.click(
      within(within(others).getByText("Продажное королевство").closest("li")!).getByRole("button", {
        name: "Have",
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Add 3 books" }));

    expect(
      await screen.findByText(/Not all the books were added, and some may have been saved./),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Nothing was saved/)).not.toBeInTheDocument();
    expect(await screen.findByText("Already in your library")).toBeInTheDocument();

    world.failDeletes = false;
    fireEvent.click(screen.getByRole("button", { name: "Remove what was saved" }));

    expect(await screen.findByText("Removed. Nothing was added.")).toBeInTheDocument();
    expect(sent("DELETE", "/api/books/new-book-1")).toHaveLength(2);
    expect(sent("DELETE", "/api/series/new-series")).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Remove what was saved" })).not.toBeInTheDocument();
  });

  it("cannot be closed or left while it is saving", async () => {
    let finish: (value?: unknown) => void = () => {};
    show();
    await searchAndPick();
    await screen.findByRole("region", { name: "Шестерка воронов" });
    const holding = new Promise((resolve) => {
      finish = resolve;
    });
    const fetchNow = globalThis.fetch;
    vi.stubGlobal("fetch", async (...args: Parameters<typeof fetch>) => {
      const [url, init] = args;
      if (String(url).endsWith("/api/series") && init?.method === "POST") await holding;
      return fetchNow(...args);
    });

    fireEvent.click(screen.getByRole("button", { name: "Add 2 books" }));

    expect(await screen.findByRole("button", { name: "Adding…" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Back to search" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    fireEvent.keyDown(document, { key: "Escape" });
    await act(async () => {});
    expect(router.back).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    finish();
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/series/new-series"));
    expect(router.back).not.toHaveBeenCalled();
  });

  it("moves a wanted book already on the wishlist to the library from the results", async () => {
    world.books = [
      book({ id: "w", title: "Шестерка воронов", ownership: "wanted", googleVolumeId: "vol-six" }),
    ];
    show();
    fireEvent.change(await screen.findByRole("searchbox", { name: "Search Google Books" }), {
      target: { value: "шестерка" },
    });
    const row = (await screen.findByText("In your wishlist")).closest("li")!;

    fireEvent.click(within(row).getByRole("button", { name: "Have it now" }));

    await waitFor(() =>
      expect(sent("PATCH", "/api/books/w")[0]?.body).toEqual({ ownership: "owned" }),
    );
    expect(sent("POST", "/api/series/lookup")).toHaveLength(0);

    fireEvent.click(await screen.findByRole("button", { name: "Undo" }));

    await waitFor(() =>
      expect(sent("PATCH", "/api/books/w")[1]?.body).toEqual({ ownership: "wanted" }),
    );
  });

  it("closes back to the page underneath, or to the library on a direct visit", async () => {
    const { unmount } = show();
    fireEvent.click(await screen.findByRole("button", { name: "Close" }));
    await waitFor(() => expect(router.back).toHaveBeenCalled());
    unmount();

    show("library");
    fireEvent.click(await screen.findByRole("button", { name: "Close" }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/library"));
  });

  it("stays hidden off /add", async () => {
    route.pathname = "/library";
    show();
    await act(async () => {});
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("covers of the other books of a series", () => {
  it("shows the cover Google has for another book of the series and saves it with the book", async () => {
    world.covers = { "Продажное королевство Ли Бардуго": { body: { results: [CROOKED] } } };
    show();
    await searchAndPick();
    const second = (await screen.findByRole("group", { name: "Продажное королевство" })).closest(
      "li",
    )!;
    await waitFor(() =>
      expect(second.querySelector("img")).toHaveAttribute(
        "src",
        "https://books.google.com/crooked",
      ),
    );
    fireEvent.click(within(second).getByRole("button", { name: "Want" }));

    fireEvent.click(screen.getByRole("button", { name: "Add 3 books" }));

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/series/new-series"));
    expect(sent("POST", "/api/books")[1].body).toEqual({
      title: "Продажное королевство",
      author: "Ли Бардуго",
      ownership: "wanted",
      seriesNumber: 2,
      coverUrl: "https://books.google.com/crooked",
      googleVolumeId: "vol-crooked",
      year: 2016,
      seriesId: "new-series",
    });
  });

  it("keeps the placeholder when Google has no matching book", async () => {
    world.covers = {
      "Третья книга Ли Бардуго": {
        body: {
          results: [
            {
              volumeId: "vol-namesake",
              title: "Третья книга",
              authors: ["Кто-то Другой"],
              coverUrl: "https://books.google.com/namesake",
            },
          ],
        },
      },
    };
    show();
    await searchAndPick();
    const third = (await screen.findByRole("group", { name: "Третья книга" })).closest("li")!;
    await waitFor(() => expect(searchedFor("Третья книга Ли Бардуго")).toHaveLength(1));
    await act(async () => {});
    expect(third.querySelector("img")).toBeNull();
  });

  it("keeps the placeholder and says nothing when the cover search fails, and still adds the books", async () => {
    world.covers = { "Третья книга Ли Бардуго": { status: 502, body: { error: "Unavailable" } } };
    show();
    await searchAndPick();
    const third = (await screen.findByRole("group", { name: "Третья книга" })).closest("li")!;
    await waitFor(() => expect(searchedFor("Третья книга Ли Бардуго")).toHaveLength(1));
    await act(async () => {});
    expect(third.querySelector("img")).toBeNull();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Add 2 books" }));

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/series/new-series"));
    expect(sent("POST", "/api/books")[1].body).not.toHaveProperty("coverUrl");
  });

  it("does not look for covers of books already on the shelf", async () => {
    world.series = [series({ id: "own", title: "Шестерка воронов", author: "Ли Бардуго" })];
    world.books = [
      book({ id: "mine", title: "Продажное королевство", seriesId: "own", seriesNumber: 2 }),
    ];
    show();
    await searchAndPick();
    await waitFor(() => expect(searchedFor("Третья книга Ли Бардуго")).toHaveLength(1));

    expect(searchedFor("Продажное королевство Ли Бардуго")).toHaveLength(0);
  });

  it("asks for at most three covers at a time", async () => {
    let release: (value?: unknown) => void = () => {};
    const held = new Promise((resolve) => {
      release = resolve;
    });
    const titles = ["Два", "Три", "Четыре", "Пять", "Шесть"];
    world.lookup = {
      body: {
        ...SIX,
        series: {
          ...SIX.series,
          books: [
            SIX.series.books[0],
            ...titles.map((title, index) => ({
              number: index + 2,
              title,
              released: true,
              published: OUT,
            })),
          ],
        },
      },
    };
    world.covers = Object.fromEntries(
      titles.map((title) => [`${title} Ли Бардуго`, { body: { results: [] }, wait: held }]),
    );
    show();
    await searchAndPick();
    await screen.findByRole("group", { name: "Шесть" });
    await act(async () => {});

    const asked = () => titles.filter((title) => searchedFor(`${title} Ли Бардуго`).length > 0);
    expect(asked()).toEqual(["Два", "Три", "Четыре"]);

    await act(async () => release());
    await waitFor(() => expect(asked()).toEqual(titles));
  });

  it("keeps searching after several cover searches in a row have failed", async () => {
    const titles = ["Два", "Три", "Четыре", "Пять", "Шесть"];
    world.lookup = { body: withOthers(titles) };
    world.covers = Object.fromEntries(
      titles.slice(0, 3).map((title) => [`${title} Ли Бардуго`, { status: 502, body: {} }]),
    );
    show();
    await searchAndPick();

    await waitFor(() => expect(searchedFor("Шесть Ли Бардуго")).toHaveLength(1));
    expect(searchedFor("Пять Ли Бардуго")).toHaveLength(1);
  });

  it("asks once for books of the series with the same title", async () => {
    world.lookup = { body: withOthers(["Два", "Два"]) };
    show();
    await searchAndPick();
    await waitFor(() => expect(searchedFor("Два Ли Бардуго")).toHaveLength(1));
    await act(async () => {});

    expect(searchedFor("Два Ли Бардуго")).toHaveLength(1);
  });

  it("does not ask Google again when the reader switches to Another series and back while covers are still being searched", async () => {
    let release: (value?: unknown) => void = () => {};
    const held = new Promise((resolve) => {
      release = resolve;
    });
    const titles = ["Два", "Три", "Четыре", "Пять", "Шесть"];
    world.lookup = { body: withOthers(titles) };
    world.covers = holdAll(titles, held);
    show();
    await searchAndPick();
    await screen.findByRole("group", { name: "Шесть" });
    const asked = () => titles.filter((title) => searchedFor(`${title} Ли Бардуго`).length > 0);
    expect(asked()).toEqual(["Два", "Три", "Четыре"]);

    fireEvent.click(screen.getByRole("button", { name: "Another series" }));
    await act(async () => release());
    await act(async () => {});
    expect(asked()).toEqual(["Два", "Три", "Четыре"]);
    expect(signalOf("Два Ли Бардуго")?.aborted).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Yes, this series" }));
    await waitFor(() => expect(asked()).toEqual(titles));
    await act(async () => {});
    for (const title of titles) expect(searchedFor(`${title} Ли Бардуго`)).toHaveLength(1);
  });

  it("uses a cover search still running when the reader goes back and picks the book again", async () => {
    let release: (value?: unknown) => void = () => {};
    const held = new Promise((resolve) => {
      release = resolve;
    });
    world.covers = {
      "Продажное королевство Ли Бардуго": { body: { results: [CROOKED] }, wait: held },
    };
    show();
    await searchAndPick();
    await waitFor(() => expect(searchedFor("Продажное королевство Ли Бардуго")).toHaveLength(1));

    fireEvent.click(screen.getByRole("button", { name: "Back to search" }));
    const row = (await screen.findByText("Шестерка воронов")).closest("li")!;
    fireEvent.click(within(row).getByRole("button", { name: "Have" }));
    const second = (await screen.findByRole("group", { name: "Продажное королевство" })).closest(
      "li",
    )!;
    await act(async () => release());

    await waitFor(() =>
      expect(second.querySelector("img")).toHaveAttribute(
        "src",
        "https://books.google.com/crooked",
      ),
    );
    expect(searchedFor("Продажное королевство Ли Бардуго")).toHaveLength(1);
  });

  it("cancels the cover searches still running when the window closes", async () => {
    const held = new Promise(() => {});
    world.covers = holdAll(["Продажное королевство", "Третья книга"], held);
    const { unmount } = show();
    await searchAndPick();
    await waitFor(() => expect(searchedFor("Третья книга Ли Бардуго")).toHaveLength(1));
    expect(signalOf("Третья книга Ли Бардуго")?.aborted).toBe(false);

    unmount();

    expect(signalOf("Продажное королевство Ли Бардуго")?.aborted).toBe(true);
    expect(signalOf("Третья книга Ли Бардуго")?.aborted).toBe(true);
  });

  it("shows the Powered by Google mark beside the other books once a cover from Google is shown", async () => {
    world.covers = { "Продажное королевство Ли Бардуго": { body: { results: [CROOKED] } } };
    show();
    await searchAndPick();
    const others = await screen.findByRole("region", {
      name: "Other books of the series · mark what you have",
    });

    expect(await within(others).findByRole("img", { name: "Powered by Google" })).toHaveAttribute(
      "src",
      "/powered-by-google.png",
    );
  });

  it("shows no Google mark beside the other books when no cover was found", async () => {
    show();
    await searchAndPick();
    const others = await screen.findByRole("region", {
      name: "Other books of the series · mark what you have",
    });
    await waitFor(() => expect(searchedFor("Третья книга Ли Бардуго")).toHaveLength(1));
    await act(async () => {});

    expect(within(others).queryByRole("img", { name: "Powered by Google" })).toBeNull();
  });

  it("does not search again for covers it found when the reader goes back and picks the book again", async () => {
    world.covers = { "Продажное королевство Ли Бардуго": { body: { results: [CROOKED] } } };
    show();
    await searchAndPick();
    await waitFor(() => expect(searchedFor("Продажное королевство Ли Бардуго")).toHaveLength(1));
    await waitFor(() => expect(searchedFor("Третья книга Ли Бардуго")).toHaveLength(1));

    fireEvent.click(screen.getByRole("button", { name: "Back to search" }));
    const row = (await screen.findByText("Шестерка воронов")).closest("li")!;
    fireEvent.click(within(row).getByRole("button", { name: "Have" }));
    const second = (await screen.findByRole("group", { name: "Продажное королевство" })).closest(
      "li",
    )!;

    expect(second.querySelector("img")).toHaveAttribute("src", "https://books.google.com/crooked");
    expect(searchedFor("Продажное королевство Ли Бардуго")).toHaveLength(1);
    expect(searchedFor("Третья книга Ли Бардуго")).toHaveLength(1);
  });
});

const STANDALONE = { body: { result: "standalone", confidence: "high", sources: [] } };

describe("where the window goes after adding", () => {
  it("opens Standalone books of the wishlist for a wanted standalone book, without reading the wishlist", async () => {
    world.lookup = STANDALONE;
    show();
    await searchAndPick("шестерка", "Want");
    fireEvent.click(await screen.findByRole("button", { name: "Add" }));

    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith("/wishlist?section=standalone"),
    );
    expect(sent("GET", "/api/wishlist")).toHaveLength(0);
  });

  it("opens the library for a standalone book marked Have", async () => {
    world.lookup = STANDALONE;
    show();
    await searchAndPick("шестерка", "Have");
    fireEvent.click(await screen.findByRole("button", { name: "Add" }));

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/library"));
  });

  it("opens the page of a new series made of wanted books", async () => {
    world.lookup = { body: { result: "unknown" } };
    show();
    await searchAndPick("шестерка", "Want");
    fireEvent.click(await screen.findByRole("radio", { name: /New series/ }));
    fireEvent.change(screen.getByRole("textbox", { name: "Series name" }), {
      target: { value: "Гришаверс" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/series/new-series"));
    expect(sent("GET", "/api/wishlist")).toHaveLength(0);
  });

  it("opens the series page for wanted books of a series the reader has started", async () => {
    world.series = [series({ id: "own", title: "Шестерка воронов", author: "Ли Бардуго" })];
    world.books = [
      book({ id: "mine", title: "Продажное королевство", seriesId: "own", seriesNumber: 2 }),
    ];
    show();
    await searchAndPick("шестерка", "Want");
    fireEvent.click(await screen.findByRole("button", { name: /^Add/ }));

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/series/own"));
    expect(sent("POST", "/api/books").map((call) => (call.body as Book).ownership)).toEqual([
      "wanted",
      "wanted",
    ]);
  });

  it("opens the series page when one of the books added is Have", async () => {
    world.series = [series({ id: "own", title: "Шестерка воронов", author: "Ли Бардуго" })];
    show();
    await searchAndPick("шестерка", "Have");
    fireEvent.click(await screen.findByRole("button", { name: /^Add/ }));

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/series/own"));
  });

  it("slides away first, then goes to where the books landed and offers Undo", async () => {
    const animations = pretendAnimations();
    world.lookup = STANDALONE;
    show();
    await searchAndPick("шестерка", "Want");
    const dialog = screen.getByRole("dialog");
    fireEvent.click(await screen.findByRole("button", { name: "Add" }));

    await waitFor(() => expect(dialog.className).toContain("animate-pop-out"));
    expect(router.replace).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Undo" })).not.toBeInTheDocument();
    finishAnimation(dialog);

    expect(router.replace).toHaveBeenCalledWith("/wishlist?section=standalone");
    expect(dialog.className).toContain("animate-pop-out");
    expect(await screen.findByRole("button", { name: "Undo" })).toBeInTheDocument();
    animations.mockRestore();
  });

  it("goes back from the wishlist section on Undo", async () => {
    world.lookup = STANDALONE;
    show();
    await searchAndPick("шестерка", "Want");
    fireEvent.click(await screen.findByRole("button", { name: "Add" }));
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith("/wishlist?section=standalone"),
    );
    window.history.replaceState({}, "", "/wishlist?section=standalone");

    fireEvent.click(await screen.findByRole("button", { name: "Undo" }));

    await waitFor(() => expect(router.back).toHaveBeenCalledOnce());
    expect(sent("DELETE", "/api/books/new-book-1")).toHaveLength(1);
  });

  it("returns to the library from the wishlist section on Undo after a direct visit to /add", async () => {
    world.lookup = STANDALONE;
    show("library");
    await searchAndPick("шестерка", "Want");
    fireEvent.click(await screen.findByRole("button", { name: "Add" }));
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith("/wishlist?section=standalone"),
    );
    window.history.replaceState({}, "", "/wishlist?section=standalone");

    fireEvent.click(await screen.findByRole("button", { name: "Undo" }));

    await waitFor(() => expect(router.replace).toHaveBeenLastCalledWith("/library"));
    expect(router.back).not.toHaveBeenCalled();
  });
});

describe("the series name in front of a picked title", () => {
  it("saves the title without the series name and number marker when the book goes into a new series", async () => {
    world.lookup = { body: { ...SIX, number: 2 } };
    show();
    await pickTitled("Шестерка воронов. Книга 2. Продажное королевство");

    fireEvent.click(await screen.findByRole("button", { name: "Add 2 books" }));

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/series/new-series"));
    expect(sent("POST", "/api/books")[0].body).toMatchObject({
      title: "Продажное королевство",
      seriesNumber: 2,
      seriesId: "new-series",
    });
  });

  it("saves the title without the series name when the book goes into the reader's own series", async () => {
    world.series = [series({ id: "own", title: "Шестерка воронов", author: "Ли Бардуго" })];
    world.lookup = { body: { ...SIX, number: 2 } };
    show();
    await pickTitled("ШЕСТЁРКА ВОРОНОВ: Продажное королевство");

    fireEvent.click(await screen.findByRole("button", { name: "Add 2 books" }));

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/series/own"));
    expect(sent("POST", "/api/books")[0].body).toMatchObject({
      title: "Продажное королевство",
      seriesId: "own",
    });
  });

  it("keeps the whole title of a book saved without a series", async () => {
    world.lookup = { body: { result: "standalone", confidence: "medium", sources: [] } };
    show();
    await pickTitled("Шестерка воронов. Продажное королевство");

    fireEvent.click(await screen.findByRole("button", { name: "Add" }));

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/library"));
    expect(sent("POST", "/api/books")[0].body).toMatchObject({
      title: "Шестерка воронов. Продажное королевство",
    });
  });

  it("saves the title without the series name when the book goes into a series slot", async () => {
    world.series = [series({ id: "s1", title: "Корни хаоса", totalBooks: 5 })];
    route.params = new URLSearchParams("series=s1&number=4");
    show();
    await pickTitled("Корни хаоса — Том IV — Пламя", "Саманта Шеннон");

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/series/s1"));
    expect(sent("POST", "/api/books")[0].body).toMatchObject({
      title: "Пламя",
      seriesId: "s1",
      seriesNumber: 4,
    });
  });
  it("saves a title that is just the series name with its subtitle, so the books of the series differ", async () => {
    world.covers = {
      найти: {
        body: {
          results: [
            {
              volumeId: "vol-dark-2",
              title: "Тёмная империя",
              subtitle: "Книга вторая",
              authors: ["Елена Звёздная"],
            },
          ],
        },
      },
    };
    world.lookup = (body) => ({
      body: {
        ...SIX,
        series: {
          name: "Тёмная империя",
          status: "complete",
          books: [
            { number: 1, title: "Тёмная империя. Книга первая", released: true },
            { number: 2, title: "Тёмная империя. Книга вторая", released: true },
            { number: 3, title: "Тёмная империя. Книга третья", released: true },
          ],
        },
        ...((body as { subtitle?: string }).subtitle === "Книга вторая"
          ? { number: 2 }
          : { number: undefined }),
      },
    });
    show();
    const box = await screen.findByRole("searchbox", { name: "Search Google Books" });
    fireEvent.change(box, { target: { value: "найти" } });
    const row = (await screen.findByText("Тёмная империя")).closest("li")!;
    fireEvent.click(within(row).getByRole("button", { name: "Have" }));
    const others = await screen.findByRole("region", {
      name: "Other books of the series · mark what you have",
    });
    for (const title of ["Тёмная империя. Книга первая", "Тёмная империя. Книга третья"]) {
      fireEvent.click(
        within(within(others).getByRole("group", { name: title })).getByRole("button", {
          name: "Have",
        }),
      );
    }

    fireEvent.click(screen.getByRole("button", { name: "Add 3 books" }));

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/series/new-series"));
    expect(sent("POST", "/api/books").map((call) => (call.body as Book).title)).toEqual([
      "Тёмная империя. Книга вторая",
      "Тёмная империя. Книга первая",
      "Тёмная империя. Книга третья",
    ]);
    expect(sent("POST", "/api/series/lookup")[0].body).toEqual({
      title: "Тёмная империя",
      subtitle: "Книга вторая",
      authors: ["Елена Звёздная"],
      googleVolumeId: "vol-dark-2",
    });
    expect(sent("POST", "/api/books")[0].body).toMatchObject({ seriesNumber: 2 });
    expect(sent("POST", "/api/books")[0].body).not.toHaveProperty("subtitle");
  });

  it("keeps the whole title of the picked book when the cut one would repeat another book of the series", async () => {
    show();
    await pickTitled("Шестерка воронов: Продажное королевство");
    const others = await screen.findByRole("region", {
      name: "Other books of the series · mark what you have",
    });
    fireEvent.click(
      within(within(others).getByRole("group", { name: "Продажное королевство" })).getByRole(
        "button",
        { name: "Want" },
      ),
    );

    fireEvent.click(screen.getByRole("button", { name: "Add 3 books" }));

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/series/new-series"));
    expect(sent("POST", "/api/books").map((call) => (call.body as Book).title)).toEqual([
      "Шестерка воронов: Продажное королевство",
      "Продажное королевство",
      "Третья книга",
    ]);
  });

  it("keeps a title typed by hand as it was typed when the book goes into a series", async () => {
    world.series = [series({ id: "s1", title: "Корни хаоса", totalBooks: 5 })];
    route.params = new URLSearchParams("series=s1&number=4");
    show();

    fireEvent.click(await screen.findByRole("button", { name: "+ manually" }));
    const form = screen.getByRole("form", { name: "Add a book by hand" });
    fireEvent.change(within(form).getByRole("textbox", { name: "Title" }), {
      target: { value: "Корни хаоса. Пламя" },
    });
    fireEvent.change(within(form).getByRole("textbox", { name: "Author" }), {
      target: { value: "Саманта Шеннон" },
    });
    fireEvent.click(within(form).getByRole("button", { name: "Have" }));

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/series/s1"));
    expect(sent("POST", "/api/books")[0].body).toEqual({
      title: "Корни хаоса. Пламя",
      author: "Саманта Шеннон",
      ownership: "owned",
      seriesNumber: 4,
      seriesId: "s1",
    });
  });
});

describe("the window opened from a series slot", () => {
  beforeEach(() => {
    world.series = [
      series({
        id: "s1",
        title: "Корни хаоса",
        totalBooks: 5,
        expected: [{ number: 5, expectedYear: 2027, source: "ai" }],
      }),
    ];
    world.books = [
      book({ id: "b1", seriesId: "s1", seriesNumber: 1 }),
      book({ id: "b2", seriesId: "s1", seriesNumber: 2 }),
    ];
    route.params = new URLSearchParams("series=s1&number=4");
  });

  it("lists the missing numbers and records Wait for release in the series", async () => {
    show();

    expect(await screen.findByRole("heading", { name: "Add to series" })).toBeInTheDocument();
    expect(screen.getByText("In series: Корни хаоса · #4")).toBeInTheDocument();
    const missing = screen.getByRole("region", { name: "Not in your library" });
    expect(
      within(missing)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual([
      expect.stringContaining("#3"),
      expect.stringContaining("#4"),
      expect.stringContaining("#5"),
    ]);
    const fifth = within(missing).getByText("#5").closest("li")!;
    expect(within(fifth).getByText("Корни хаоса · announced, 2027")).toBeInTheDocument();
    expect(within(fifth).queryByRole("button")).not.toBeInTheDocument();

    const third = within(missing).getByText("#3").closest("li")!;
    fireEvent.click(within(third).getByRole("button", { name: "Wait for release" }));

    await waitFor(() =>
      expect(sent("PATCH", "/api/series/s1")[0]?.body).toEqual({
        expected: [
          { number: 5, expectedYear: 2027, source: "ai" },
          { number: 3, source: "manual" },
        ],
      }),
    );
    expect(await within(third).findByText("Корни хаоса · waiting for release")).toBeInTheDocument();
    expect(screen.getByText("Out but not in search?")).toBeInTheDocument();
  });

  it("puts a picked book straight into the slot, without a lookup", async () => {
    show();
    await searchAndPick();

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/series/s1"));
    expect(sent("POST", "/api/series/lookup")).toHaveLength(0);
    expect(sent("POST", "/api/books")[0].body).toMatchObject({
      seriesId: "s1",
      seriesNumber: 4,
      ownership: "owned",
    });
    expect(await screen.findByText("Added 1 book to “Корни хаоса”")).toBeInTheDocument();
  });

  it("without a number, puts a picked book into the first missing number", async () => {
    world.books = [
      book({ id: "b1", seriesId: "s1", seriesNumber: 1 }),
      book({ id: "b3", seriesId: "s1", seriesNumber: 3 }),
    ];
    route.params = new URLSearchParams("series=s1");
    show();

    expect(await screen.findByText("In series: Корни хаоса · #2")).toBeInTheDocument();
    await searchAndPick();

    await waitFor(() => expect(sent("POST", "/api/books")).toHaveLength(1));
    expect(sent("POST", "/api/series/lookup")).toHaveLength(0);
    expect(sent("POST", "/api/books")[0].body).toMatchObject({ seriesId: "s1", seriesNumber: 2 });
  });

  it("without a number and with nothing missing, puts a picked book after the last one", async () => {
    world.series = [
      series({ id: "s1", title: "Корни хаоса", totalBooks: undefined, expected: [] }),
    ];
    route.params = new URLSearchParams("series=s1");
    show();

    expect(await screen.findByText("In series: Корни хаоса · #3")).toBeInTheDocument();
    await searchAndPick();

    await waitFor(() => expect(sent("POST", "/api/books")).toHaveLength(1));
    expect(sent("POST", "/api/books")[0].body).toMatchObject({ seriesId: "s1", seriesNumber: 3 });
  });

  it("without a number, puts a picked book after the last whole number, not after a novella", async () => {
    world.series = [
      series({ id: "s1", title: "Корни хаоса", totalBooks: undefined, expected: [] }),
    ];
    world.books = [
      book({ id: "b1", seriesId: "s1", seriesNumber: 1 }),
      book({ id: "b2", seriesId: "s1", seriesNumber: 2 }),
      book({ id: "b25", seriesId: "s1", seriesNumber: 2.5 }),
    ];
    route.params = new URLSearchParams("series=s1");
    show();

    expect(await screen.findByText("In series: Корни хаоса · #3")).toBeInTheDocument();
    await searchAndPick();

    await waitFor(() => expect(sent("POST", "/api/books")).toHaveLength(1));
    expect(sent("POST", "/api/books")[0].body).toMatchObject({ seriesId: "s1", seriesNumber: 3 });
  });

  it("returns to the plain search when the series chip is removed", async () => {
    show();

    fireEvent.click(await screen.findByRole("button", { name: "Search all books" }));

    expect(screen.getByRole("heading", { name: "Add a book" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Not in your library" })).not.toBeInTheDocument();
  });
});

describe("a book already on the shelf", () => {
  it("names a shelf book with the same title and author under a result of another edition, and still offers Have and Want", async () => {
    const mine = book({
      id: "mine",
      title: "Шестёрка воронов",
      author: "Ли Бардуго",
      googleVolumeId: "vol-paper",
    });
    world.books = [mine];
    show();
    const box = await screen.findByRole("searchbox", { name: "Search Google Books" });
    fireEvent.change(box, { target: { value: "шестерка" } });

    const row = (await screen.findByText("Шестерка воронов")).closest("li")!;
    expect(within(row).getByText(/Your library already has/)).toBeInTheDocument();
    expect(within(row).getByRole("link", { name: "“Шестёрка воронов”" })).toHaveAttribute(
      "href",
      "/books/mine",
    );
    expect(within(row).getByRole("button", { name: "Have" })).toBeEnabled();
    expect(within(row).getByRole("button", { name: "Want" })).toBeEnabled();
    const other = screen.getByText("Другая книга").closest("li")!;
    expect(within(other).queryByRole("link", { name: /“/ })).not.toBeInTheDocument();
  });

  it("says the wishlist has it when the matching shelf book is wanted", async () => {
    world.books = [
      book({ id: "wish", title: "Шестерка воронов", author: "Ли Бардуго", ownership: "wanted" }),
    ];
    show();
    const box = await screen.findByRole("searchbox", { name: "Search Google Books" });
    fireEvent.change(box, { target: { value: "шестерка" } });

    const row = (await screen.findByText("Шестерка воронов")).closest("li")!;
    expect(within(row).getByText(/Your wishlist already has/)).toBeInTheDocument();
    expect(within(row).getByRole("link", { name: "“Шестерка воронов”" })).toHaveAttribute(
      "href",
      "/books/wish",
    );
  });

  it("notes a hand-typed book already on the shelf once both fields are filled, and still adds it", async () => {
    world.books = [book({ id: "savage", title: "Дикарь", author: "Марина Суржевская" })];
    world.lookup = { body: { result: "unknown" } };
    show();

    fireEvent.click(await screen.findByRole("button", { name: "+ manually" }));
    const form = screen.getByRole("form", { name: "Add a book by hand" });
    const note = within(form).getByRole("status");
    fireEvent.change(within(form).getByRole("textbox", { name: "Title" }), {
      target: { value: "дикарь" },
    });
    expect(note).toBeEmptyDOMElement();
    fireEvent.change(within(form).getByRole("textbox", { name: "Author" }), {
      target: { value: "Суржевская" },
    });

    expect(note).toHaveTextContent("Your library already has “Дикарь”");
    expect(within(note).getByRole("link", { name: "“Дикарь”" })).toHaveAttribute(
      "href",
      "/books/savage",
    );
    fireEvent.click(within(form).getByRole("button", { name: "Have" }));
    expect(await screen.findByText("No series found for this book.")).toBeInTheDocument();
  });

  it("marks a book of the found series that is on the shelf outside the series, and neither offers, adds, covers nor expects it", async () => {
    world.books = [
      book({ id: "crooked", title: "Продажное королевство", author: "Ли Бардуго" }),
      book({
        id: "third",
        title: "Третья книга",
        author: "Ли Бардуго",
        ownership: "wanted",
        seriesId: "elsewhere",
        seriesNumber: 7,
      }),
    ];
    world.series = [series({ id: "elsewhere", title: "Гришаверс" })];
    show();
    await searchAndPick();

    const others = await screen.findByRole("region", {
      name: "Other books of the series · mark what you have",
    });
    const second = within(others).getByText("Продажное королевство").closest("li")!;
    expect(within(second).getByRole("link", { name: "In your library" })).toHaveAttribute(
      "href",
      "/books/crooked",
    );
    expect(within(second).queryByRole("button", { name: "Have" })).not.toBeInTheDocument();
    const third = within(others).getByText("Третья книга").closest("li")!;
    expect(within(third).getByRole("link", { name: "In your wishlist" })).toHaveAttribute(
      "href",
      "/books/third",
    );

    fireEvent.click(screen.getByRole("button", { name: "Add" }));

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/series/new-series"));
    expect(sent("POST", "/api/books")).toHaveLength(1);
    expect(sent("POST", "/api/series")[0].body).not.toHaveProperty("expected");
    expect(searchedFor("Продажное королевство Ли Бардуго")).toHaveLength(0);
    expect(searchedFor("Третья книга Ли Бардуго")).toHaveLength(0);
  });

  it("keeps Have and Want for a book of the found series matched only through another script, names the shelf book, and adds it when marked", async () => {
    world.books = [book({ id: "latin", title: "Продажное королевство", author: "Leigh Bardugo" })];
    show();
    await searchAndPick();

    const others = await screen.findByRole("region", {
      name: "Other books of the series · mark what you have",
    });
    const second = within(others).getByText("Продажное королевство").closest("li")!;
    expect(within(second).getByText(/Your library already has/)).toBeInTheDocument();
    expect(within(second).getByRole("link", { name: "“Продажное королевство”" })).toHaveAttribute(
      "href",
      "/books/latin",
    );
    const choice = within(second).getByRole("group", { name: "Продажное королевство" });
    fireEvent.click(within(choice).getByRole("button", { name: "Have" }));
    fireEvent.click(screen.getByRole("button", { name: "Add 3 books" }));

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/series/new-series"));
    expect(
      sent("POST", "/api/books").map((call) => (call.body as { title: string }).title),
    ).toContain("Продажное королевство");
  });

  it("keeps Have and Want when only a first name agrees with the shelf book's author", async () => {
    world.books = [book({ id: "maria", title: "Продажное королевство", author: "Иванова Мария" })];
    show();
    await pickTitled("Шестерка воронов", "Мария Петрова");

    const others = await screen.findByRole("region", {
      name: "Other books of the series · mark what you have",
    });
    const second = within(others).getByText("Продажное королевство").closest("li")!;
    expect(
      within(second).getByRole("link", { name: "“Продажное королевство”" }),
    ).toBeInTheDocument();
    expect(
      within(second).getByRole("group", { name: "Продажное королевство" }),
    ).toBeInTheDocument();
    expect(within(second).queryByRole("link", { name: "In your library" })).not.toBeInTheDocument();
  });

  it("slides the window away before opening the shelf book a note links to", async () => {
    const animations = pretendAnimations();
    world.books = [book({ id: "mine", title: "Шестёрка воронов", author: "Ли Бардуго" })];
    show();
    const dialog = await screen.findByRole("dialog");
    const box = await screen.findByRole("searchbox", { name: "Search Google Books" });
    fireEvent.change(box, { target: { value: "шестерка" } });
    const row = (await screen.findByText("Шестерка воронов")).closest("li")!;

    const link = within(row).getByRole("link", { name: "“Шестёрка воронов”" });
    fireEvent.click(link, { ctrlKey: true });
    expect(dialog.className).not.toContain("animate-pop-out");
    fireEvent.click(link);

    await waitFor(() => expect(dialog.className).toContain("animate-pop-out"));
    expect(router.push).not.toHaveBeenCalled();
    finishAnimation(dialog);
    expect(router.push).toHaveBeenCalledWith("/books/mine");
    animations.mockRestore();
  });

  it("leaves a shelf link inert while the window is saving", async () => {
    let finish: (value?: unknown) => void = () => {};
    world.books = [book({ id: "crooked", title: "Продажное королевство", author: "Ли Бардуго" })];
    show();
    await searchAndPick();
    const second = (await screen.findByText("Продажное королевство")).closest("li")!;
    expect(within(second).getByRole("link", { name: "In your library" })).toBeInTheDocument();
    const holding = new Promise((resolve) => {
      finish = resolve;
    });
    const fetchNow = globalThis.fetch;
    vi.stubGlobal("fetch", async (...args: Parameters<typeof fetch>) => {
      const [url, init] = args;
      if (String(url).endsWith("/api/series") && init?.method === "POST") await holding;
      return fetchNow(...args);
    });

    fireEvent.click(screen.getByRole("button", { name: "Add 2 books" }));

    expect(await screen.findByRole("button", { name: "Adding…" })).toBeDisabled();
    expect(within(second).queryByRole("link")).not.toBeInTheDocument();
    expect(within(second).getByText("In your library")).toBeInTheDocument();
    await act(async () => finish());
  });
});

describe("the window in other languages", () => {
  it("speaks Russian on the series card and counts the books", async () => {
    act(() => setLocale("ru"));
    show();

    fireEvent.change(await screen.findByRole("searchbox", { name: "Поиск в Google Книгах" }), {
      target: { value: "шестерка" },
    });
    const row = (await screen.findByText("Шестерка воронов")).closest("li")!;
    fireEvent.click(within(row).getByRole("button", { name: "Есть" }));

    expect(await screen.findByText("Это #1 в серии")).toBeInTheDocument();
    expect(screen.getByText("Ли Бардуго · 3 книги · завершена")).toBeInTheDocument();
    const others = screen.getByRole("region", {
      name: "Остальные книги серии · отметьте, что есть",
    });
    fireEvent.click(
      within(within(others).getByText("Продажное королевство").closest("li")!).getByRole("button", {
        name: "Хочу",
      }),
    );
    expect(screen.getByRole("button", { name: "Добавить 3 книги" })).toBeInTheDocument();
    const third = within(others).getByRole("group", { name: "Третья книга" });
    expect(within(third).getByRole("button", { name: "Хочу" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(within(others).getByText("анонс, 2027")).toBeInTheDocument();
  });

  it("speaks Ukrainian on the series card, says книжка and counts the books", async () => {
    act(() => setLocale("uk"));
    show();

    fireEvent.change(await screen.findByRole("searchbox", { name: "Пошук у Google Книгах" }), {
      target: { value: "шестерка" },
    });
    const row = (await screen.findByText("Шестерка воронов")).closest("li")!;
    fireEvent.click(within(row).getByRole("button", { name: "Є" }));

    expect(await screen.findByText("Це #1 у серії")).toBeInTheDocument();
    expect(screen.getByText("Ли Бардуго · 3 книжки · завершена")).toBeInTheDocument();
    const others = screen.getByRole("region", { name: "Інші книжки серії · позначте, що є" });
    fireEvent.click(
      within(within(others).getByText("Продажное королевство").closest("li")!).getByRole("button", {
        name: "Хочу",
      }),
    );
    expect(screen.getByRole("button", { name: "Додати 3 книжки" })).toBeInTheDocument();
  });

  it("says in Russian where a listed book is out and what the answer was found as", async () => {
    act(() => setLocale("ru"));
    world.lookup = { body: { ...seriesOutIn(), foundAs: FOUND_AS } };
    show();

    fireEvent.change(await screen.findByRole("searchbox", { name: "Поиск в Google Книгах" }), {
      target: { value: "шестерка" },
    });
    const row = (await screen.findByText("Шестерка воронов")).closest("li")!;
    fireEvent.click(within(row).getByRole("button", { name: "Есть" }));

    expect(await screen.findByText("Нашли как: Six of Crows — Leigh Bardugo")).toBeInTheDocument();
    expect(screen.getByText("только на русском")).toBeInTheDocument();
    expect(screen.getByText("только на украинском")).toBeInTheDocument();
    expect(screen.getByText("пока только в оригинале")).toBeInTheDocument();
  });

  it("says in Ukrainian where a listed book is out and what the answer was found as", async () => {
    act(() => setLocale("uk"));
    world.lookup = { body: { ...seriesOutIn(), foundAs: FOUND_AS } };
    show();

    fireEvent.change(await screen.findByRole("searchbox", { name: "Пошук у Google Книгах" }), {
      target: { value: "шестерка" },
    });
    const row = (await screen.findByText("Шестерка воронов")).closest("li")!;
    fireEvent.click(within(row).getByRole("button", { name: "Є" }));

    expect(await screen.findByText("Знайшли як: Six of Crows — Leigh Bardugo")).toBeInTheDocument();
    expect(screen.getByText("лише російською")).toBeInTheDocument();
    expect(screen.getByText("лише українською")).toBeInTheDocument();
    expect(screen.getByText("поки лише в оригіналі")).toBeInTheDocument();
  });
});
