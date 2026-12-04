import { describe, it, expect } from "vitest";
import type { BookSearchResult } from "./book-search";
import googleSearches from "@/test/fixtures/google-cover-searches.json";
import { coverChoices, coverQuery, matchCover } from "./series-covers";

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

  it("brings the year of the result whose cover it takes", () => {
    expect(
      matchCover(
        [result({ volumeId: "acomaf", year: 2016 })],
        "Королевство гнева и тумана",
        "Сара Маас",
      ),
    ).toEqual({ coverUrl: "https://books.google.com/cover", volumeId: "acomaf", year: 2016 });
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

describe("coverChoices", () => {
  type Search = { title: string; author: string; results: BookSearchResult[] };
  const searches = googleSearches as Search[];

  function search(title: string) {
    return searches.find((entry) => entry.title === title)!;
  }

  function coversOf(entry: Search, keep: (item: BookSearchResult) => boolean) {
    return entry.results.filter((item) => item.coverUrl && keep(item)).map((item) => item.coverUrl);
  }

  it("offers a translation whose author Google writes in another script", () => {
    const russian = search("Гарри Поттер и философский камень");

    expect(coverChoices(russian.results, russian.title, russian.author)).toEqual({
      exact: true,
      covers: coversOf(russian, (item) => item.title === "Гарри Поттер и философский камень"),
    });
  });

  it("offers an edition whose title adds edition text, and drops other books and books about it", () => {
    const stone = search("Harry Potter and the Philosopher's Stone");
    const choices = coverChoices(stone.results, stone.title, stone.author);

    expect(choices.exact).toBe(true);
    expect(choices.covers).toEqual(
      coversOf(
        stone,
        (item) => item.title.startsWith(stone.title) && item.authors[0] === "J. K. Rowling",
      ),
    );
    expect(choices.covers).toHaveLength(3);
  });

  it("drops summaries and trivia books that name the title and the author", () => {
    const history = search("The Secret History");

    expect(coverChoices(history.results, history.title, history.author)).toEqual({
      exact: true,
      covers: coversOf(
        history,
        (item) => item.title === "The Secret History" && item.authors[0] === "Donna Tartt",
      ),
    });
  });

  it("takes an author in another script only for the exact title, not for a summary of it", () => {
    const russian = search("Гарри Поттер и философский камень");
    const summary = result({
      volumeId: "summary",
      coverUrl: "https://books.google.com/summary",
      title: "Гарри Поттер и философский камень: краткое содержание",
      authors: ["Bright Summaries"],
    });

    expect(coverChoices([...russian.results, summary], russian.title, russian.author)).toEqual({
      exact: true,
      covers: coversOf(russian, (item) => item.title === "Гарри Поттер и философский камень"),
    });
    expect(coverChoices([summary], russian.title, russian.author).exact).toBe(false);
  });

  it("does not take a namesake who shares only the first name", () => {
    const thorns = search("Королевство шипов и роз");
    const namesake = result({
      volumeId: "namesake",
      coverUrl: "https://books.google.com/namesake",
      title: "Королевство шипов и роз",
      authors: ["Сара Кейт"],
    });

    expect(coverChoices([...thorns.results, namesake], thorns.title, thorns.author)).toEqual({
      exact: true,
      covers: coversOf(thorns, (item) => item.title === "Королевство шипов и роз"),
    });
  });

  it("still takes the author written with a title, surname first or with a patronymic", () => {
    const war = search("Война и мир");
    const anna = search("Anna Karenina");

    expect(coverChoices(war.results, war.title, war.author)).toEqual({
      exact: true,
      covers: coversOf(
        war,
        (item) => item.title === "Война и мир" && item.authors.join(" ").includes("Толстой"),
      ),
    });
    expect(coverChoices(war.results, war.title, war.author).covers).toHaveLength(3);
    expect(coverChoices(anna.results, anna.title, anna.author)).toEqual({
      exact: true,
      covers: [
        ...new Set(
          coversOf(
            anna,
            (item) =>
              item.title.startsWith("Anna Karenina") && item.authors.join(" ").includes("Tolstoy"),
          ),
        ),
      ],
    });
    expect(
      anna.results.filter((item) => item.authors.includes("Tolstoy Leo") && item.coverUrl),
    ).toHaveLength(1);
  });

  it("takes a result that names only one of the book's authors", () => {
    const found = [
      result({
        coverUrl: "https://books.google.com/demon",
        title: "Демон в лесу",
        authors: ["Ли Бардуго"],
      }),
    ];

    expect(coverChoices(found, "Демон в лесу", "Ли Бардуго, Дэни Пендергаст")).toEqual({
      exact: true,
      covers: ["https://books.google.com/demon"],
    });
  });

  it("accepts the author written surname first", () => {
    const stone = search("Harry Potter and the Philosopher's Stone");

    expect(coverChoices(stone.results, stone.title, "Rowling, J.K.")).toEqual(
      coverChoices(stone.results, stone.title, stone.author),
    );
  });

  it("matches a title written with other punctuation, quotes or ё", () => {
    const found = [
      result({
        coverUrl: "https://books.google.com/a",
        title: "Темные руны",
        authors: ["Марина Суржевская"],
      }),
      result({
        coverUrl: "https://books.google.com/b",
        title: "Harry Potter & the Philosopher’s Stone",
        authors: ["J.K. Rowling"],
      }),
    ];

    expect(coverChoices(found, "Тёмные руны!", "Марина Суржевская").covers).toEqual([
      "https://books.google.com/a",
    ]);
    expect(
      coverChoices(found, "Harry Potter & the Philosopher's Stone.", "Rowling").covers,
    ).toEqual(["https://books.google.com/b"]);
  });

  it("offers every cover once, not marked exact, when no result is this book", () => {
    const runes = search("Темные руны");
    const mist = search("Королевство гнева и тумана");

    expect(coverChoices(runes.results, runes.title, runes.author)).toEqual({
      exact: false,
      covers: [...new Set(coversOf(runes, () => true))],
    });
    expect(coverChoices(mist.results, mist.title, mist.author)).toEqual({
      exact: false,
      covers: [...new Set(coversOf(mist, () => true))],
    });
  });

  it("keeps every cover of the same book once, in Google's order", () => {
    expect(
      coverChoices(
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
    ).toEqual({
      exact: true,
      covers: ["https://books.google.com/b", "https://books.google.com/a"],
    });
  });

  it("does not take a result with no author for this book", () => {
    expect(
      coverChoices(
        [result({ coverUrl: "https://books.google.com/a", title: "Ирий", authors: [] })],
        "Ирий",
        "Сара Маас",
      ),
    ).toEqual({ exact: false, covers: ["https://books.google.com/a"] });
  });

  it("offers nothing when no result has a cover", () => {
    expect(coverChoices([result({ coverUrl: undefined })], "Ирий", "Сара Маас")).toEqual({
      exact: false,
      covers: [],
    });
  });
});

describe("coverQuery", () => {
  it("asks for the title and the author, within the search limit", () => {
    expect(coverQuery("Ирий", "Сара Дж. Маас")).toBe("Ирий Сара Дж. Маас");
    expect(coverQuery("x".repeat(250), "A")).toHaveLength(200);
  });
});
