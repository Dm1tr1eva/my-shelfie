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

type AuthorNames = { surnames: string[]; words: Set<string>; cyrillic: boolean };

function authorNames(names: string[]): AuthorNames {
  return {
    surnames: names.map(surnameOf).filter((word): word is string => Boolean(word)),
    words: new Set(names.flatMap(nameWords)),
    cyrillic: isCyrillic(names.join(" ")),
  };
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

export type ShelfMatch = { book: Book; strong: boolean };

export function shelfMatcher(books: Book[], series: Series[]) {
  const names = new Map(series.map((item) => [item.id, item.title]));
  const shelf = books.map((book) => {
    const own = book.seriesId ? names.get(book.seriesId) : undefined;
    return {
      book,
      own,
      keys: titleKeys(book.title, own ? [own] : []),
      author: authorNames(book.author.split(",")),
    };
  });
  const strippedBy = new Map<string, string[]>();

  function strippedKeys(found: string) {
    const known = strippedBy.get(found);
    if (known) return known;
    const keys = books.map((book) => titleKey(stripSeriesPrefix(book.title, found)));
    strippedBy.set(found, keys);
    return keys;
  }

  return (
    query: ShelfQuery,
    foundSeries?: string,
    exceptSeriesId?: string,
  ): ShelfMatch | undefined => {
    if (query.authors.length === 0) return undefined;
    const asked = authorNames(query.authors);
    const found = foundSeries ? strippedKeys(foundSeries) : undefined;
    const askedKeys = new Map<string, Set<string>>();

    function askedFor(seriesNames: string[]) {
      const id = JSON.stringify(seriesNames);
      const known = askedKeys.get(id);
      if (known) return known;
      const keys = titleKeys(queryTitle(query, seriesNames), seriesNames);
      askedKeys.set(id, keys);
      return keys;
    }

    const matches = shelf.flatMap((entry, index): ShelfMatch[] => {
      if (exceptSeriesId && entry.book.seriesId === exceptSeriesId) return [];
      const seriesNames = [entry.own, foundSeries].filter((name): name is string => Boolean(name));
      const sameTitle = [...askedFor(seriesNames)].some(
        (key) => entry.keys.has(key) || found?.[index] === key,
      );
      if (!sameTitle) return [];
      const named = entry.author.surnames.some((surname) => asked.words.has(surname));
      if (!named && asked.cyrillic === entry.author.cyrillic) return [];
      const namesBack = asked.surnames.some((surname) => entry.author.words.has(surname));
      return [{ book: entry.book, strong: named && namesBack }];
    });
    const owned = (match: ShelfMatch) => match.book.ownership === "owned";
    return (
      matches.find((match) => match.strong && owned(match)) ??
      matches.find((match) => match.strong) ??
      matches.find(owned) ??
      matches[0]
    );
  };
}
