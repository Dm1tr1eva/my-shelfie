import { describe, it, expect } from "vitest";
import { bookSuggestionsFor, changesFor, fillableFields, type FillTarget } from "./book-fill";

const EMPTY: FillTarget = { genres: [], tropes: [], annotation: "" };
const SOURCES = [{ url: "https://en.wikipedia.org/wiki/Circe", domain: "en.wikipedia.org" }];
const FOUND = {
  result: "draft" as const,
  foundAs: { title: "Circe", author: "Madeline Miller" },
  sources: SOURCES,
};

describe("fillableFields", () => {
  it("names the empty genre, tropes and annotation of a standalone book, in that order", () => {
    expect(fillableFields(EMPTY, false)).toEqual(["genres", "tropes", "annotation"]);
    expect(fillableFields({ ...EMPTY, annotation: " \n " }, false)).toEqual([
      "genres",
      "tropes",
      "annotation",
    ]);
  });

  it("leaves out what the reader has filled", () => {
    expect(fillableFields({ genres: ["Fantasy"], tropes: [], annotation: "Mine." }, false)).toEqual(
      ["tropes"],
    );
    expect(
      fillableFields({ genres: ["Fantasy"], tropes: ["Exile"], annotation: "Mine." }, false),
    ).toEqual([]);
  });

  it("names only the annotation of a series book, whose tags belong to the series", () => {
    expect(fillableFields(EMPTY, true)).toEqual(["annotation"]);
    expect(fillableFields({ ...EMPTY, annotation: "Mine." }, true)).toEqual([]);
  });
});

describe("bookSuggestionsFor", () => {
  const draft = {
    ...FOUND,
    genres: ["Fantasy", "Historical fiction"],
    tropes: ["Myth retelling", "Exile"],
    text: "A daughter of the sun is exiled to an island.",
  };
  const every = ["genres", "tropes", "annotation"] as const;

  it("offers each field the answer filled, genres, tropes and the annotation", () => {
    expect(bookSuggestionsFor(EMPTY, [...every], draft, [])).toEqual([
      { kind: "genres", genres: ["Fantasy", "Historical fiction"] },
      { kind: "tropes", tropes: ["Myth retelling", "Exile"] },
      { kind: "annotation", text: draft.text, sources: SOURCES },
    ]);
  });

  it("offers nothing for a field that was not asked for or was filled while AI was looking", () => {
    expect(
      bookSuggestionsFor({ ...EMPTY, genres: ["Romance"] }, ["genres", "annotation"], draft, []),
    ).toEqual([{ kind: "annotation", text: draft.text, sources: SOURCES }]);
    expect(
      bookSuggestionsFor({ ...EMPTY, annotation: "Typed meanwhile" }, ["annotation"], draft, []),
    ).toEqual([]);
  });

  it("offers nothing for a found book the answer had nothing on", () => {
    expect(bookSuggestionsFor(EMPTY, [...every], FOUND, [])).toEqual([]);
  });

  it("writes a trope the reader already has in the reader's spelling, once", () => {
    const tropes = { ...FOUND, tropes: ["найденная семья", "Найденная Семья", "Изгнание"] };

    expect(bookSuggestionsFor(EMPTY, ["tropes"], tropes, ["Найдённая семья"])).toEqual([
      { kind: "tropes", tropes: ["Найдённая семья", "Изгнание"] },
    ]);
  });
});

describe("changesFor", () => {
  const all = [
    { kind: "genres" as const, genres: ["Fantasy"] },
    { kind: "tropes" as const, tropes: ["Exile"] },
    { kind: "annotation" as const, text: "An island.", sources: SOURCES },
  ];

  it("puts every accepted value into one change", () => {
    expect(changesFor(EMPTY, all)).toEqual({
      genres: ["Fantasy"],
      tropes: ["Exile"],
      annotation: "An island.",
    });
  });

  it("skips a field the reader filled before the check", () => {
    expect(changesFor({ genres: ["Romance"], tropes: [], annotation: "Mine." }, all)).toEqual({
      tropes: ["Exile"],
    });
  });
});
