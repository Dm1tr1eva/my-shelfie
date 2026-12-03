import type { Localized } from "../../core";
import type { shell as en } from "../en/shell";

export const shell: Localized<typeof en> = {
  nav: {
    main: "Головне меню",
    library: "Бібліотека",
    backTo: "Назад:",
    wishlist: "Вішліст",
    addBook: "Додати книжку",
    account: "Акаунт",
    signIn: "Увійти",
  },
  account: { logOut: "Вийти" },
  close: "Закрити",
  toast: { undo: "Скасувати", retry: "Повторити", dismiss: "Сховати" },
  labels: { inWishlist: "У вішлісті" },
  install: {
    button: "Встановити застосунок",
    iosTitle: "Встановити застосунок:",
    iosSteps: "натисніть «Поділитися», а потім «На початковий екран».",
  },
  footer: {
    tagline: "My Shelfie · pet-проєкт каталогу книжок",
    home: "Головна",
    source: "Вихідний код на GitHub",
    privacy: "Конфіденційність",
  },
  loading: {
    title: "Завантажуємо бібліотеку…",
    slow: "Застосунок прокидається після перерви, це може тривати до хвилини. Дякуємо за терпіння.",
  },
  language: { label: "Мова" },
  states: {
    tryAgain: "Спробувати ще раз",
    back: "Назад",
    notFoundText: "Можливо, це видалили або в посиланні помилка. Нічого не змінилося.",
    loadingShelves: "Завантажуємо полиці…",
    loading: "Завантажуємо…",
  },
  notFound: { title: "Сторінку не знайдено", back: "На головну" },
  titles: {
    library: "Бібліотека",
    wishlist: "Вішліст",
    add: "Додати книжку",
    details: "Деталі книжки",
    book: "Книжка",
    series: "Серія",
    login: "Вхід",
    register: "Реєстрація",
    privacy: "Конфіденційність",
    notFound: "Сторінку не знайдено",
  },
};
