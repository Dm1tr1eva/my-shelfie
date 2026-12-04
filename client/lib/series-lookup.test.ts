import { describe, it, expect } from "vitest";
import { book, series } from "@/test/helpers";
import { editionNote, findOwnSeries, missingNumbers, withExpected } from "./series-lookup";

const FOUND = {
  name: "Шестерка воронов",
  originalName: "Six of Crows",
  status: "complete" as const,
  books: [],
};

describe("missing numbers of a series", () => {
  it("counts up to the highest of the size, the books and the expected numbers", () => {
    const bySize = series({ totalBooks: 4 });
    const byExpected = series({ expected: [{ number: 5, source: "manual" }] });
    const books = [book({ seriesNumber: 1 }), book({ seriesNumber: 3 })];

    expect(missingNumbers(bySize, books)).toEqual([2, 4]);
    expect(missingNumbers(byExpected, books)).toEqual([2, 4, 5]);
  });

  it("ignores fractional numbers and lists nothing for an empty series", () => {
    expect(missingNumbers(series(), [book({ seriesNumber: 2.5 })])).toEqual([]);
    expect(missingNumbers(series(), [])).toEqual([]);
  });
});

describe("the reader's own series", () => {
  it("matches the title or the original title, ignoring case, spaces and ё, with a shared author", () => {
    const own = series({ title: "Шестёрка  воронов", author: "Ли Бардуго" });
    const english = series({ title: "six of crows", author: "Ли Бардуго" });

    expect(findOwnSeries([own], FOUND, ["Ли Бардуго"])).toBe(own);
    expect(findOwnSeries([english], FOUND, ["Ли Бардуго"])).toBe(english);
  });

  it("does not match a series of the same name by another author", () => {
    const other = series({ title: "Шестерка воронов", author: "Кто-то другой" });

    expect(findOwnSeries([other], FOUND, ["Ли Бардуго"])).toBeUndefined();
  });

  it("matches a series saved without an author by its title alone", () => {
    const own = series({ title: "Шестерка воронов" });

    expect(findOwnSeries([own], FOUND, ["Ли Бардуго"])).toBe(own);
  });
});

describe("adding expected numbers", () => {
  it("keeps the numbers already there and adds only new ones", () => {
    const current = [{ number: 3, source: "manual" as const }];

    expect(
      withExpected(current, [
        { number: 3, expectedYear: 2027, source: "ai" },
        { number: 4, source: "ai" },
      ]),
    ).toEqual([
      { number: 3, source: "manual" },
      { number: 4, source: "ai" },
    ]);
    expect(withExpected(current, [{ number: 3, source: "ai" }])).toBeNull();
  });
});

describe("the edition note of a series book", () => {
  function outIn(original: boolean, ru: boolean, uk: boolean, expectedYear?: number) {
    return {
      number: 2,
      title: "Book 2",
      released: original || ru || uk,
      published: { original, ru, uk },
      ...(expectedYear !== undefined && { expectedYear }),
    };
  }

  it("says announced, with the year, for a book out in no language", () => {
    expect(editionNote(outIn(false, false, false, 2027))).toEqual({
      kind: "announced",
      year: 2027,
    });
    expect(editionNote(outIn(false, false, false))).toEqual({ kind: "announced" });
  });

  it("says Russian only for a book out in Russian and not in Ukrainian", () => {
    expect(editionNote(outIn(true, true, false))).toEqual({ kind: "ruOnly" });
    expect(editionNote(outIn(false, true, false))).toEqual({ kind: "ruOnly" });
  });

  it("says Ukrainian only for a book out in Ukrainian and not in Russian", () => {
    expect(editionNote(outIn(true, false, true))).toEqual({ kind: "ukOnly" });
    expect(editionNote(outIn(false, false, true))).toEqual({ kind: "ukOnly" });
  });

  it("says original only for a book out in neither Russian nor Ukrainian", () => {
    expect(editionNote(outIn(true, false, false))).toEqual({ kind: "originalOnly" });
  });

  it("reads a book without editions, from a server older than the client, by whether it is out", () => {
    expect(editionNote({ number: 2, title: "Book 2", released: true })).toBeNull();
    expect(
      editionNote({ number: 3, title: "Book 3", released: false, expectedYear: 2027 }),
    ).toEqual({ kind: "announced", year: 2027 });
  });

  it("says nothing for a book out in both Russian and Ukrainian", () => {
    expect(editionNote(outIn(true, true, true))).toBeNull();
    expect(editionNote(outIn(false, true, true))).toBeNull();
  });
});
