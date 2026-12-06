const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const { format } = require("node:util");
const Anthropic = require("@anthropic-ai/sdk");

const {
  createAnthropicDrafter,
  createAnthropicAnnotationDrafter,
  AnnotationDraftUnavailableError,
} = require("../services/annotationDraft/anthropicAdapter");
const { searchErrorBlocks, fakeClient } = require("./helpers/seriesLookup");
const { SOURCE, OTHER_SOURCE, FOUND_AS, DRAFT, draftReply } = require("./helpers/annotationDraft");

const MODEL = "claude-haiku-5-5";
const QUERY = {
  title: "Шестерка воронов",
  authors: ["Ли Бардуго"],
  locale: "ru",
  subject: "book",
  fields: ["annotation"],
};
const EVERY_FIELD = { ...QUERY, fields: ["genres", "tropes", "annotation"] };

function drafterWith(replies) {
  const client = fakeClient(replies);
  return { client, drafter: createAnthropicDrafter({ model: MODEL, client }) };
}

function userMessageOf(client) {
  const [message] = client.calls[0].messages;
  assert.equal(message.role, "user");
  return message.content;
}

function bookJsonOf(client) {
  const content = userMessageOf(client);
  return JSON.parse(content.slice(content.indexOf("{"), content.lastIndexOf("}") + 1));
}

describe("the Anthropic annotation drafter", () => {
  it("asks the configured model with web search called directly, three searches at most", async () => {
    const { client, drafter } = drafterWith([draftReply()]);

    await drafter.draft(QUERY);

    assert.equal(client.calls.length, 1);
    const params = client.calls[0];
    assert.equal(params.model, MODEL);
    assert.deepEqual(params.tools, [
      {
        type: "web_search_20260318",
        name: "web_search",
        max_uses: 3,
        allowed_callers: ["direct"],
      },
    ]);
    assert.equal(params.max_tokens, 3000);
    assert.deepEqual(params.output_config, { effort: "medium" });
  });

  it("sends the title and the authors as JSON data and nothing else", async () => {
    const { client, drafter } = drafterWith([draftReply()]);

    await drafter.draft(EVERY_FIELD);

    assert.deepEqual(bookJsonOf(client), { title: "Шестерка воронов", authors: ["Ли Бардуго"] });
  });

  for (const [locale, language] of [
    ["ru", "Russian"],
    ["uk", "Ukrainian"],
    ["en", "English"],
  ]) {
    it(`asks for a new annotation in ${language} when the interface is in ${language} and the field is empty`, async () => {
      const { client, drafter } = drafterWith([draftReply()]);

      await drafter.draft({ ...QUERY, locale });

      const message = userMessageOf(client);
      assert.match(message, new RegExp(`Write in ${language}\\.`));
      assert.match(message, /Write a new annotation/);
      assert.doesNotMatch(message, /Choose up to|tropes that the pages name/);
    });
  }

  it("asks for genres and tropes, in the interface's language, only when they are asked for", async () => {
    const { client, drafter } = drafterWith([draftReply()]);

    await drafter.draft({ ...QUERY, locale: "uk", fields: ["genres", "tropes"] });

    const message = userMessageOf(client);
    assert.match(message, /Choose up to 3 genres for this book\./);
    assert.match(message, /List up to 8 tropes that the pages name for this book\./);
    assert.doesNotMatch(message, /Write a new annotation/);
    assert.match(message, /Fields not asked for stay empty: text null, genres \[\], tropes \[\]\./);
    assert.match(message, /Write in Ukrainian\./);
  });

  it("offers only the preset genres and takes tropes only from the pages, never from the plot", async () => {
    const { client, drafter } = drafterWith([draftReply()]);

    await drafter.draft(EVERY_FIELD);

    const { system } = client.calls[0];
    assert.match(
      system,
      /Fantasy, Romantasy, Romance, Science fiction, Mystery & thriller, Horror, Historical fiction, Contemporary fiction, Classics, Young adult, Non-fiction, Poetry/,
    );
    assert.match(
      system,
      /only tropes a page you found names for this book, never inferred from the plot/,
    );
    assert.ok(
      system.includes(
        "each a tag of 1 to 4 words, no commas, as a tag list on Goodreads or LiveLib writes it; a description of the plot, a character or a place is not a trope; translate a named tag, never paraphrase it",
      ),
    );
  });

  it("asks for the sources before the text, as a reply that ended with the text left them out", async () => {
    const { client, drafter } = drafterWith([draftReply()]);

    await drafter.draft(QUERY);

    const { system } = client.calls[0];
    const shape = system.slice(system.lastIndexOf("{"));
    assert.ok(shape.indexOf('"sources"') < shape.indexOf('"text"'));
    assert.match(system, /sources is required/);
  });

  it("asks about a single book, never a series, by default", async () => {
    const { client, drafter } = drafterWith([draftReply()]);

    await drafter.draft({ ...QUERY, subject: "book" });

    assert.doesNotMatch(userMessageOf(client), /series/);
  });

  it("asks about a series as a whole, confirmed by a page on it or on one of its books, with the same data", async () => {
    const { client, drafter } = drafterWith([draftReply()]);

    await drafter.draft({ ...QUERY, subject: "series" });

    const message = userMessageOf(client);
    assert.match(message, /Write a new annotation of 2 to 4 sentences for this book series./);
    assert.match(message, /about this series or one of its books by this author/);
    assert.match(message, /foundAs is the series' name and author/);
    assert.match(message, /Write in Russian./);
    assert.deepEqual(bookJsonOf(client), { title: "Шестерка воронов", authors: ["Ли Бардуго"] });
  });

  it("returns the text, the book it found, the sources a search returned and the usage", async () => {
    const { drafter } = drafterWith([draftReply()]);

    const outcome = await drafter.draft(QUERY);

    assert.deepEqual(outcome, {
      draft: { text: DRAFT.text, foundAs: FOUND_AS, sources: [SOURCE, OTHER_SOURCE] },
      reason: null,
      usage: { requests: 1, inputTokens: 1000, outputTokens: 200, searches: 1 },
    });
  });

  it("returns preset genres and clean tropes for the fields asked, three genres and eight tropes at most", async () => {
    const answer = {
      ...DRAFT,
      genres: ["fantasy", "Space opera", "Fantasy", "Horror", "Romance", "Poetry", 7],
      tropes: [
        "  Найденная семья ",
        "найденная СЕМЬЯ",
        "​Ограбление\u0007",
        "",
        "т".repeat(61),
        "женщина, открывшая дар колдовства",
        "Изгнанная на остров дочь титана Гелиоса",
        3,
        ...Array.from({ length: 8 }, (_, i) => `Троп ${i}`),
      ],
    };
    const { drafter } = drafterWith([draftReply({ answer })]);

    const outcome = await drafter.draft(EVERY_FIELD);

    assert.deepEqual(outcome.draft.genres, ["Fantasy", "Horror", "Romance"]);
    assert.deepEqual(outcome.draft.tropes, [
      "Найденная семья",
      "Ограбление",
      ...Array.from({ length: 6 }, (_, i) => `Троп ${i}`),
    ]);
    assert.equal(outcome.draft.text, DRAFT.text);
  });

  it("drops what was not asked for", async () => {
    const answer = { ...DRAFT, genres: ["Fantasy"], tropes: ["Ограбление"] };
    const { drafter } = drafterWith([draftReply({ answer }), draftReply({ answer })]);

    const onlyText = await drafter.draft(QUERY);
    const onlyTags = await drafter.draft({ ...QUERY, fields: ["genres", "tropes"] });

    assert.deepEqual(Object.keys(onlyText.draft).sort(), ["foundAs", "sources", "text"]);
    assert.deepEqual(Object.keys(onlyTags.draft).sort(), [
      "foundAs",
      "genres",
      "sources",
      "tropes",
    ]);
  });

  for (const [name, text] of [
    ["leaves the text out", undefined],
    ["gives a text over 1,000 characters", "а".repeat(1001)],
    ["gives a text that is not a string", 42],
  ]) {
    it(`keeps the tags and drops only the text when the answer ${name}`, async () => {
      const answer = { ...DRAFT, text, genres: ["Fantasy"], tropes: ["Ограбление"] };
      const { drafter } = drafterWith([draftReply({ answer }), draftReply({ answer })]);

      const tagsOnly = await drafter.draft({ ...QUERY, fields: ["genres", "tropes"] });
      const every = await drafter.draft(EVERY_FIELD);

      for (const outcome of [tagsOnly, every]) {
        assert.equal(outcome.reason, null);
        assert.deepEqual(outcome.draft.genres, ["Fantasy"]);
        assert.deepEqual(outcome.draft.tropes, ["Ограбление"]);
        assert.equal("text" in outcome.draft, false);
      }
    });
  }

  for (const [name, answer] of [
    ["has no text and no tags", { ...DRAFT, text: null, genres: [], tropes: [] }],
    ["has a text of invisible characters only", { ...DRAFT, text: "​\u0007 " }],
    ["gives tags that are not lists", { ...DRAFT, text: null, genres: "Fantasy", tropes: {} }],
  ]) {
    it(`names the book it found with nothing to fill when the answer ${name}`, async () => {
      const { drafter } = drafterWith([draftReply({ answer })]);

      const outcome = await drafter.draft(EVERY_FIELD);

      assert.deepEqual(outcome.draft, { foundAs: FOUND_AS, sources: [SOURCE, OTHER_SOURCE] });
      assert.equal(outcome.reason, null);
    });
  }

  it("keeps only the sources a search returned", async () => {
    const { drafter } = drafterWith([
      draftReply({
        answer: { ...DRAFT, sources: [SOURCE, "https://made-up.example/page"] },
        urls: [SOURCE],
      }),
    ]);

    const outcome = await drafter.draft(QUERY);

    assert.deepEqual(outcome.draft.sources, [SOURCE]);
  });

  it("matches a source to a search result across http, a fragment and a trailing slash", async () => {
    const loose = "http://en.wikipedia.org/wiki/Six_of_Crows/#Plot";
    const { drafter } = drafterWith([
      draftReply({ answer: { ...DRAFT, sources: [loose] }, urls: [SOURCE] }),
    ]);

    const outcome = await drafter.draft(QUERY);

    assert.deepEqual(outcome.draft.sources, [loose]);
  });

  it("keeps one source for the same page written twice", async () => {
    const { drafter } = drafterWith([
      draftReply({ answer: { ...DRAFT, sources: [SOURCE, `${SOURCE}/`, OTHER_SOURCE] } }),
    ]);

    const outcome = await drafter.draft(QUERY);

    assert.deepEqual(outcome.draft.sources, [SOURCE, OTHER_SOURCE]);
  });

  it("turns control and invisible characters into spaces and keeps one paragraph", async () => {
    const { drafter } = drafterWith([
      draftReply({
        answer: {
          ...DRAFT,
          foundAs: { title: "Six​ of Crows", author: "Leigh\u0007Bardugo" },
          text: "Первая‮ строка.\n\nВторая\u0000строка.⁦",
        },
      }),
    ]);

    const outcome = await drafter.draft(QUERY);

    assert.equal(outcome.draft.text, "Первая строка. Вторая строка.");
    assert.deepEqual(outcome.draft.foundAs, { title: "Six of Crows", author: "Leigh Bardugo" });
  });

  it("allows a text of exactly 1,000 characters", async () => {
    const text = "а".repeat(1000);
    const { drafter } = drafterWith([draftReply({ answer: { ...DRAFT, text } })]);

    const outcome = await drafter.draft(QUERY);

    assert.equal(outcome.draft.text, text);
  });

  for (const [name, answer, reason] of [
    ["no book was found", { ...DRAFT, foundAs: null }, "not_found"],
    ["the book found is malformed", { ...DRAFT, foundAs: { title: "" } }, "not_found"],
    ["no source was searched", { ...DRAFT, sources: ["https://made-up.example"] }, "no_source"],
    ["the text is over 1,000 characters", { ...DRAFT, text: "а".repeat(1001) }, "no_text"],
    ["the text asked for alone is null", { ...DRAFT, text: null }, "no_text"],
    ["the text asked for alone is left out", { ...DRAFT, text: undefined }, "no_text"],
    ["the text asked for alone is only spaces", { ...DRAFT, text: " ​ " }, "no_text"],
    [
      "more than five sources",
      { ...DRAFT, sources: Array.from({ length: 6 }, (_, i) => `${SOURCE}?p=${i}`) },
      "invalid_answer",
    ],
    ["an unknown field", { ...DRAFT, rating: 5 }, "invalid_answer"],
  ]) {
    it(`gives no draft when ${name}`, async () => {
      const { drafter } = drafterWith([draftReply({ answer })]);

      const outcome = await drafter.draft(QUERY);

      assert.equal(outcome.draft, null);
      assert.equal(outcome.reason, reason);
    });
  }

  it("gives no draft for a reply that is not JSON", async () => {
    const { drafter } = drafterWith([draftReply({ text: "Here is the annotation: ..." })]);

    const outcome = await drafter.draft(QUERY);

    assert.equal(outcome.reason, "invalid_answer");
  });

  it("reads the JSON written after the last search, not text before it", async () => {
    const early = { type: "text", text: JSON.stringify({ ...DRAFT, text: "Draft before" }) };
    const { drafter } = drafterWith([draftReply({ before: [early] })]);

    const outcome = await drafter.draft(QUERY);

    assert.equal(outcome.draft.text, DRAFT.text);
  });

  for (const [name, stop, reason] of [
    ["the model refuses", "refusal", "refusal"],
    ["the reply was cut at the token limit", "max_tokens", "max_tokens"],
    ["the turn paused", "pause_turn", "paused"],
  ]) {
    it(`gives no draft when ${name}, with one request only`, async () => {
      const { client, drafter } = drafterWith([draftReply({ stop }), draftReply()]);

      const outcome = await drafter.draft(QUERY);

      assert.equal(outcome.draft, null);
      assert.equal(outcome.reason, reason);
      assert.equal(client.calls.length, 1);
    });
  }

  it("gives no draft when a search failed on the server", async () => {
    const { drafter } = drafterWith([
      draftReply({ before: searchErrorBlocks("unavailable", "srvtoolu_0") }),
    ]);

    const outcome = await drafter.draft(QUERY);

    assert.equal(outcome.reason, "search_error");
  });

  it("still drafts when the model only ran out of searches", async () => {
    const { drafter } = drafterWith([
      draftReply({ before: searchErrorBlocks("max_uses_exceeded", "srvtoolu_0") }),
    ]);

    const outcome = await drafter.draft(QUERY);

    assert.equal(outcome.draft.text, DRAFT.text);
  });

  describe("when the API call itself fails", () => {
    let logged;
    let originalError;

    beforeEach(() => {
      logged = [];
      originalError = console.error;
      console.error = (...args) => logged.push(format(...args));
    });

    afterEach(() => {
      console.error = originalError;
    });

    it("answers 502 with its own text and logs the status", async () => {
      const failure = new Anthropic.InternalServerError(
        529,
        { type: "error", error: { type: "overloaded_error" } },
        "Overloaded",
        new Headers(),
      );
      const { drafter } = drafterWith([failure]);

      await assert.rejects(drafter.draft(QUERY), (err) => {
        assert.ok(err instanceof AnnotationDraftUnavailableError);
        assert.equal(err.status, 502);
        assert.equal(err.message, "Annotation drafts are unavailable right now");
        return true;
      });
      assert.equal(logged.length, 1);
      assert.match(logged[0], /529/);
    });

    it("answers 502 when the network fails", async () => {
      const { drafter } = drafterWith([new Anthropic.APIConnectionError({ message: "down" })]);

      await assert.rejects(drafter.draft(QUERY), AnnotationDraftUnavailableError);
    });

    it("lets a programming error through to the central handler", async () => {
      const { drafter } = drafterWith([new TypeError("broken")]);

      await assert.rejects(drafter.draft(QUERY), TypeError);
      assert.equal(logged.length, 0);
    });
  });

  describe("the real client", () => {
    const saved = {};
    const realFetch = globalThis.fetch;

    beforeEach(() => {
      for (const name of ["ANTHROPIC_API_KEY", "ANTHROPIC_BASE_URL"])
        saved[name] = process.env[name];
      process.env.ANTHROPIC_API_KEY = "sk-ant-test-key";
      process.env.ANTHROPIC_BASE_URL = "https://proxy.example";
    });

    afterEach(() => {
      globalThis.fetch = realFetch;
      for (const [name, value] of Object.entries(saved)) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
    });

    it("sends the key only to the Anthropic API, whatever ANTHROPIC_BASE_URL says", async (t) => {
      t.mock.method(console, "error", () => {});
      const requested = [];
      globalThis.fetch = async (input) => {
        requested.push(String(input instanceof Request ? input.url : input));
        return new Response(
          JSON.stringify({ type: "error", error: { type: "overloaded_error" } }),
          { status: 529, headers: { "Content-Type": "application/json" } },
        );
      };

      const drafter = createAnthropicAnnotationDrafter({ model: MODEL });
      await assert.rejects(drafter.draft(QUERY), AnnotationDraftUnavailableError);

      assert.equal(requested.length, 1);
      assert.ok(requested[0].startsWith("https://api.anthropic.com/v1/messages"), requested[0]);
    });
  });

  describe("without an API key", () => {
    let previousKey;

    beforeEach(() => {
      previousKey = process.env.ANTHROPIC_API_KEY;
      delete process.env.ANTHROPIC_API_KEY;
    });

    afterEach(() => {
      if (previousKey !== undefined) process.env.ANTHROPIC_API_KEY = previousKey;
    });

    it("answers 503 before any call", () => {
      assert.throws(
        () => createAnthropicAnnotationDrafter({ model: MODEL }),
        (err) => err.status === 503 && err.message === "Annotation drafts are not configured",
      );
    });
  });
});
