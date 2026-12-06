require("dotenv").config({ quiet: true });

const { describe, it, beforeEach, afterEach, mock } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const annotationDraftProvider = require("../services/annotationDraft/provider");
const { AnnotationDraftUnavailableError } = require("../services/annotationDraft/anthropicAdapter");
const seriesLookupProvider = require("../services/seriesLookup/provider");
const annotationDraftUsageRepository = require("../repositories/annotationDraftUsageRepository");
const AnnotationDraftUsage = require("../models/annotationDraftUsage");
const SeriesLookupUsage = require("../models/seriesLookupUsage");
const { useTestApp } = require("./helpers/app");
const { SOURCE, OTHER_SOURCE, FOUND_AS, DRAFT } = require("./helpers/annotationDraft");

const { api, signIn, userIdOf, addBook } = useTestApp();

const SIX = { title: "Шестерка воронов", authors: ["Ли Бардуго"], locale: "ru" };
const OWN_TROPE = "Невозможное ограбление";
const USAGE = { requests: 1, inputTokens: 1000, outputTokens: 200, searches: 2 };

let calls;
const saved = {};

function draftWith(draft) {
  return async (query) => {
    calls.push(query);
    return { draft, reason: draft ? null : "not_found", usage: USAGE };
  };
}

function modelDrafts(draft) {
  mock.method(annotationDraftProvider, "draftAnnotation", draftWith(draft));
}

function draftFor(cookie, body) {
  return api("/api/annotations/draft", { method: "POST", cookie, body });
}

beforeEach(() => {
  calls = [];
  for (const name of [
    "ANNOTATION_DRAFT_DAILY_LIMIT",
    "SERIES_LOOKUP_DAILY_LIMIT",
    "SERIES_LOOKUP_MODEL",
    "ANTHROPIC_API_KEY",
  ]) {
    saved[name] = process.env[name];
    delete process.env[name];
  }
  process.env.ANTHROPIC_API_KEY = "sk-ant-test-key";
  mock.method(console, "log", () => {});
  mock.method(annotationDraftProvider, "draftAnnotation", async () => {
    throw new Error("A test called the model without saying what it answers");
  });
});

afterEach(() => {
  mock.restoreAll();
  for (const [name, value] of Object.entries(saved)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
});

describe("POST /api/annotations/draft", () => {
  it("answers 401 to a visitor who is not signed in, without calling the model", async () => {
    modelDrafts(DRAFT);

    const response = await draftFor(undefined, SIX);

    assert.equal(response.status, 401);
    assert.equal(calls.length, 0);
  });

  it("returns the text, the book it found and the sources by domain", async () => {
    const cookie = await signIn("reader@example.com");
    modelDrafts(DRAFT);

    const response = await draftFor(cookie, SIX);

    assert.equal(response.status, 200);
    assert.deepEqual(response.body, {
      result: "draft",
      text: DRAFT.text,
      foundAs: FOUND_AS,
      sources: [
        { url: SOURCE, domain: "en.wikipedia.org" },
        { url: OTHER_SOURCE, domain: "goodreads.com" },
      ],
    });
    assert.deepEqual(calls, [{ ...SIX, subject: "book", fields: ["annotation"] }]);
  });

  it("passes the fields asked for and the interface language on", async () => {
    const cookie = await signIn("reader@example.com");
    modelDrafts(DRAFT);

    await draftFor(cookie, { ...SIX, locale: "uk", fields: ["genres", "tropes", "annotation"] });

    assert.deepEqual(calls, [
      { ...SIX, locale: "uk", subject: "book", fields: ["genres", "tropes", "annotation"] },
    ]);
  });

  it("returns the genres and tropes found with the text", async () => {
    const cookie = await signIn("reader@example.com");
    modelDrafts({ ...DRAFT, genres: ["Fantasy", "Young adult"], tropes: ["Ограбление"] });

    const response = await draftFor(cookie, { ...SIX, fields: ["genres", "tropes", "annotation"] });

    assert.equal(response.status, 200);
    assert.deepEqual(response.body.genres, ["Fantasy", "Young adult"]);
    assert.deepEqual(response.body.tropes, ["Ограбление"]);
    assert.equal(response.body.text, DRAFT.text);
  });

  it("names a found book with nothing to fill, leaving out every empty field", async () => {
    const cookie = await signIn("reader@example.com");
    modelDrafts({ foundAs: FOUND_AS, sources: [SOURCE] });

    const response = await draftFor(cookie, { ...SIX, fields: ["genres", "tropes", "annotation"] });

    assert.equal(response.status, 200);
    assert.deepEqual(response.body, {
      result: "draft",
      foundAs: FOUND_AS,
      sources: [{ url: SOURCE, domain: "en.wikipedia.org" }],
    });
  });

  it("asks about a series when the subject says so", async () => {
    const cookie = await signIn("reader@example.com");
    modelDrafts(DRAFT);

    await draftFor(cookie, {
      title: "Шестерка воронов",
      authors: ["Ли Бардуго"],
      locale: "ru",
      subject: "series",
    });

    assert.deepEqual(calls, [{ ...SIX, subject: "series", fields: ["annotation"] }]);
  });

  it("answers unknown when the model found no such book", async () => {
    const cookie = await signIn("reader@example.com");
    modelDrafts(null);

    const response = await draftFor(cookie, SIX);

    assert.equal(response.status, 200);
    assert.deepEqual(response.body, { result: "unknown" });
  });

  it("asks the model again on every request, as drafts are never cached", async () => {
    const cookie = await signIn("reader@example.com");
    modelDrafts(DRAFT);

    await draftFor(cookie, SIX);
    await draftFor(cookie, SIX);

    assert.equal(calls.length, 2);
  });

  it("never writes to the user's books and keeps no text or tag it wrote", async () => {
    const cookie = await signIn("reader@example.com");
    await addBook(cookie, { title: "Шестерка воронов", author: "Ли Бардуго" });
    const before = (await api("/api/books", { cookie })).body;
    modelDrafts({ ...DRAFT, tropes: [OWN_TROPE] });

    await draftFor(cookie, { ...SIX, fields: ["tropes", "annotation"] });

    assert.deepEqual((await api("/api/books", { cookie })).body, before);
    for (const { name } of await mongoose.connection.db.listCollections().toArray()) {
      const stored = JSON.stringify(await mongoose.connection.db.collection(name).find().toArray());
      assert.ok(!stored.includes(OWN_TROPE), `${name} holds the trope`);
      assert.ok(!stored.includes(DRAFT.text), `${name} holds the draft`);
    }
  });

  it("logs each model call without the title, the text, the user or the key", async () => {
    const cookie = await signIn("reader@example.com");
    const userId = await userIdOf(cookie);
    const log = mock.method(console, "log", () => {});
    modelDrafts({ ...DRAFT, tropes: [OWN_TROPE] });

    await draftFor(cookie, { ...SIX, fields: ["genres", "tropes", "annotation"] });

    const lines = log.mock.calls.filter(
      (call) => call.arguments[0] === "annotation_draft.model_call",
    );
    assert.equal(lines.length, 1);
    assert.deepEqual(JSON.parse(lines[0].arguments[1]), {
      model: "claude-haiku-5-5",
      result: "draft",
      filled: ["annotation", "tropes"],
      ...USAGE,
    });
    const logged = JSON.stringify(lines[0].arguments);
    for (const secret of [
      SIX.title,
      SIX.authors[0],
      OWN_TROPE,
      DRAFT.text,
      userId,
      "sk-ant-test-key",
    ]) {
      assert.ok(!logged.includes(secret), `the log holds ${secret}`);
    }
  });

  it("logs why there is no draft", async () => {
    const cookie = await signIn("reader@example.com");
    const log = mock.method(console, "log", () => {});
    modelDrafts(null);

    await draftFor(cookie, SIX);

    const line = log.mock.calls.find((call) => call.arguments[0] === "annotation_draft.model_call");
    assert.equal(JSON.parse(line.arguments[1]).result, "unknown:not_found");
  });

  it("answers 503 without an API key, before counting the call against the limit", async () => {
    const cookie = await signIn("reader@example.com");
    delete process.env.ANTHROPIC_API_KEY;
    modelDrafts(DRAFT);

    const response = await draftFor(cookie, SIX);

    assert.equal(response.status, 503);
    assert.deepEqual(response.body, { error: "Annotation drafts are not configured" });
    assert.equal(calls.length, 0);
    assert.equal(await AnnotationDraftUsage.countDocuments(), 0);
  });

  it("answers 502 as JSON when the provider is unavailable", async () => {
    const cookie = await signIn("reader@example.com");
    mock.method(annotationDraftProvider, "draftAnnotation", async () => {
      throw new AnnotationDraftUnavailableError();
    });

    const response = await draftFor(cookie, SIX);

    assert.equal(response.status, 502);
    assert.deepEqual(response.body, { error: "Annotation drafts are unavailable right now" });
  });

  describe("the daily limit", () => {
    it("answers 429 with a JSON error once a user has used up the day's drafts", async () => {
      process.env.ANNOTATION_DRAFT_DAILY_LIMIT = "2";
      const cookie = await signIn("reader@example.com");
      modelDrafts(DRAFT);

      await draftFor(cookie, SIX);
      await draftFor(cookie, SIX);
      const third = await draftFor(cookie, SIX);

      assert.equal(third.status, 429);
      assert.deepEqual(third.body, { error: "Daily annotation draft limit reached" });
      assert.equal(calls.length, 2);
    });

    it("counts a draft that found no book too", async () => {
      process.env.ANNOTATION_DRAFT_DAILY_LIMIT = "1";
      const cookie = await signIn("reader@example.com");
      modelDrafts(null);

      await draftFor(cookie, SIX);
      const second = await draftFor(cookie, SIX);

      assert.equal(second.status, 429);
    });

    it("counts a draft the provider failed to answer", async () => {
      process.env.ANNOTATION_DRAFT_DAILY_LIMIT = "1";
      const cookie = await signIn("reader@example.com");
      mock.method(annotationDraftProvider, "draftAnnotation", async () => {
        throw new AnnotationDraftUnavailableError();
      });

      await draftFor(cookie, SIX);
      modelDrafts(DRAFT);
      const second = await draftFor(cookie, SIX);

      assert.equal(second.status, 429);
      assert.equal(calls.length, 0);
    });

    it("counts each user separately", async () => {
      process.env.ANNOTATION_DRAFT_DAILY_LIMIT = "1";
      const first = await signIn("first@example.com");
      const second = await signIn("second@example.com");
      modelDrafts(DRAFT);
      await draftFor(first, SIX);

      const other = await draftFor(second, SIX);

      assert.equal(other.status, 200);
    });

    it("turns drafts off at zero and leaves series lookups on", async () => {
      process.env.ANNOTATION_DRAFT_DAILY_LIMIT = "0";
      const cookie = await signIn("reader@example.com");
      modelDrafts(DRAFT);
      mock.method(seriesLookupProvider, "lookUpSeries", async () => ({
        answer: null,
        reason: "not_found",
        usage: USAGE,
      }));

      const draft = await draftFor(cookie, SIX);
      const lookup = await api("/api/series/lookup", {
        method: "POST",
        cookie,
        body: { title: SIX.title, authors: SIX.authors },
      });

      assert.equal(draft.status, 429);
      assert.equal(calls.length, 0);
      assert.equal(lookup.status, 200);
    });

    it("does not use up series lookups, and lookups do not use up drafts", async () => {
      process.env.ANNOTATION_DRAFT_DAILY_LIMIT = "1";
      process.env.SERIES_LOOKUP_DAILY_LIMIT = "0";
      const cookie = await signIn("reader@example.com");
      modelDrafts(DRAFT);

      const draft = await draftFor(cookie, SIX);

      assert.equal(draft.status, 200);
      assert.equal(await SeriesLookupUsage.countDocuments(), 0);
      assert.equal(await AnnotationDraftUsage.countDocuments(), 1);
    });

    it("lets only one of two parallel drafts through when one is left", async () => {
      process.env.ANNOTATION_DRAFT_DAILY_LIMIT = "1";
      const cookie = await signIn("reader@example.com");
      modelDrafts(DRAFT);

      const statuses = (await Promise.all([draftFor(cookie, SIX), draftFor(cookie, SIX)])).map(
        (response) => response.status,
      );

      assert.deepEqual(statuses.sort(), [200, 429]);
    });

    it("counts every parallel first draft of the day when there is room for all", async () => {
      const cookie = await signIn("reader@example.com");
      const userId = await userIdOf(cookie);
      const expiresAt = new Date(Date.now() + 60_000);

      const reserved = await Promise.all(
        Array.from({ length: 5 }, () =>
          annotationDraftUsageRepository.reserve(userId, "2026-12-04", 5, expiresAt),
        ),
      );

      assert.deepEqual(reserved, [true, true, true, true, true]);
      assert.equal((await AnnotationDraftUsage.findOne({ userId }).lean()).count, 5);
    });
  });

  describe("validation", () => {
    for (const [name, body, error] of [
      [
        "no locale",
        { title: "A book", authors: ["A"] },
        'locale: Invalid option: expected one of "en"|"ru"|"uk"',
      ],
      [
        "a locale the interface does not have",
        { title: "A book", authors: ["A"], locale: "de" },
        'locale: Invalid option: expected one of "en"|"ru"|"uk"',
      ],
      [
        "no authors",
        { title: "A book", locale: "en" },
        "authors: Invalid input: expected array, received undefined",
      ],
      [
        "six authors",
        { title: "A book", authors: ["1", "2", "3", "4", "5", "6"], locale: "en" },
        "authors: Too big: expected array to have <=5 items",
      ],
      [
        "a title over 200 characters",
        { title: "x".repeat(201), authors: ["A"], locale: "en" },
        "title: Too big: expected string to have <=200 characters",
      ],
      [
        "an annotation to continue, which is never asked any more",
        { title: "A book", authors: ["A"], locale: "en", annotation: "My own words." },
        'body: Unrecognized key: "annotation"',
      ],
      [
        "no field to fill",
        { title: "A book", authors: ["A"], locale: "en", fields: [] },
        "fields: Too small: expected array to have >=1 items",
      ],
      [
        "a field AI does not fill",
        { title: "A book", authors: ["A"], locale: "en", fields: ["age"] },
        'fields.0: Invalid option: expected one of "annotation"|"genres"|"tropes"',
      ],
      [
        "the same field twice",
        { title: "A book", authors: ["A"], locale: "en", fields: ["genres", "genres"] },
        "fields: Each field can be asked for once",
      ],
      [
        "a series asked for its tags",
        { title: "A series", authors: ["A"], locale: "en", subject: "series", fields: ["genres"] },
        "fields: A series is asked only for its annotation",
      ],
      [
        "a series asked for its annotation and tags",
        {
          title: "A series",
          authors: ["A"],
          locale: "en",
          subject: "series",
          fields: ["annotation", "genres"],
        },
        "fields: A series is asked only for its annotation",
      ],
      [
        "a subject that is neither a book nor a series",
        { title: "A book", authors: ["A"], locale: "en", subject: "author" },
        'subject: Invalid option: expected one of "book"|"series"',
      ],
      [
        "an unknown field",
        { title: "A book", authors: ["A"], locale: "en", prompt: "Write a poem" },
        'body: Unrecognized key: "prompt"',
      ],
    ]) {
      it(`answers 400 to ${name}, without calling the model`, async () => {
        const cookie = await signIn("reader@example.com");
        modelDrafts(DRAFT);

        const response = await draftFor(cookie, body);

        assert.equal(response.status, 400);
        assert.deepEqual(response.body, { error });
        assert.equal(calls.length, 0);
      });
    }
  });
});
