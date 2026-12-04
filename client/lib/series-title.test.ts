import { describe, it, expect } from "vitest";
import { seriesTitles, stripSeriesPrefix } from "./series-title";

describe("stripSeriesPrefix", () => {
  it.each([
    ["Літопис Сірого Ордену. Пісня дібров", "Літопис Сірого Ордену", "Пісня дібров"],
    ["Літопис Сірого Ордену. Книжка 3. Пісня дібров", "Літопис Сірого Ордену", "Пісня дібров"],
    ["Ірій. Книга І. Гряде Велике Полювання", "Ірій", "Гряде Велике Полювання"],
    ["Ведьмак: Последнее желание", "Ведьмак", "Последнее желание"],
  ])("takes the series off «%s»", (title, series, expected) => {
    expect(stripSeriesPrefix(title, series)).toBe(expected);
  });

  it.each([
    ["Королевство шипов и роз", "Королевство шипов и роз"],
    ["Harry Potter and the Chamber of Secrets", "Harry Potter"],
    ["Дюна", "Дюна"],
  ])("leaves «%s» as it is in the series «%s»", (title, series) => {
    expect(stripSeriesPrefix(title, series)).toBe(title);
  });

  it("compares the series name ignoring case, ё, apostrophes and spaces", () => {
    expect(stripSeriesPrefix("ВЕДЬМАК:  Последнее желание", "ведьмак")).toBe("Последнее желание");
    expect(stripSeriesPrefix("Зелёная миля — Холодная гора", "Зеленая  миля")).toBe(
      "Холодная гора",
    );
    expect(stripSeriesPrefix("Сад Дерев’янка. Ліс", "Сад Дерев'янка")).toBe("Ліс");
  });

  it.each([". ", ": ", ", ", " — ", " – ", " - "])(
    "accepts «%s» between the series and the title",
    (separator) => {
      expect(stripSeriesPrefix(`Ведьмак${separator}Кровь эльфов`, "Ведьмак")).toBe("Кровь эльфов");
    },
  );

  it.each([
    ["Book 3: The Name", "The Name"],
    ["Том 2 — Имя", "Имя"],
    ["Частина ІІ. Ім'я", "Ім'я"],
    ["Часть XIV, Имя", "Имя"],
    ["Part iv. Name", "Name"],
    ["Volume 10. Name", "Name"],
    ["Книга Х. Имя", "Имя"],
    ["Книга И. Имя", "Имя"],
    ["Книга перша. Ім'я", "Ім'я"],
    ["Книга вторая: Имя", "Имя"],
    ["Том третий — Имя", "Имя"],
    ["Частина п’ята. Ім'я", "Ім'я"],
    ["Часть четвёртая. Имя", "Имя"],
    ["Book Two: Name", "Name"],
    ["Part First. Name", "Name"],
  ])("takes the number marker off «Series. %s»", (rest, expected) => {
    expect(stripSeriesPrefix(`Series. ${rest}`, "Series")).toBe(expected);
  });

  it("keeps a marker that is not followed by a number", () => {
    expect(stripSeriesPrefix("Series. Книга дракона. Имя", "Series")).toBe("Книга дракона. Имя");
    expect(stripSeriesPrefix("Series. Book of Names", "Series")).toBe("Book of Names");
  });

  it("reads «друг-» as an ordinal only in its Ukrainian forms", () => {
    expect(stripSeriesPrefix("S. Книга друга: Ім'я", "S")).toBe("Ім'я");
    expect(stripSeriesPrefix("S. Том другий. Ім'я", "S")).toBe("Ім'я");
    expect(stripSeriesPrefix("S. Видання друге. Ім'я", "S")).toBe("Видання друге. Ім'я");
    expect(stripSeriesPrefix("S. Частина друге. Ім'я", "S")).toBe("Ім'я");
    expect(stripSeriesPrefix("S. Книга другая: Имя", "S")).toBe("Книга другая: Имя");
    expect(stripSeriesPrefix("S. Том другой. Имя", "S")).toBe("Том другой. Имя");
    expect(stripSeriesPrefix("S. Часть другое. Имя", "S")).toBe("Часть другое. Имя");
  });

  it("keeps a number after a word that is not a marker", () => {
    expect(stripSeriesPrefix("Series. Аполлон 13. Имя", "Series")).toBe("Аполлон 13. Имя");
  });

  it("keeps a marker whose number runs on into the title without a separator", () => {
    expect(stripSeriesPrefix("Серия. Том 3 из 5", "Серия")).toBe("Том 3 из 5");
    expect(stripSeriesPrefix("Series. Part 1 of 3: Name", "Series")).toBe("Part 1 of 3: Name");
    expect(stripSeriesPrefix("Series. Part IV Name", "Series")).toBe("Part IV Name");
    expect(stripSeriesPrefix("Series. Том и Джерри", "Series")).toBe("Том и Джерри");
  });

  it("does not take a dot or a hyphen inside a word for a separator", () => {
    expect(stripSeriesPrefix("Spider-Man: Homecoming", "Spider")).toBe("Spider-Man: Homecoming");
    expect(stripSeriesPrefix("A.I. Apocalypse", "A")).toBe("A.I. Apocalypse");
  });

  it("leaves the title whole when nothing with a letter would be left", () => {
    expect(stripSeriesPrefix("Ірій. Книга 1", "Ірій")).toBe("Ірій. Книга 1");
    expect(stripSeriesPrefix("Ірій. Книга ІІ.", "Ірій")).toBe("Ірій. Книга ІІ.");
    expect(stripSeriesPrefix("Ірій. 1", "Ірій")).toBe("Ірій. 1");
    expect(stripSeriesPrefix("Тёмная империя. Книга третья", "Тёмная империя")).toBe(
      "Тёмная империя. Книга третья",
    );
  });

  it("does not cut at a separator inside the title when the part before it is not the series", () => {
    expect(stripSeriesPrefix("Mr. Mercedes: Finders Keepers", "Mr. Mercedes")).toBe(
      "Finders Keepers",
    );
    expect(stripSeriesPrefix("Дюна: Мессия Дюны", "Мессия")).toBe("Дюна: Мессия Дюны");
    expect(stripSeriesPrefix("Ведьмакский путь: Имя", "Ведьмак")).toBe("Ведьмакский путь: Имя");
  });
});

describe("seriesTitles", () => {
  it("joins the subtitle to a title that is just the series name, then keeps the whole when only a marker follows", () => {
    expect(
      seriesTitles(
        [
          { title: "Тёмная империя", subtitle: "Книга первая" },
          { title: "Темная Империя", subtitle: "Книга вторая" },
          { title: "Тёмная империя. Книга третья" },
        ],
        "Тёмная империя",
      ),
    ).toEqual([
      "Тёмная империя. Книга первая",
      "Темная Империя. Книга вторая",
      "Тёмная империя. Книга третья",
    ]);
  });

  it("takes the series name off a title joined with its subtitle when a name is left", () => {
    expect(seriesTitles([{ title: "Ведьмак", subtitle: "Последнее желание" }], "Ведьмак")).toEqual([
      "Последнее желание",
    ]);
  });

  it("ignores the subtitle of a title that is more than the series name", () => {
    expect(
      seriesTitles(
        [{ title: "Темная Империя 1", subtitle: "Третье королевство. Сарда" }],
        "Тёмная империя",
      ),
    ).toEqual(["Темная Империя 1"]);
  });

  it("keeps the whole title when the cut one would repeat another book added with it", () => {
    expect(seriesTitles([{ title: "Ведьмак: Сборник" }, { title: "Сборник" }], "Ведьмак")).toEqual([
      "Ведьмак: Сборник",
      "Сборник",
    ]);
    expect(
      seriesTitles([{ title: "Ведьмак: Сборник" }, { title: "Ведьмак. Сборник" }], "Ведьмак"),
    ).toEqual(["Ведьмак: Сборник", "Ведьмак. Сборник"]);
  });

  it("restores the title joined with its subtitle, not the bare one", () => {
    expect(seriesTitles([{ title: "S", subtitle: "Z" }, { title: "Z" }], "S")).toEqual([
      "S. Z",
      "Z",
    ]);
  });

  it("checks a restored title against the final titles until none repeats", () => {
    expect(seriesTitles([{ title: "S. Z" }, { title: "S. S. Z" }, { title: "Z" }], "S")).toEqual([
      "S. Z",
      "S. S. Z",
      "Z",
    ]);
  });

  it("keeps the whole title when the cut one would be the series name", () => {
    expect(seriesTitles([{ title: "Дюна: Дюна" }], "Дюна")).toEqual(["Дюна: Дюна"]);
  });

  it("does not cut a typed title, and counts it when looking for repeats", () => {
    expect(
      seriesTitles(
        [
          { title: "Ведьмак: Сборник", typedTitle: true },
          { title: "Ведьмак. Кровь эльфов" },
          { title: "Ведьмак. Сборник" },
          { title: "Сборник", typedTitle: true },
        ],
        "Ведьмак",
      ),
    ).toEqual(["Ведьмак: Сборник", "Кровь эльфов", "Ведьмак. Сборник", "Сборник"]);
  });
});
