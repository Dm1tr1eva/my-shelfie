import type { Localized } from "../../core";
import type { domain as en } from "../en/domain";

export const domain: Localized<typeof en> = {
  status: { want: "В планах", reading: "Читаю", read: "Прочитано", dropped: "Брошено" },
  statusAudio: { reading: "Слушаю", read: "Прослушано" },
  ownership: { owned: "В моей библиотеке", wanted: "Вишлист" },
  format: {
    paper: "Бумажная",
    ebook: "Электронная",
    audio: "Аудиокнига",
    paperBook: "Бумажная книга",
    ebookBook: "Электронная книга",
    audioBook: "Аудиокнига",
  },
  seriesStatus: {
    ongoing: "Выходит",
    readable: "Можно читать",
    complete: "Завершена",
    unknown: "Неизвестно",
  },
  seriesChoice: {
    ongoing: "Ещё выходит",
    readable: "Ещё выходит, но уже можно читать",
    complete: "Завершена",
    unknown: "Не знаю",
  },
  linkKind: {
    paper: "Бумажная",
    ebook: "Электронная",
    audio: "Аудио",
    online: "Читать онлайн",
  },
  linkKindShort: {
    paper: "Бумажная",
    ebook: "Электронная",
    audio: "Аудио",
    online: "Онлайн",
  },
  language: { ru: "Русский", uk: "Украинский", en: "Английский", misc: "Другой" },
  mood: {
    Gripping: "Захватывает",
    Cozy: "Уютно",
    Tense: "Напряжённо",
    Funny: "Смешно",
    Sad: "Грустно",
    Inspiring: "Вдохновляет",
  },
  recommend: { yes: "Да", maybe: "Может быть", no: "Нет" },
  genre: {
    Fantasy: "Фэнтези",
    Romantasy: "Романтическое фэнтези",
    Romance: "Любовный роман",
    "Science fiction": "Научная фантастика",
    "Mystery & thriller": "Детектив и триллер",
    Horror: "Ужасы",
    "Historical fiction": "Исторический роман",
    "Contemporary fiction": "Современная проза",
    Classics: "Классика",
    "Young adult": "Молодёжная проза",
    "Non-fiction": "Нон-фикшн",
    Poetry: "Поэзия",
  },
};
