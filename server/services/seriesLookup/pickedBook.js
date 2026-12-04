const { isOutAnywhere } = require("../../constants/seriesLookup");

const NUMBER_WORDS = new Set([
  "книга",
  "книжка",
  "том",
  "часть",
  "частина",
  "book",
  "volume",
  "vol",
  "part",
]);
const ROMAN = /^[ivxlcdmіх]+$/u;
const DIGITS = /^\d+$/u;

function wordsOf(value) {
  const words = value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[’ʼ`´']/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
  return words === "" ? [] : words.split(" ");
}

function indexOfPhrase(words, phrase, from = 0) {
  for (let start = from; start + phrase.length <= words.length; start += 1) {
    if (phrase.every((word, offset) => words[start + offset] === word)) return start;
  }
  return -1;
}

function withoutPhrase(words, phrase) {
  if (phrase.length === 0) return words;
  const left = [...words];
  let at = indexOfPhrase(left, phrase);
  while (at >= 0) {
    left.splice(at, phrase.length);
    at = indexOfPhrase(left, phrase, at);
  }
  return left;
}

function withoutNumberMarkers(words) {
  return words.filter((word, index) => {
    if (DIGITS.test(word)) return false;
    if (NUMBER_WORDS.has(word)) {
      const next = words[index + 1];
      return !(next && (DIGITS.test(next) || ROMAN.test(next)));
    }
    const previous = words[index - 1];
    return !(ROMAN.test(word) && NUMBER_WORDS.has(previous));
  });
}

function onlyOne(books) {
  return books.length === 1 ? books[0].number : null;
}

function seriesNamesOf(series) {
  return [series.series, series.seriesOriginal].filter(Boolean).map(wordsOf);
}

function namesOnlyThisBook(picked, book, seriesNames) {
  const title = wordsOf(book.title);
  if (title.length === 0 || indexOfPhrase(picked, title) < 0) return false;

  const rest = seriesNames.reduce(withoutPhrase, withoutPhrase(picked, title));
  return withoutNumberMarkers(rest).length === 0;
}

function bookNamedIn(query, series) {
  const picked = wordsOf([query.title, query.subtitle].filter(Boolean).join(" "));
  const seriesNames = seriesNamesOf(series);
  return onlyOne(series.books.filter((book) => namesOnlyThisBook(picked, book, seriesNames)));
}

function onlyBookOutOfNamedSeries(query, series) {
  const title = wordsOf(query.title).join(" ");
  const named = seriesNamesOf(series).some((name) => name.join(" ") === title);
  if (!named) return null;
  return onlyOne(series.books.filter((book) => isOutAnywhere(book.published)));
}

function pickedNumber(query, series) {
  return bookNamedIn(query, series) ?? onlyBookOutOfNamedSeries(query, series);
}

function withPickedNumber(query, answer) {
  if (answer.series === null || answer.number !== null) return answer;

  const number = pickedNumber(query, answer);
  return number === null ? answer : { ...answer, number };
}

module.exports = { pickedNumber, withPickedNumber };
