import type { Localized } from "../../core";
import type { auth as en } from "../en/auth";

export const auth: Localized<typeof en> = {
  common: {
    email: "Email",
    password: "Пароль",
    showPassword: "Показати пароль",
    hidePassword: "Сховати пароль",
    somethingWrong: "Не вийшло. Спробуйте ще раз.",
  },
  login: {
    heading: "З поверненням",
    lead: "Увійдіть, щоб відкрити свої полиці.",
    enterBoth: "Потрібні email і пароль.",
    mismatch: "Email або пароль не підходять.",
    submit: "Увійти",
    pending: "Входимо…",
    newHere: "Уперше тут?",
    create: "Створити акаунт",
  },
  register: {
    heading: "Моя книжкова полиця",
    lead: "Акаунт потрібен, щоб вести каталог книжок.",
    name: "Ім’я",
    confirm: "Пароль ще раз",
    hint: "Щонайменше 8 символів.",
    submit: "Створити акаунт",
    pending: "Створюємо акаунт…",
    agree: "Створюючи акаунт, ви погоджуєтеся з",
    privacyNotice: "політикою конфіденційності",
    already: "Уже маєте акаунт?",
    signIn: "Увійти",
    enterName: "Потрібне ім’я.",
    validEmail: "Потрібна адреса на кшталт name@example.com.",
    enterPassword: "Потрібен пароль.",
    tooShort: "Потрібно щонайменше {min} символів, зараз {length}.",
    tooLong: "Занадто довгий пароль.",
    noMatch: "Паролі не збігаються.",
    emailTaken: "На цей email уже є акаунт.",
    signInInstead: "Увійти",
    checkFields: "Перевірте поля й спробуйте ще раз.",
  },
};
