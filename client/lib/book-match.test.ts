import { describe, it, expect } from "vitest";
import { book, series } from "@/test/helpers";
import type { Book } from "@/lib/books";
import type { Series } from "@/lib/series";
import { shelfMatcher, type ShelfQuery } from "./book-match";

function findOnShelf(books: Book[], shelfSeries: Series[], query: ShelfQuery, found?: string) {
  return shelfMatcher(books, shelfSeries)(query, found)?.book;
}

function strengthOf(shelfAuthor: string, authors: string[]) {
  const shelf = book({ title: "Дюна", author: shelfAuthor });
  return shelfMatcher([shelf], [])({ title: "Дюна", authors })?.strong;
}

const WITCHER = series({ id: "witcher", title: "Ведьмак" });
const EMPIRE = series({ id: "empire", title: "Тёмная империя" });

describe("findOnShelf", () => {
  it("finds a shelf book with the same title and an author sharing a name", () => {
    const shelf = book({ title: "Последнее желание", author: "Анджей Сапковский" });

    expect(
      findOnShelf([shelf], [], { title: "Последнее  ЖЕЛАНИЕ", authors: ["А. Сапковский"] }),
    ).toBe(shelf);
  });

  it("ignores punctuation, quotes and ё in the title", () => {
    const shelf = book({ title: "«Зелёная миля»", author: "Стивен Кинг" });

    expect(findOnShelf([shelf], [], { title: "Зеленая миля!", authors: ["Стивен Кинг"] })).toBe(
      shelf,
    );
  });

  it("does not take a title with a subtitle or another word for the same book", () => {
    const shelf = book({ title: "Дюна", author: "Фрэнк Герберт" });

    expect(
      findOnShelf([shelf], [], { title: "Дюна: Мессия Дюны", authors: ["Фрэнк Герберт"] }),
    ).toBeUndefined();
    expect(
      findOnShelf([shelf], [], { title: "Дюна 2", authors: ["Фрэнк Герберт"] }),
    ).toBeUndefined();
  });

  it("does not take the same title by another author in the same script", () => {
    const shelf = book({ title: "Дюна", author: "Фрэнк Герберт" });

    expect(findOnShelf([shelf], [], { title: "Дюна", authors: ["Иван Петров"] })).toBeUndefined();
    expect(findOnShelf([shelf], [], { title: "Дюна", authors: [] })).toBeUndefined();
  });

  it("takes the same title when the author is written in another script", () => {
    const shelf = book({ title: "Гарри Поттер и философский камень", author: "Дж. К. Роулинг" });

    expect(
      findOnShelf([shelf], [], {
        title: "Гарри Поттер и философский камень",
        authors: ["J. K. Rowling"],
      }),
    ).toBe(shelf);
  });

  it("takes the series name off either title, by the shelf book's series", () => {
    const short = book({ title: "Последнее желание", author: "Сапковский", seriesId: "witcher" });
    const long = book({
      title: "Ведьмак. Кровь эльфов",
      author: "Сапковский",
      seriesId: "witcher",
    });

    expect(
      findOnShelf([short], [WITCHER], {
        title: "Ведьмак: Последнее желание",
        authors: ["Анджей Сапковский"],
      }),
    ).toBe(short);
    expect(
      findOnShelf([long], [WITCHER], { title: "Кровь эльфов", authors: ["Анджей Сапковский"] }),
    ).toBe(long);
  });

  it("takes the series name off by the series a lookup found, for a book shelved without one", () => {
    const shelf = book({ title: "Ведьмак: Последнее желание", author: "Сапковский" });

    expect(
      findOnShelf([shelf], [], { title: "Последнее желание", authors: ["Сапковский"] }),
    ).toBeUndefined();
    expect(
      findOnShelf([shelf], [], { title: "Последнее желание", authors: ["Сапковский"] }, "Ведьмак"),
    ).toBe(shelf);
  });

  it("joins the subtitle to a title that is only the series name, as a save does", () => {
    const second = book({
      title: "Тёмная империя. Книга вторая",
      author: "Елена Звёздная",
      seriesId: "empire",
    });
    const first = book({ title: "Тёмная империя", author: "Елена Звёздная", seriesId: "empire" });

    expect(
      findOnShelf([first, second], [EMPIRE], {
        title: "Темная империя",
        subtitle: "Книга вторая",
        authors: ["Елена Звездная"],
      }),
    ).toBe(second);
    expect(
      findOnShelf([first], [EMPIRE], {
        title: "Тёмная империя",
        subtitle: "Книга вторая",
        authors: ["Елена Звёздная"],
      }),
    ).toBeUndefined();
  });

  it("ignores the subtitle of a title that is not a series name", () => {
    const shelf = book({ title: "Дюна", author: "Фрэнк Герберт" });

    expect(
      findOnShelf([shelf], [], { title: "Дюна", subtitle: "роман", authors: ["Фрэнк Герберт"] }),
    ).toBe(shelf);
  });

  it("prefers a library book to a wishlist one, and otherwise the first on the shelf", () => {
    const wanted = book({ title: "Дюна", author: "Герберт", ownership: "wanted" });
    const owned = book({ title: "Дюна", author: "Герберт", ownership: "owned" });
    const alsoWanted = book({ title: "Дюна", author: "Герберт", ownership: "wanted" });
    const query = { title: "Дюна", authors: ["Фрэнк Герберт"] };

    expect(findOnShelf([wanted, owned], [], query)).toBe(owned);
    expect(findOnShelf([wanted, alsoWanted], [], query)).toBe(wanted);
  });

  it("calls a match strong only when each side's surname is among the other's names", () => {
    expect(strengthOf("Анджей Сапковский", ["А. Сапковский"])).toBe(true);
    expect(strengthOf("Сапковский", ["Анджей Сапковский"])).toBe(true);
    expect(strengthOf("Сапковский Анджей", ["Анджей Сапковский"])).toBe(true);
    expect(strengthOf("Иванова Мария", ["Мария Петрова"])).toBe(false);
    expect(strengthOf("Ли Бардуго", ["Leigh Bardugo"])).toBe(false);
    expect(strengthOf("Иван Петров", ["Leigh Bardugo"])).toBe(false);
  });

  it("prefers a strong match to a weak one, even a weak one in the library", () => {
    const weak = book({ title: "Дюна", author: "Иванова Мария", ownership: "owned" });
    const strong = book({ title: "Дюна", author: "Мария Петрова", ownership: "wanted" });

    expect(shelfMatcher([weak, strong], [])({ title: "Дюна", authors: ["Мария Петрова"] })).toEqual(
      { book: strong, strong: true },
    );
  });

  it("matches with the same shelf after the query changes, and by a found series it did not see before", () => {
    const shelf = book({ title: "Ведьмак: Последнее желание", author: "Сапковский" });
    const find = shelfMatcher([shelf], []);

    expect(find({ title: "Дюна", authors: ["Сапковский"] })).toBeUndefined();
    expect(find({ title: "Последнее желание", authors: ["Сапковский"] }, "Ведьмак")?.book).toBe(
      shelf,
    );
    expect(find({ title: "Последнее желание", authors: ["Сапковский"] })).toBeUndefined();
    expect(
      find({ title: "Последнее желание", authors: ["Сапковский"] }, "Другая серия"),
    ).toBeUndefined();
  });

  it("leaves out the books of a series it is told to skip", () => {
    const inOwn = book({ title: "Дюна", author: "Фрэнк Герберт", seriesId: "own" });
    const find = shelfMatcher([inOwn], [series({ id: "own", title: "Хроники Дюны" })]);
    const query = { title: "Дюна", authors: ["Фрэнк Герберт"] };

    expect(find(query, undefined, "own")).toBeUndefined();
    expect(find(query, undefined, "other")?.book).toBe(inOwn);
  });
});
