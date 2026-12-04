import { describe, it, expect } from "vitest";
import { book } from "@/test/helpers";
import type { LookupBook, LookupSeries } from "./series-lookup";
import {
  applySuggestion,
  draftsOf,
  expectedOf,
  suggestionsFor,
  type ExpectedDraft,
  type FillForm,
} from "./series-fill";

function out(number: number): LookupBook {
  return {
    number,
    title: `Book ${number}`,
    released: true,
    published: { original: true, ru: true, uk: true },
  };
}

function coming(number: number, expectedYear?: number): LookupBook {
  return {
    number,
    title: `Book ${number}`,
    released: false,
    published: { original: false, ru: false, uk: false },
    expectedYear,
  };
}

function answer(books: LookupBook[], status: LookupSeries["status"] = "ongoing"): LookupSeries {
  return { name: "Roots of Ash", status, books };
}

function form(overrides: Partial<FillForm> = {}): FillForm {
  return { status: "ongoing", total: "", expected: [], ...overrides };
}

function ai(number: number, year = ""): ExpectedDraft {
  return { number, year, source: "ai" };
}

const owned = [1, 2].map((n) => book({ seriesId: "saga", seriesNumber: n }));

describe("AI suggestions for a series", () => {
  it("suggests a status only when the form says unknown and the answer knows", () => {
    const found = answer([out(1)], "complete");

    expect(suggestionsFor(form({ status: "unknown" }), [], found, "high")).toContainEqual({
      kind: "status",
      status: "complete",
    });
    expect(suggestionsFor(form({ status: "readable" }), [], found, "high")).toEqual([
      { kind: "total", total: 1 },
    ]);
    expect(
      suggestionsFor(
        form({ status: "unknown", total: "1" }),
        [],
        answer([out(1)], "unknown"),
        "high",
      ),
    ).toEqual([]);
  });

  it("suggests the largest whole number among the answer's and the series' books", () => {
    const books = [book({ seriesNumber: 7 }), book({ seriesNumber: 7.5 })];

    expect(
      suggestionsFor(form({ total: "" }), books, answer([out(1), out(5), out(9.5)]), "high"),
    ).toEqual([{ kind: "total", total: 7 }]);
  });

  it("only raises the count: never lowers it, never touches an unreadable value", () => {
    const found = answer([out(1), out(2), out(3)]);

    expect(suggestionsFor(form({ total: "2" }), [], found, "high")).toEqual([
      { kind: "total", total: 3 },
    ]);
    expect(suggestionsFor(form({ total: "3" }), [], found, "high")).toEqual([]);
    expect(suggestionsFor(form({ total: "6" }), [], found, "high")).toEqual([]);
    expect(suggestionsFor(form({ total: "three" }), [], found, "high")).toEqual([]);
  });

  it("adds a number out in no language that has neither a book nor an entry, with its year", () => {
    const found = answer([out(1), out(2), coming(3, 2027), coming(4)]);

    expect(suggestionsFor(form({ total: "4" }), owned, found, "high")).toEqual([
      { kind: "addExpected", number: 3, year: 2027 },
      { kind: "addExpected", number: 4, year: undefined },
    ]);
  });

  it("never adds a number a book already has, or one with an entry from any source", () => {
    const found = answer([coming(2, 2027), coming(3, 2027), coming(4, 2028)]);
    const expected: ExpectedDraft[] = [
      { number: 3, year: "2030", source: "manual" },
      { number: 4, year: "", source: "fantlab" },
    ];

    expect(suggestionsFor(form({ total: "4", expected }), owned, found, "high")).toEqual([]);
  });

  it("offers a new year for an AI entry with another year, never for a typed one", () => {
    const found = answer([coming(3, 2028), coming(4, 2029), coming(5, 2030)]);
    const expected: ExpectedDraft[] = [
      ai(3, "2027"),
      ai(4, "2029"),
      { number: 5, year: "2027", source: "manual" },
    ];

    expect(suggestionsFor(form({ total: "5", expected }), [], found, "high")).toEqual([
      { kind: "expectedYear", number: 3, year: 2028 },
    ]);
  });

  it("removes an AI entry that is out by now or whose number now has a book", () => {
    const found = answer([out(1), out(2), out(3), coming(4)]);
    const expected: ExpectedDraft[] = [
      ai(2),
      ai(3, "2026"),
      ai(4),
      ai(6),
      { number: 7, year: "", source: "manual" },
    ];

    expect(
      suggestionsFor(form({ total: "7", expected }), owned, found, "high").filter(
        (s) => s.kind === "removeExpected",
      ),
    ).toEqual([
      { kind: "removeExpected", number: 2, reason: "book" },
      { kind: "removeExpected", number: 3, reason: "out" },
    ]);
  });

  it("keeps a typed entry even when its number is out or has a book", () => {
    const found = answer([out(1), out(2), out(3)]);
    const expected: ExpectedDraft[] = [
      { number: 2, year: "", source: "manual" },
      { number: 3, year: "", source: "fantlab" },
    ];

    expect(suggestionsFor(form({ total: "3", expected }), owned, found, "high")).toEqual([]);
  });

  it("suggests nothing about expected numbers when the answer is unsure", () => {
    const found = answer([out(1), out(2), coming(3, 2027)], "complete");

    expect(
      suggestionsFor(form({ status: "unknown", expected: [ai(2)] }), owned, found, "low"),
    ).toEqual([
      { kind: "status", status: "complete" },
      { kind: "total", total: 3 },
    ]);
  });

  it("adds no more numbers than the list can hold", () => {
    const full = Array.from({ length: 49 }, (_, i) => ai(i + 100));
    const found = answer([coming(1), coming(2)]);

    expect(
      suggestionsFor(form({ total: "200", expected: full }), [], found, "high").map((s) => s.kind),
    ).toEqual(["addExpected"]);
  });
});

describe("accepting an AI suggestion", () => {
  it("puts the value into the form", () => {
    const start = form({ status: "unknown", total: "", expected: [ai(5), ai(3, "2026")] });

    expect(applySuggestion(start, [], { kind: "status", status: "ongoing" })?.status).toBe(
      "ongoing",
    );
    expect(applySuggestion(start, [], { kind: "total", total: 6 })?.total).toBe("6");
    expect(
      applySuggestion(start, [], { kind: "addExpected", number: 4, year: 2027 })?.expected,
    ).toEqual([ai(3, "2026"), ai(4, "2027"), ai(5)]);
    expect(
      applySuggestion(start, [], { kind: "expectedYear", number: 3, year: 2028 })?.expected,
    ).toEqual([ai(5), ai(3, "2028")]);
    expect(
      applySuggestion(start, [], { kind: "removeExpected", number: 5, reason: "out" })?.expected,
    ).toEqual([ai(3, "2026")]);
  });

  it("refuses when the field was filled in the meantime", () => {
    const typed = form({
      status: "complete",
      total: "9",
      expected: [{ number: 4, year: "2030", source: "manual" }],
    });

    expect(applySuggestion(typed, [], { kind: "status", status: "ongoing" })).toBeNull();
    expect(applySuggestion(typed, [], { kind: "total", total: 6 })).toBeNull();
    expect(applySuggestion(typed, [], { kind: "addExpected", number: 4 })).toBeNull();
    expect(applySuggestion(typed, [], { kind: "expectedYear", number: 4, year: 2027 })).toBeNull();
    expect(
      applySuggestion(typed, [], { kind: "removeExpected", number: 4, reason: "out" }),
    ).toBeNull();
    expect(applySuggestion(typed, owned, { kind: "addExpected", number: 2 })).toBeNull();
  });
});

describe("expected numbers in the form", () => {
  it("reads entries by number and writes them back, a blank year left out", () => {
    const drafts = draftsOf([
      { number: 5, source: "manual" },
      { number: 4, expectedYear: 2027, source: "ai" },
    ]);

    expect(drafts).toEqual([
      { number: 4, year: "2027", source: "ai" },
      { number: 5, year: "", source: "manual" },
    ]);
    expect(expectedOf(drafts)).toEqual([
      { number: 4, expectedYear: 2027, source: "ai" },
      { number: 5, source: "manual" },
    ]);
  });
});
