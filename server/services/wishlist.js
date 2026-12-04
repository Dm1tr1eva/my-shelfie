const { SERIES_NUMBER_MAX } = require("../constants/library");

function isOwned(book) {
  return book.ownership !== "wanted";
}

function stateOf(book) {
  return isOwned(book) ? "owned" : "wanted";
}

function hasNumber(book) {
  return book.seriesNumber !== undefined;
}

function byAge(a, b) {
  return new Date(a.createdAt) - new Date(b.createdAt);
}

function byNumberThenAge(a, b) {
  return (a.seriesNumber ?? Infinity) - (b.seriesNumber ?? Infinity) || byAge(a, b);
}

function distinct(values) {
  return [...new Set(values)];
}

function linkFacets(books) {
  const links = books.flatMap((book) => book.links);
  return {
    linkLanguages: distinct(links.flatMap((link) => link.languages)),
    linkKinds: distinct(links.map((link) => link.kind)),
  };
}

function segmentsOf(series, books) {
  const states = new Map();
  for (const book of books.filter(hasNumber)) {
    if (isOwned(book) || !states.has(book.seriesNumber)) {
      states.set(book.seriesNumber, stateOf(book));
    }
  }

  const known = [...states.keys(), ...series.expected.map((entry) => entry.number)];
  const last = Math.min(Math.max(series.totalBooks ?? 0, ...known), SERIES_NUMBER_MAX);
  const numbers = new Set(known);
  for (let number = 1; number <= last; number += 1) {
    numbers.add(number);
  }

  const numbered = [...numbers]
    .sort((a, b) => a - b)
    .map((number) => ({ number, state: states.get(number) ?? "missing" }));
  const unnumbered = books
    .filter((book) => !hasNumber(book))
    .sort(byAge)
    .map((book) => ({ number: null, state: stateOf(book) }));

  return [...numbered, ...unnumbered];
}

function seriesRow(series, books) {
  const cover = [...books].sort(byNumberThenAge).find((book) => book.coverUrl);

  return {
    type: "series",
    id: series.id,
    title: series.title,
    ...(series.author && { author: series.author }),
    status: series.status,
    desire: series.desire,
    ...(cover && { coverUrl: cover.coverUrl }),
    segments: segmentsOf(series, books),
    genres: series.genres,
    tropes: series.tropes,
    ...linkFacets(books.filter((book) => !isOwned(book))),
  };
}

function bookRow(book) {
  return {
    type: "book",
    id: book.id,
    title: book.title,
    author: book.author,
    desire: book.desire,
    ...(book.coverUrl && { coverUrl: book.coverUrl }),
    format: book.format,
    genres: book.genres,
    tropes: book.tropes,
    ...linkFacets([book]),
  };
}

function timeOf(date) {
  return new Date(date ?? 0).getTime() || 0;
}

function addedAt(series, books) {
  const wanted = books.filter((book) => !isOwned(book));
  const counted = wanted.length > 0 ? wanted : books;
  return Math.max(timeOf(series.createdAt), ...counted.map((book) => timeOf(book.createdAt)));
}

function newestFirst(a, b) {
  return b.addedAt - a.addedAt || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);
}

function sortedRows(entries) {
  return entries.sort(newestFirst).map((entry) => entry.row);
}

function group(key, items) {
  return { key, count: items.length, items };
}

function buildWishlist({ series, books }) {
  const booksBySeries = new Map(series.map((item) => [item.id, []]));
  const standalone = [];

  for (const book of books) {
    const shelf = book.seriesId ? booksBySeries.get(book.seriesId) : undefined;
    if (shelf) shelf.push(book);
    else if (!isOwned(book)) standalone.push(book);
  }

  const continuing = [];
  const fresh = [];
  for (const item of series) {
    const shelf = booksBySeries.get(item.id);
    const row = seriesRow(item, shelf);
    const entry = { id: row.id, addedAt: addedAt(item, shelf), row };

    if (!shelf.some(isOwned)) fresh.push(entry);
    else if (row.segments.some((segment) => segment.state !== "owned")) continuing.push(entry);
  }

  const loose = standalone.map((book) => ({
    id: book.id,
    addedAt: timeOf(book.createdAt),
    row: bookRow(book),
  }));

  return [
    group("continue", sortedRows(continuing)),
    group("newSeries", sortedRows(fresh)),
    group("standalone", sortedRows(loose)),
  ];
}

module.exports = { buildWishlist };
