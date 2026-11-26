import type { Localized } from "../../core";
import type { auth as en } from "../en/auth";

export const auth: Localized<typeof en> = {
  common: {
    email: "Email",
    password: "Пароль",
    showPassword: "Показать пароль",
    hidePassword: "Скрыть пароль",
    somethingWrong: "Не получилось. Попробуйте ещё раз.",
  },
  login: {
    heading: "С возвращением",
    lead: "Войдите, чтобы открыть свои полки.",
    enterBoth: "Нужны email и пароль.",
    mismatch: "Email или пароль не подходят.",
    submit: "Войти",
    pending: "Входим…",
    newHere: "Впервые здесь?",
    create: "Создать аккаунт",
  },
  register: {
    heading: "Своя книжная полка",
    lead: "Аккаунт нужен, чтобы вести каталог книг.",
    name: "Имя",
    confirm: "Пароль ещё раз",
    hint: "Не меньше 8 символов.",
    submit: "Создать аккаунт",
    pending: "Создаём аккаунт…",
    agree: "Создавая аккаунт, вы соглашаетесь с",
    privacyNotice: "политикой конфиденциальности",
    already: "Уже есть аккаунт?",
    signIn: "Войти",
    enterName: "Нужно имя.",
    validEmail: "Нужен адрес вида name@example.com.",
    enterPassword: "Нужен пароль.",
    tooShort: "Нужно не меньше {min} символов, сейчас {length}.",
    tooLong: "Слишком длинный пароль.",
    noMatch: "Пароли не совпадают.",
    emailTaken: "На этот email уже есть аккаунт.",
    signInInstead: "Войти",
    checkFields: "Проверьте поля и попробуйте ещё раз.",
  },
};
