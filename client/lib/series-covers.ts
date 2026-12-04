import type { BookSearchResult } from "./book-search";
import { normalizeName } from "./series-lookup";

export type FoundCover = { coverUrl: string; volumeId: string; year?: number };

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

function sameBook(title: string, author: string) {
  const wanted = normalizeName(title);
  const titleAlone =
    isCyrillic(title) !== isCyrillic(author) && wordsOf(title).length >= TITLE_ALONE_MIN_WORDS;

  return (result: BookSearchResult) => {
    const found = normalizeName(result.title);
    const byAuthor = sameTitle(found, wanted) && sharesAuthor(result.authors, author);
    const byTitle = titleAlone && found === wanted;
    return byAuthor || byTitle;
  };
}

export function matchCover(
  results: BookSearchResult[],
  title: string,
  author: string,
): FoundCover | null {
  const matches = sameBook(title, author);
  const result = results.find((item) => item.coverUrl && matches(item));
  if (!result?.coverUrl) return null;
  return {
    coverUrl: result.coverUrl,
    volumeId: result.volumeId,
    ...(result.year !== undefined && { year: result.year }),
  };
}

const EDITION_MARKS = [":", "(", " - ", " – ", " — ", ","];

function titleKey(text: string) {
  return normalizeName(text)
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function titleMatch(found: string, wanted: string): "exact" | "edition" | null {
  const key = titleKey(wanted);
  if (titleKey(found) === key) return "exact";
  const normalized = normalizeName(found);
  const edition = EDITION_MARKS.some((mark) => {
    const at = normalized.indexOf(mark);
    return at > 0 && titleKey(normalized.slice(0, at)) === key;
  });
  return edition ? "edition" : null;
}

function nameWords(name: string) {
  return wordsOf(name).filter((word) => word.length >= SURNAME_MIN);
}

function namesSurname(authors: string[], author: string) {
  const surnames = new Set(author.split(",").map(surnameOf));
  return authors.some((name) => nameWords(name).some((word) => surnames.has(word)));
}

function sameBookInCard(result: BookSearchResult, title: string, author: string) {
  const match = titleMatch(result.title, title);
  if (!match || result.authors.length === 0) return false;
  if (namesSurname(result.authors, author)) return true;
  return match === "exact" && isCyrillic(result.authors.join(" ")) !== isCyrillic(author);
}

export function coverChoices(results: BookSearchResult[], title: string, author: string) {
  const withCover = results.filter((result) => result.coverUrl);
  const same = withCover.filter((result) => sameBookInCard(result, title, author));
  const offered = same.length > 0 ? same : withCover;
  return {
    exact: same.length > 0,
    covers: [...new Set(offered.map((result) => result.coverUrl!))],
  };
}
