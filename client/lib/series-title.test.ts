import { describe, it, expect } from "vitest";
import { stripSeriesPrefix } from "./series-title";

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
  ])("takes the number marker off «Series. %s»", (rest, expected) => {
    expect(stripSeriesPrefix(`Series. ${rest}`, "Series")).toBe(expected);
  });

  it("keeps a marker that is not followed by a number", () => {
    expect(stripSeriesPrefix("Series. Книга перша. Имя", "Series")).toBe("Книга перша. Имя");
    expect(stripSeriesPrefix("Series. Book of Names", "Series")).toBe("Book of Names");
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
  });

  it("does not cut at a separator inside the title when the part before it is not the series", () => {
    expect(stripSeriesPrefix("Mr. Mercedes: Finders Keepers", "Mr. Mercedes")).toBe(
      "Finders Keepers",
    );
    expect(stripSeriesPrefix("Дюна: Мессия Дюны", "Мессия")).toBe("Дюна: Мессия Дюны");
    expect(stripSeriesPrefix("Ведьмакский путь: Имя", "Ведьмак")).toBe("Ведьмакский путь: Имя");
  });
});
