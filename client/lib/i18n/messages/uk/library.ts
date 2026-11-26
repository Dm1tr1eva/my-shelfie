import type { Localized } from "../../core";
import type { library as en } from "../en/library";

export const library: Localized<typeof en> = {
  title: "Бібліотека",
  searchAll: "Назва, автор або серія",
  shelf: {
    notPartOfSeries: "Поза серіями",
    notInCatalogue: "Немає в каталозі",
    add: "+ додати",
    gapLabel: "Додати {range} до «{series}», немає в каталозі",
    gapLabelWithYear: "Додати {range} до «{series}», немає в каталозі, не раніше {year}",
    notBefore: "Не раніше {year}",
    more: "ще",
    moreLabel: "Ще {count} у серії «{series}»",
  },
  panel: {
    reset: "Скинути",
    have: { owned: "Є" },
    age: { none: "Не вказано" },
    rating: { low: "★ 3 і нижче", none: "Без оцінки" },
    group: {
      have: "У мене",
      reading: "Статус",
      format: "Формат",
      genre: "Жанр",
      age: "Вік",
      trope: "Тропи",
      author: "Автор",
      status: "Статус серії",
      language: "Мова посилання",
      kind: "Тип посилання",
      rating: "Оцінка",
    },
    chip: { age: "Вік: {value}", language: "Мова посилання: {value}" },
  },
  loadError: {
    title: "Не вийшло завантажити книжки",
    text: "Перевірте з’єднання й спробуйте ще раз.",
  },
  noMatch: {
    title: "Нічого не знайшлося",
    query: "За запитом «{query}» тут нічого немає.",
    queryAndFilters: "За запитом «{query}» із цими фільтрами тут нічого немає.",
    filters: "Тут нічого не відповідає цим фільтрам.",
  },
  emptyLibrary: {
    title: "У бібліотеці поки порожньо",
    text: "Додайте книжки, які вже маєте, і ті, які хочеться мати, — вони стануть тут на полиці.",
  },
  standalone: {
    title: "Окремі книжки",
  },
  rating: "Оцінка: {rating} з 5",
  progress: {
    own: "Є {owned} з {total}",
  },
  filters: {
    title: "Фільтри",
    withCount: "Фільтри · {count}",
    nothingFound: "Нічого не знайшлося.",
    more: "ще {count}",
    show: {
      one: "Показати {count} книжку",
      few: "Показати {count} книжки",
      many: "Показати {count} книжок",
      other: "Показати {count} книжки",
    },
    remove: "Прибрати фільтр «{label}»",
    searchForOne: {
      trope: "Знайти троп",
    },
    chip: {
      status: "Серія: {value}",
      kind: "Посилання: {value}",
    },
  },
};
