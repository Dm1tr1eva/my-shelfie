import { normalizeName } from "./series-lookup";

export type SeriesBookTitle = { title: string; subtitle?: string; typedTitle?: boolean };

const JOIN = String.raw`[.:,]\s+|\s+[—–-]\s+`;
const SEPARATOR = new RegExp(JOIN, "gu");
const MARKER = new RegExp(String.raw`^(\p{L}+)\s+([\p{L}\d'’]+)(?:${JOIN}|[.:,]?$)`, "u");
const MARKER_WORDS = new Set([
  "книга",
  "книжка",
  "book",
  "том",
  "частина",
  "часть",
  "part",
  "volume",
]);
const NUMERAL = /^(?:\d+|[IVXLCDMІХИ]+)$/iu;
const ORDINAL =
  /^(?:(?:перв|втор|трет|четверт|пят|п'ят|шест|шост|седьм|сьом|восьм|девят|дев'ят|десят|перш)(?:ая|ый|ой|ое|ья|ий|ье|а|е|я|ій|є)|друг(?:а|е|ий)|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|one|two|three|four|five|six|seven|eight|nine|ten)$/u;

function isNumber(word: string) {
  return NUMERAL.test(word) || ORDINAL.test(normalizeName(word));
}

function withoutMarker(rest: string) {
  const marker = MARKER.exec(rest);
  if (!marker || !MARKER_WORDS.has(marker[1].toLowerCase()) || !isNumber(marker[2])) return rest;
  return rest.slice(marker[0].length);
}

export function stripSeriesPrefix(title: string, seriesTitle: string) {
  const series = normalizeName(seriesTitle);
  for (const separator of title.matchAll(SEPARATOR)) {
    if (normalizeName(title.slice(0, separator.index)) !== series) continue;
    const rest = withoutMarker(title.slice(separator.index + separator[0].length));
    return /\p{L}/u.test(rest) ? rest : title;
  }
  return title;
}

export function wholeTitle({ title, subtitle }: SeriesBookTitle, seriesTitle: string) {
  return subtitle && normalizeName(title) === normalizeName(seriesTitle)
    ? `${title}. ${subtitle}`
    : title;
}

export function seriesTitles(books: SeriesBookTitle[], seriesTitle: string) {
  const series = normalizeName(seriesTitle);
  const whole = books.map((book) => wholeTitle(book, seriesTitle));
  const titles = books.map((book, index) =>
    book.typedTitle ? whole[index] : stripSeriesPrefix(whole[index], seriesTitle),
  );
  let changed = true;
  while (changed) {
    changed = false;
    const keys = titles.map(normalizeName);
    titles.forEach((title, index) => {
      const repeats =
        keys[index] === series || keys.some((key, other) => other !== index && key === keys[index]);
      if (repeats && title !== whole[index]) {
        titles[index] = whole[index];
        changed = true;
      }
    });
  }
  return titles;
}
