import type { Localized } from "../../core";
import type { domain as en } from "../en/domain";

export const domain: Localized<typeof en> = {
  status: { want: "У планах", reading: "Читаю", read: "Прочитано", dropped: "Покинуто" },
  statusAudio: { reading: "Слухаю", read: "Прослухано" },
  ownership: { owned: "У моїй бібліотеці", wanted: "Вішліст" },
  format: {
    paper: "Паперова",
    ebook: "Електронна",
    audio: "Аудіокнига",
    paperBook: "Паперова книжка",
    ebookBook: "Електронна книжка",
    audioBook: "Аудіокнига",
  },
  seriesStatus: {
    ongoing: "Виходить",
    readable: "Можна читати",
    complete: "Завершена",
    unknown: "Невідомо",
  },
  seriesChoice: {
    ongoing: "Ще виходить",
    readable: "Ще виходить, але вже можна читати",
    complete: "Завершена",
    unknown: "Не знаю",
  },
  linkKind: {
    paper: "Паперова",
    ebook: "Електронна",
    audio: "Аудіо",
    online: "Читати онлайн",
  },
  linkKindShort: {
    paper: "Паперова",
    ebook: "Електронна",
    audio: "Аудіо",
    online: "Онлайн",
  },
  language: { ru: "Російська", uk: "Українська", en: "Англійська", misc: "Інша" },
  mood: {
    Gripping: "Захоплює",
    Cozy: "Затишно",
    Tense: "Напружено",
    Funny: "Смішно",
    Sad: "Сумно",
    Inspiring: "Надихає",
  },
  recommend: { yes: "Так", maybe: "Можливо", no: "Ні" },
  genre: {
    Fantasy: "Фентезі",
    Romantasy: "Романтичне фентезі",
    Romance: "Любовний роман",
    "Science fiction": "Наукова фантастика",
    "Mystery & thriller": "Детектив і трилер",
    Horror: "Жахи",
    "Historical fiction": "Історичний роман",
    "Contemporary fiction": "Сучасна проза",
    Classics: "Класика",
    "Young adult": "Молодіжна проза",
    "Non-fiction": "Нон-фікшн",
    Poetry: "Поезія",
  },
};
