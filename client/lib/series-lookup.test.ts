import { describe, it, expect } from "vitest";
import { book, series } from "@/test/helpers";
import { findOwnSeries, missingNumbers, withExpected } from "./series-lookup";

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
