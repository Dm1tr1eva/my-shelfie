require("dotenv").config({ quiet: true });

const { describe, it, before, after, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");

const app = require("../app");
const { connectTestDb, clearTestDb, disconnectTestDb } = require("./helpers/db");
const { stubGoogleBooks, restoreFetch, googleResponse } = require("./helpers/googleBooks");

const PASSWORD = "secret123";

let server;
let baseUrl;

before(async () => {
  await connectTestDb();
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await disconnectTestDb();
});

beforeEach(async () => {
  await clearTestDb();
});

async function api(path, { method = "GET", body, cookie } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (cookie) headers.Cookie = cookie;

  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  const text = await response.text();
  return {
    status: response.status,
    body: text ? JSON.parse(text) : null,
    setCookie: response.headers.getSetCookie(),
  };
}

async function signIn(email) {
  await api("/api/auth/register", {
    method: "POST",
    body: { email, password: PASSWORD, name: email },
  });

  const login = await api("/api/auth/login", {
    method: "POST",
    body: { email, password: PASSWORD },
  });

  assert.equal(login.status, 200, `login failed for ${email}`);
  return login.setCookie.map((cookie) => cookie.split(";")[0]).join("; ");
}

async function addBook(cookie, overrides = {}) {
  const created = await api("/api/books", {
    method: "POST",
    cookie,
    body: { title: "Дюна", author: "Фрэнк Герберт", ...overrides },
  });

  assert.equal(created.status, 201);
  return created.body;
}

describe("books API", () => {
  it("refuses a request with no session cookie", async () => {
    const response = await api("/api/books");

    assert.equal(response.status, 401);
  });

  it("refuses a request with a tampered session cookie", async () => {
    const response = await api("/api/books", { cookie: "token=not-a-real-jwt" });

    assert.equal(response.status, 401);
  });

  it("returns a DTO, not the raw Mongoose document", async () => {
    const alice = await signIn("alice@example.com");

    const response = await addBook(alice);

    assert.equal(typeof response.id, "string");
    assert.equal(response._id, undefined);
    assert.equal(response.__v, undefined);
  });

  it("rejects a book with no title or author", async () => {
    const alice = await signIn("alice@example.com");

    const response = await api("/api/books", {
      method: "POST",
      cookie: alice,
      body: { author: "Фрэнк Герберт" },
    });

    assert.equal(response.status, 400);
  });

  it("rejects an unknown field on create instead of silently storing it", async () => {
    const alice = await signIn("alice@example.com");

    const response = await api("/api/books", {
      method: "POST",
      cookie: alice,
      body: { title: "Дюна", author: "Фрэнк Герберт", userId: "000000000000000000000000" },
    });

    assert.equal(response.status, 400);
  });

  it("lists only the books belonging to the caller", async () => {
    const alice = await signIn("alice@example.com");
    const bob = await signIn("bob@example.com");
    await addBook(alice, { title: "Книга Алисы" });
    await addBook(bob, { title: "Книга Боба" });

    const response = await api("/api/books", { cookie: alice });

    assert.equal(response.status, 200);
    assert.deepEqual(
      response.body.books.map((book) => book.title),
      ["Книга Алисы"],
    );
    assert.equal(response.body.total, 1);
  });

  it("hides another user's book behind a 404 when reading it", async () => {
    const alice = await signIn("alice@example.com");
    const bob = await signIn("bob@example.com");
    const book = await addBook(alice);

    const response = await api(`/api/books/${book.id}`, { cookie: bob });

    assert.equal(response.status, 404);
  });

  it("answers 404 rather than 500 for a malformed book id on read", async () => {
    const alice = await signIn("alice@example.com");

    const response = await api("/api/books/not-an-object-id", { cookie: alice });

    assert.equal(response.status, 404);
  });

  it("hides another user's book behind a 404 when updating it", async () => {
    const alice = await signIn("alice@example.com");
    const bob = await signIn("bob@example.com");
    const book = await addBook(alice);

    const response = await api(`/api/books/${book.id}`, {
      method: "PATCH",
      cookie: bob,
      body: { title: "Присвоено" },
    });

    assert.equal(response.status, 404);

    const stillAlices = await api(`/api/books/${book.id}`, { cookie: alice });
    assert.equal(stillAlices.body.title, "Дюна");
  });

  it("rejects userId in the PATCH body instead of silently dropping it", async () => {
    const alice = await signIn("alice@example.com");
    const book = await addBook(alice);
    const strangerId = "000000000000000000000000";

    const response = await api(`/api/books/${book.id}`, {
      method: "PATCH",
      cookie: alice,
      body: { userId: strangerId, title: "Дюна (ред.)" },
    });

    assert.equal(response.status, 400);

    const stillUnchanged = await api(`/api/books/${book.id}`, { cookie: alice });
    assert.equal(stillUnchanged.body.userId, book.userId);
    assert.equal(stillUnchanged.body.title, "Дюна");
  });

  it("rejects a rating outside the 1-5 range", async () => {
    const alice = await signIn("alice@example.com");
    const book = await addBook(alice);

    const response = await api(`/api/books/${book.id}`, {
      method: "PATCH",
      cookie: alice,
      body: { rating: 9 },
    });

    assert.equal(response.status, 400);
  });

  it("rejects a status outside the allowed set", async () => {
    const alice = await signIn("alice@example.com");
    const book = await addBook(alice);

    const response = await api(`/api/books/${book.id}`, {
      method: "PATCH",
      cookie: alice,
      body: { status: "finished" },
    });

    assert.equal(response.status, 400);
  });

  it("clears an optional field when PATCH sends null", async () => {
    const alice = await signIn("alice@example.com");
    const book = await addBook(alice, { rating: 4, notes: "Good" });

    const response = await api(`/api/books/${book.id}`, {
      method: "PATCH",
      cookie: alice,
      body: { rating: null, notes: null },
    });

    assert.equal(response.status, 200);
    assert.equal(response.body.rating, undefined);
    assert.equal(response.body.notes, undefined);

    const reread = await api(`/api/books/${book.id}`, { cookie: alice });
    assert.equal(reread.body.rating, undefined);
    assert.equal(reread.body.notes, undefined);
  });

  it("clears a date with null instead of turning it into 1970", async () => {
    const alice = await signIn("alice@example.com");
    const book = await addBook(alice, { startedAt: "2026-01-15" });

    const response = await api(`/api/books/${book.id}`, {
      method: "PATCH",
      cookie: alice,
      body: { startedAt: null },
    });

    assert.equal(response.status, 200);
    assert.equal(response.body.startedAt, undefined);
  });

  it("rejects null for a required field", async () => {
    const alice = await signIn("alice@example.com");
    const book = await addBook(alice);

    const response = await api(`/api/books/${book.id}`, {
      method: "PATCH",
      cookie: alice,
      body: { title: null },
    });

    assert.equal(response.status, 400);
  });

  it("rejects an update that carries no updatable field", async () => {
    const alice = await signIn("alice@example.com");
    const book = await addBook(alice);

    const response = await api(`/api/books/${book.id}`, {
      method: "PATCH",
      cookie: alice,
      body: {},
    });

    assert.equal(response.status, 400);
  });

  it("answers 404 rather than 500 for a malformed book id", async () => {
    const alice = await signIn("alice@example.com");

    const response = await api("/api/books/not-an-object-id", {
      method: "PATCH",
      cookie: alice,
      body: { status: "read" },
    });

    assert.equal(response.status, 404);
  });

  it("deletes a book the caller owns", async () => {
    const alice = await signIn("alice@example.com");
    const book = await addBook(alice);

    const response = await api(`/api/books/${book.id}`, {
      method: "DELETE",
      cookie: alice,
    });

    assert.equal(response.status, 204);

    const afterDelete = await api(`/api/books/${book.id}`, { cookie: alice });
    assert.equal(afterDelete.status, 404);
  });

  it("hides another user's book behind a 404 when deleting it, and does not delete it", async () => {
    const alice = await signIn("alice@example.com");
    const bob = await signIn("bob@example.com");
    const book = await addBook(alice);

    const response = await api(`/api/books/${book.id}`, {
      method: "DELETE",
      cookie: bob,
    });

    assert.equal(response.status, 404);

    const stillThere = await api(`/api/books/${book.id}`, { cookie: alice });
    assert.equal(stillThere.status, 200);
  });

  it("answers 404 rather than 500 when deleting a malformed book id", async () => {
    const alice = await signIn("alice@example.com");

    const response = await api("/api/books/not-an-object-id", {
      method: "DELETE",
      cookie: alice,
    });

    assert.equal(response.status, 404);
  });

  it("answers 404 when deleting a book that is already gone", async () => {
    const alice = await signIn("alice@example.com");

    const response = await api("/api/books/000000000000000000000000", {
      method: "DELETE",
      cookie: alice,
    });

    assert.equal(response.status, 404);
  });

  it("keeps the Google volume id a book was added from", async () => {
    const alice = await signIn("alice@example.com");

    const created = await addBook(alice, { googleVolumeId: "WH86DwAAQBAJ" });
    const fetched = await api(`/api/books/${created.id}`, { cookie: alice });

    assert.equal(created.googleVolumeId, "WH86DwAAQBAJ");
    assert.equal(fetched.body.googleVolumeId, "WH86DwAAQBAJ");
  });

  describe("year", () => {
    it("keeps the year a book was added with", async () => {
      const alice = await signIn("alice@example.com");

      const created = await addBook(alice, { year: 1965 });
      const fetched = await api(`/api/books/${created.id}`, { cookie: alice });

      assert.equal(created.year, 1965);
      assert.equal(fetched.body.year, 1965);
    });

    it("leaves the year out of a book added without one", async () => {
      const alice = await signIn("alice@example.com");

      const created = await addBook(alice);

      assert.equal("year" in created, false);
    });

    it("keeps the first and the last year it allows", async () => {
      const alice = await signIn("alice@example.com");

      const first = await addBook(alice, { year: 1000 });
      const last = await addBook(alice, { year: 2100 });

      assert.equal(first.year, 1000);
      assert.equal(last.year, 2100);
    });

    it("refuses a year that is not a whole number from 1000 to 2100 when a book is added", async () => {
      const alice = await signIn("alice@example.com");

      for (const year of [999, 2101, 1965.5, "1965", 0, -1965]) {
        const response = await api("/api/books", {
          method: "POST",
          cookie: alice,
          body: { title: "Дюна", author: "Фрэнк Герберт", year },
        });
        assert.equal(response.status, 400, JSON.stringify(year));
      }

      const list = await api("/api/books", { cookie: alice });
      assert.equal(list.body.books.length, 0);
    });

    it("changes the year, and refuses one out of range without touching the old one", async () => {
      const alice = await signIn("alice@example.com");
      const book = await addBook(alice, { year: 1965 });

      const changed = await api(`/api/books/${book.id}`, {
        method: "PATCH",
        cookie: alice,
        body: { year: 2019 },
      });
      const refused = await api(`/api/books/${book.id}`, {
        method: "PATCH",
        cookie: alice,
        body: { year: 2101 },
      });
      const reread = await api(`/api/books/${book.id}`, { cookie: alice });

      assert.equal(changed.status, 200);
      assert.equal(changed.body.year, 2019);
      assert.equal(refused.status, 400);
      assert.equal(reread.body.year, 2019);
    });

    it("clears the year when PATCH sends null", async () => {
      const alice = await signIn("alice@example.com");
      const book = await addBook(alice, { year: 1965 });

      const response = await api(`/api/books/${book.id}`, {
        method: "PATCH",
        cookie: alice,
        body: { year: null },
      });
      const reread = await api(`/api/books/${book.id}`, { cookie: alice });

      assert.equal(response.status, 200);
      assert.equal("year" in reread.body, false);
    });

    it("refuses null for the year when a book is added", async () => {
      const alice = await signIn("alice@example.com");

      const response = await api("/api/books", {
        method: "POST",
        cookie: alice,
        body: { title: "Дюна", author: "Фрэнк Герберт", year: null },
      });

      assert.equal(response.status, 400);
    });
  });

  describe("cover address", () => {
    const COVER =
      "https://books.google.com/books/content?id=WH86DwAAQBAJ&printsec=frontcover&img=1";
    const UNSAFE_COVERS = ["javascript:alert(1)", "data:image/png;base64,iVBORw0KGgo="];
    const LONG_COVER = `https://example.com/${"a".repeat(2000)}.jpg`;

    it("refuses a cover that is not a web address when a book is added", async () => {
      const alice = await signIn("alice@example.com");

      for (const coverUrl of [...UNSAFE_COVERS, LONG_COVER]) {
        const response = await api("/api/books", {
          method: "POST",
          cookie: alice,
          body: { title: "Дюна", author: "Фрэнк Герберт", coverUrl },
        });
        assert.equal(response.status, 400, coverUrl.slice(0, 40));
      }

      const list = await api("/api/books", { cookie: alice });
      assert.equal(list.body.books.length, 0);
    });

    it("refuses a cover that is not a web address when a book changes, and keeps the old one", async () => {
      const alice = await signIn("alice@example.com");
      const book = await addBook(alice, { coverUrl: COVER });

      for (const coverUrl of [...UNSAFE_COVERS, LONG_COVER]) {
        const response = await api(`/api/books/${book.id}`, {
          method: "PATCH",
          cookie: alice,
          body: { coverUrl },
        });
        assert.equal(response.status, 400, coverUrl.slice(0, 40));
      }

      const reread = await api(`/api/books/${book.id}`, { cookie: alice });
      assert.equal(reread.body.coverUrl, COVER);
    });

    it("refuses a cover on a host that is not a public domain name", async () => {
      const alice = await signIn("alice@example.com");
      const book = await addBook(alice, { coverUrl: COVER });

      for (const coverUrl of ["http://127.0.0.1/x.jpg", "https://localhost/x.jpg"]) {
        const response = await api(`/api/books/${book.id}`, {
          method: "PATCH",
          cookie: alice,
          body: { coverUrl },
        });
        assert.equal(response.status, 400, coverUrl);
      }

      const reread = await api(`/api/books/${book.id}`, { cookie: alice });
      assert.equal(reread.body.coverUrl, COVER);
    });

    it("keeps a cover address of exactly 2,000 characters and refuses one of 2,001", async () => {
      const alice = await signIn("alice@example.com");
      const book = await addBook(alice);
      const base = "https://example.com/";
      const longest = base + "a".repeat(2000 - base.length);

      const kept = await api(`/api/books/${book.id}`, {
        method: "PATCH",
        cookie: alice,
        body: { coverUrl: longest },
      });
      const refused = await api(`/api/books/${book.id}`, {
        method: "PATCH",
        cookie: alice,
        body: { coverUrl: `${longest}a` },
      });

      assert.equal(longest.length, 2000);
      assert.equal(kept.status, 200);
      assert.equal(kept.body.coverUrl, longest);
      assert.equal(refused.status, 400);
    });

    it("keeps an https or http cover address", async () => {
      const alice = await signIn("alice@example.com");
      const book = await addBook(alice, { coverUrl: COVER });

      const response = await api(`/api/books/${book.id}`, {
        method: "PATCH",
        cookie: alice,
        body: { coverUrl: "http://example.com/covers/dune.jpg" },
      });

      assert.equal(book.coverUrl, COVER);
      assert.equal(response.status, 200);
      assert.equal(response.body.coverUrl, "http://example.com/covers/dune.jpg");
    });

    it("clears the cover when PATCH sends null or an empty text", async () => {
      const alice = await signIn("alice@example.com");

      for (const coverUrl of [null, ""]) {
        const book = await addBook(alice, { coverUrl: COVER });

        const response = await api(`/api/books/${book.id}`, {
          method: "PATCH",
          cookie: alice,
          body: { coverUrl },
        });

        assert.equal(response.status, 200, JSON.stringify(coverUrl));
        const reread = await api(`/api/books/${book.id}`, { cookie: alice });
        assert.equal(reread.body.coverUrl, undefined, JSON.stringify(coverUrl));
      }
    });
  });
});

describe("book search API", () => {
  const KEY = "integration-test-key";
  let previousKey;

  beforeEach(() => {
    previousKey = process.env.GOOGLE_BOOKS_API_KEY;
    process.env.GOOGLE_BOOKS_API_KEY = KEY;
  });

  afterEach(() => {
    restoreFetch();
    if (previousKey === undefined) delete process.env.GOOGLE_BOOKS_API_KEY;
    else process.env.GOOGLE_BOOKS_API_KEY = previousKey;
  });

  it("refuses a search with no session cookie", async () => {
    const calls = stubGoogleBooks(() => googleResponse({ items: [] }));

    const response = await api("/api/books/search?q=dracula");

    assert.equal(response.status, 401);
    assert.equal(calls.length, 0);
  });

  it("rejects a missing or too short search text without calling Google", async () => {
    const alice = await signIn("alice@example.com");
    const calls = stubGoogleBooks(() => googleResponse({ items: [] }));

    const missing = await api("/api/books/search", { cookie: alice });
    const short = await api("/api/books/search?q=ab", { cookie: alice });

    assert.equal(missing.status, 400);
    assert.equal(short.status, 400);
    assert.equal(calls.length, 0);
  });

  it("answers with the results instead of treating search as a book id", async () => {
    const alice = await signIn("alice@example.com");
    stubGoogleBooks(() =>
      googleResponse({
        items: [{ id: "vol1", volumeInfo: { title: "Dracula", authors: ["Bram Stoker"] } }],
      }),
    );

    const response = await api("/api/books/search?q=dracula", { cookie: alice });

    assert.equal(response.status, 200);
    assert.deepEqual(response.body, {
      results: [{ volumeId: "vol1", title: "Dracula", authors: ["Bram Stoker"] }],
    });
  });

  it("passes the page start to Google and reports where the next page begins", async () => {
    const alice = await signIn("alice@example.com");
    const items = Array.from({ length: 10 }, (_, index) => ({
      id: `vol${index}`,
      volumeInfo: { title: `Book ${index}` },
    }));
    const calls = stubGoogleBooks(() => googleResponse({ items }));

    const response = await api("/api/books/search?q=dracula&startIndex=10", { cookie: alice });

    assert.equal(response.status, 200);
    assert.equal(calls[0].searchParams.get("startIndex"), "10");
    assert.equal(response.body.nextStartIndex, 20);
    assert.equal(response.body.results.length, 10);
  });

  it("rejects a page start that is not a whole number from 0 to 40 without calling Google", async () => {
    const alice = await signIn("alice@example.com");
    const calls = stubGoogleBooks(() => googleResponse({ items: [] }));

    for (const bad of ["-1", "abc", "1.5", "41"]) {
      const response = await api(`/api/books/search?q=dracula&startIndex=${bad}`, {
        cookie: alice,
      });
      assert.equal(response.status, 400, `startIndex=${bad}`);
    }
    assert.equal(calls.length, 0);
  });

  it("never lets the API key reach the response", async () => {
    const alice = await signIn("alice@example.com");
    stubGoogleBooks(() => googleResponse({ items: [] }));

    const response = await api("/api/books/search?q=dracula", { cookie: alice });

    assert.equal(response.status, 200);
    assert.ok(!JSON.stringify(response).includes(KEY));
  });

  it("answers 502 when Google fails, without exposing its message", async () => {
    const alice = await signIn("alice@example.com");
    stubGoogleBooks(() => googleResponse({ error: { message: "API key not valid" } }, 403));

    const response = await api("/api/books/search?q=dracula", { cookie: alice });

    assert.equal(response.status, 502);
    assert.deepEqual(response.body, { error: "Book search is unavailable right now" });
  });
});
