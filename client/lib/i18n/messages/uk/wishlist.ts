import type { Localized } from "../../core";
import type { wishlist as en } from "../en/wishlist";

export const wishlist: Localized<typeof en> = {
  title: "Вішліст",
  search: "Пошук у вішлісті",
  loading: "Завантажуємо вішліст…",
  sections: "Розділи вішліста",
  noMatchHere: "У цьому розділі збігів немає. Подивіться в інших розділах.",
  groups: {
    continue: {
      title: "Продовжити серію",
      short: "Продовжити",
      empty: "Сюди потрапляють серії, у яких є книжки, але не всі.",
    },
    newSeries: {
      title: "Нові серії",
      short: "Нові",
      empty: "Сюди потрапляють серії, у яких ще немає жодної книжки.",
    },
    standalone: {
      title: "Окремі книжки",
      short: "Окремі",
      empty: "Сюди потрапляють бажані книжки поза серіями.",
    },
  },
  empty: {
    title: "У вішлісті поки порожньо",
    text: "Тут будуть бажанки",
  },
  loadError: {
    title: "Не вийшло завантажити вішліст",
    text: "Перевірте з’єднання й спробуйте ще раз.",
  },
  desire: {
    high: "Дуже хочу",
    normal: "Хочу",
    someday: "Коли-небудь",
    label: "Бажання: {level}. Натисніть, щоб змінити",
    changed: "{title}: {level}",
    failed: "Не вийшло змінити бажання для «{title}». Спробуйте ще раз.",
  },
  show: {
    one: "Показати {count} результат",
    few: "Показати {count} результати",
    many: "Показати {count} результатів",
    other: "Показати {count} результату",
  },
};
