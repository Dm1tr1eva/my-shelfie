const { isOutAnywhere } = require("../../constants/seriesLookup");

function comparable(value) {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[’ʼ`´']/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function contains(haystack, needle) {
  return needle !== "" && ` ${haystack} `.includes(` ${needle} `);
}

function onlyOne(books) {
  return books.length === 1 ? books[0].number : null;
}

function bookNamedIn(query, books) {
  const picked = comparable([query.title, query.subtitle].filter(Boolean).join(" "));
  return onlyOne(books.filter((book) => contains(picked, comparable(book.title))));
}

function onlyBookOutOfNamedSeries(query, answer) {
  const title = comparable(query.title);
  const names = [answer.series, answer.seriesOriginal].filter(Boolean).map(comparable);
  if (!names.includes(title)) return null;
  return onlyOne(answer.books.filter((book) => isOutAnywhere(book.published)));
}

function withPickedNumber(query, answer) {
  if (answer.series === null || answer.number !== null) return answer;

  const number = bookNamedIn(query, answer.books) ?? onlyBookOutOfNamedSeries(query, answer);
  return number === null ? answer : { ...answer, number };
}

module.exports = { withPickedNumber };
