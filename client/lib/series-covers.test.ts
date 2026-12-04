import { describe, it, expect } from "vitest";
import type { BookSearchResult } from "./book-search";
import { coverQuery, matchCover, matchingCovers } from "./series-covers";

function result(data: Partial<BookSearchResult>): BookSearchResult {
  return {
    volumeId: "vol",
    title: "Королевство гнева и тумана",
    authors: ["Сара Маас"],
    coverUrl: "https://books.google.com/cover",
    ...data,
  };
}

describe("matchCover", () => {
  it("takes the cover of a result with the same title and the author's surname", () => {
    expect(
      matchCover(
        [result({ volumeId: "acomaf", title: "Королевство Гнева и  тумана" })],
        "Королевство гнева и тумана",
        "Сара Дж. Маас",
      ),
    ).toEqual({ coverUrl: "https://books.google.com/cover", volumeId: "acomaf" });
  });

  it("compares surnames, not first names", () => {
    expect(
      matchCover([result({ title: "Ирий", authors: ["Сара Смит"] })], "Ирий", "Сара Маас"),
    ).toBeNull();
    expect(
      matchCover([result({ title: "Dune", authors: ["Frank Miller"] })], "Dune", "Frank Herbert"),
    ).toBeNull();
    expect(
      matchCover(
        [result({ authors: ["Сара Маас"] })],
        "Королевство гнева и тумана",
        "Сара Дж. Маас",
      ),
    ).not.toBeNull();
  });

  it("finds the surname when a catalogue writes it before the initials", () => {
    expect(
      matchCover(
        [result({ title: "Хоббит", authors: ["Толкин Дж. Р. Р."] })],
        "Хоббит",
        "Дж. Р. Р. Толкин",
      ),
    ).not.toBeNull();
  });

  it("looks for the surname of each author of a book with several", () => {
    expect(
      matchCover(
        [result({ title: "Добрые предзнаменования", authors: ["Нил Гейман"] })],
        "Добрые предзнаменования",
        "Нил Гейман, Терри Пратчетт",
      ),
    ).not.toBeNull();
  });

  it("accepts a subtitle after a colon or a bracket", () => {
    const titles = [
      "Королевство гнева и тумана: роман",
      "Королевство гнева и тумана (Королевство шипов и роз #2)",
    ];
    for (const title of titles) {
      expect(
        matchCover([result({ title })], "Королевство гнева и тумана", "Сара Дж. Маас"),
      ).not.toBeNull();
    }
  });

  it("rejects another title that only begins the same way", () => {
    expect(
      matchCover(
        [result({ title: "Королевство гнева и тумана и ещё" })],
        "Королевство гнева и тумана",
        "Сара Дж. Маас",
      ),
    ).toBeNull();
  });

  it("rejects the same title by another author in the same script", () => {
    expect(
      matchCover(
        [result({ authors: ["Иван Петров"] })],
        "Королевство гнева и тумана",
        "Сара Дж. Маас",
      ),
    ).toBeNull();
  });

  it("skips results without a cover and takes the first match in Google's order", () => {
    expect(
      matchCover(
        [
          result({ volumeId: "bare", coverUrl: undefined }),
          result({ volumeId: "first" }),
          result({ volumeId: "second" }),
        ],
        "Королевство гнева и тумана",
        "Сара Дж. Маас",
      )?.volumeId,
    ).toBe("first");
  });

  it("matches a title in another script than the author by the whole title of three words or more", () => {
    expect(
      matchCover(
        [
          result({
            volumeId: "acosh",
            title: "A Court of Splintered Harmony",
            authors: ["Sarah J. Maas"],
          }),
        ],
        "A Court of Splintered Harmony",
        "Сара Дж. Маас",
      )?.volumeId,
    ).toBe("acosh");
  });

  it("does not match across scripts on a short title or a title with a subtitle", () => {
    expect(
      matchCover([result({ title: "Ирий", authors: ["Someone Else"] })], "Ирий", "Sarah Smith"),
    ).toBeNull();
    expect(
      matchCover(
        [result({ title: "A Court of Splintered Harmony: a novel", authors: ["Sarah J. Maas"] })],
        "A Court of Splintered Harmony",
        "Сара Дж. Маас",
      ),
    ).toBeNull();
  });

  it("counts only words of letters towards the three words of a title matched alone", () => {
    expect(
      matchCover(
        [result({ title: "Ирий — 1", authors: ["Someone Else"] })],
        "Ирий — 1",
        "Sarah Smith",
      ),
    ).toBeNull();
  });

  it("does not match on the title alone when the title and the author share a script", () => {
    expect(
      matchCover(
        [result({ title: "A Court of Splintered Harmony", authors: ["John Doe"] })],
        "A Court of Splintered Harmony",
        "Sarah J. Maas",
      ),
    ).toBeNull();
  });
});

describe("matchingCovers", () => {
  it("keeps every cover of the same book once, in Google's order, and drops other books", () => {
    expect(
      matchingCovers(
        [
          result({ coverUrl: "https://books.google.com/b", title: "Тёмные руны: роман" }),
          result({ coverUrl: undefined, title: "Тёмные руны" }),
          result({ coverUrl: "https://books.google.com/other", title: "Лекс Раут. Чернокнижник" }),
          result({ coverUrl: "https://books.google.com/a", title: "Темные руны" }),
          result({ coverUrl: "https://books.google.com/b", title: "Тёмные руны" }),
        ],
        "Тёмные руны",
        "Сара Маас",
      ),
    ).toEqual(["https://books.google.com/b", "https://books.google.com/a"]);
  });
});

describe("coverQuery", () => {
  it("asks for the title and the author, within the search limit", () => {
    expect(coverQuery("Ирий", "Сара Дж. Маас")).toBe("Ирий Сара Дж. Маас");
    expect(coverQuery("x".repeat(250), "A")).toHaveLength(200);
  });
});
