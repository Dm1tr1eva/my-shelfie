import type { BookSearchResult } from "./book-search";
import { normalizeName } from "./series-lookup";

export type FoundCover = { coverUrl: string; volumeId: string };

const QUERY_MAX = 200;
const SURNAME_MIN = 3;
const TITLE_ALONE_MIN_WORDS = 3;
const SUBTITLE_MARKS = [":", " ("];

export function coverQuery(title: string, author: string) {
  return `${title} ${author}`.trim().slice(0, QUERY_MAX);
}

function wordsOf(text: string) {
  return normalizeName(text).match(/\p{L}+/gu) ?? [];
}

function surnameOf(name: string) {
  return wordsOf(name)
    .filter((word) => word.length >= SURNAME_MIN)
    .at(-1);
}

function isCyrillic(text: string) {
  return /\p{Script=Cyrillic}/u.test(text);
}

function sameTitle(found: string, wanted: string) {
  return found === wanted || SUBTITLE_MARKS.some((mark) => found.startsWith(wanted + mark));
}

function sharesAuthor(authors: string[], author: string) {
  const wanted = new Set(author.split(",").map(surnameOf));
  return authors.some((name) => {
    const surname = surnameOf(name);
    return surname !== undefined && wanted.has(surname);
  });
}

export function matchCover(
  results: BookSearchResult[],
  title: string,
  author: string,
): FoundCover | null {
  const wanted = normalizeName(title);
  const titleAlone =
    isCyrillic(title) !== isCyrillic(author) && wordsOf(title).length >= TITLE_ALONE_MIN_WORDS;

  for (const result of results) {
    if (!result.coverUrl) continue;
    const found = normalizeName(result.title);
    const byAuthor = sameTitle(found, wanted) && sharesAuthor(result.authors, author);
    const byTitle = titleAlone && found === wanted;
    if (byAuthor || byTitle) return { coverUrl: result.coverUrl, volumeId: result.volumeId };
  }
  return null;
}
