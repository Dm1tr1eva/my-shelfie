import type { Localized } from "../../core";
import type { shell as en } from "../en/shell";

export const shell: Localized<typeof en> = {
  nav: {
    main: "Главное меню",
    library: "Библиотека",
    backTo: "Назад:",
    wishlist: "Вишлист",
    addBook: "Добавить книгу",
    account: "Аккаунт",
    signIn: "Войти",
  },
  account: { logOut: "Выйти" },
  close: "Закрыть",
  toast: { undo: "Отменить", retry: "Повторить", dismiss: "Скрыть" },
  labels: { inWishlist: "В вишлисте" },
  install: {
    button: "Установить приложение",
    iosTitle: "Установить приложение:",
    iosSteps: "нажмите «Поделиться», затем «На экран „Домой“».",
  },
  footer: {
    tagline: "My Shelfie · pet-проект каталога книг",
    home: "Главная",
    source: "Исходный код на GitHub",
    privacy: "Конфиденциальность",
  },
  loading: {
    title: "Загружаем библиотеку…",
    slow: "Приложение просыпается после перерыва, это может занять до минуты. Спасибо за терпение.",
  },
  language: { label: "Язык" },
  states: {
    tryAgain: "Попробовать ещё раз",
    back: "Назад",
    notFoundText: "Возможно, это удалили или в ссылке ошибка. Ничего не изменилось.",
    loadingShelves: "Загружаем полки…",
    loading: "Загружаем…",
  },
  notFound: { title: "Страница не найдена", back: "На главную" },
  titles: {
    library: "Библиотека",
    wishlist: "Вишлист",
    add: "Добавить книгу",
    details: "Детали книги",
    book: "Книга",
    series: "Серия",
    login: "Вход",
    register: "Регистрация",
    privacy: "Конфиденциальность",
    notFound: "Страница не найдена",
  },
};
