import type { Localized } from "../../core";
import type { wishlist as en } from "../en/wishlist";

export const wishlist: Localized<typeof en> = {
  title: "Вишлист",
  search: "Поиск по вишлисту",
  loading: "Загружаем вишлист…",
  sections: "Разделы вишлиста",
  noMatchHere: "В этом разделе совпадений нет. Посмотрите в других разделах.",
  groups: {
    continue: {
      title: "Продолжить серию",
      short: "Продолжить",
      empty: "Сюда попадают серии, в которых есть книги, но не все.",
    },
    newSeries: {
      title: "Новые серии",
      short: "Новые",
      empty: "Сюда попадают серии, в которых пока нет ни одной книги.",
    },
    standalone: {
      title: "Отдельные книги",
      short: "Отдельные",
      empty: "Сюда попадают желаемые книги вне серий.",
    },
  },
  empty: {
    title: "В вишлисте пока пусто",
    text: "Здесь будут желаемые книги",
  },
  loadError: {
    title: "Не получилось загрузить вишлист",
    text: "Проверьте подключение и попробуйте ещё раз.",
  },
  desire: {
    high: "Очень хочу",
    normal: "Хочу",
    someday: "Когда-нибудь",
    label: "Желание: {level}. Нажмите, чтобы сменить",
    changed: "{title}: {level}",
    failed: "Не получилось изменить желание для «{title}». Попробуйте ещё раз.",
  },
  show: {
    one: "Показать {count} результат",
    few: "Показать {count} результата",
    many: "Показать {count} результатов",
    other: "Показать {count} результата",
  },
};
