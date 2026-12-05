import type { Book } from "./books";
import type { Series } from "./series";
import { normalizeName } from "./series-lookup";
import { stripSeriesPrefix, wholeTitle } from "./series-title";

const NAME_WORD_MIN = 3;

export type ShelfQuery = { title: string; subtitle?: string; authors: string[] };

export function wordsOf(text: string) {
  return normalizeName(text).match(/\p{L}+/gu) ?? [];
}

export function isCyrillic(text: string) {
  return /\p{Script=Cyrillic}/u.test(text);
}

export function titleKey(text: string) {
  return normalizeName(text)
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export function surnameOf(name: string) {
  return wordsOf(name)
    .filter((word) => word.length >= NAME_WORD_MIN)
    .at(-1);
}

function nameWords(name: string) {
  return wordsOf(name).filter((word) => word.length >= NAME_WORD_MIN);
}

export function namesSurname(authors: string[], author: string) {
  const surnames = new Set(author.split(",").map(surnameOf));
  return authors.some((name) => nameWords(name).some((word) => surnames.has(word)));
}

function sameAuthor(authors: string[], author: string) {
  if (authors.length === 0) return false;
  return namesSurname(authors, author) || isCyrillic(authors.join(" ")) !== isCyrillic(author);
}

function titleKeys(title: string, seriesNames: string[]) {
  return new Set([
    titleKey(title),
    ...seriesNames.map((name) => titleKey(stripSeriesPrefix(title, name))),
  ]);
}

function queryTitle(query: ShelfQuery, seriesNames: string[]) {
  return (
    seriesNames.map((name) => wholeTitle(query, name)).find((title) => title !== query.title) ??
    query.title
  );
}

export function findOnShelf(
  books: Book[],
  series: Series[],
  query: ShelfQuery,
  foundSeries?: string,
) {
  const names = new Map(series.map((item) => [item.id, item.title]));
  const matches = books.filter((book) => {
    const own = book.seriesId ? names.get(book.seriesId) : undefined;
    const seriesNames = [own, foundSeries].filter((name): name is string => Boolean(name));
    const shelfKeys = titleKeys(book.title, seriesNames);
    const sameTitle = [...titleKeys(queryTitle(query, seriesNames), seriesNames)].some((key) =>
      shelfKeys.has(key),
    );
    return sameTitle && sameAuthor(query.authors, book.author);
  });
  return matches.find((book) => book.ownership === "owned") ?? matches[0];
}
