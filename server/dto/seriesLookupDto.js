const { LOOKUP_EDITIONS, isOutAnywhere } = require("../constants/seriesLookup");

function toSourceDto(url) {
  return { url, domain: new URL(url).hostname.replace(/^www\./, "") };
}

function toLookupBookDto(book) {
  return {
    number: book.number,
    title: book.title,
    released: isOutAnywhere(book.published),
    published: Object.fromEntries(
      LOOKUP_EDITIONS.map((edition) => [edition, book.published[edition]]),
    ),
    ...(book.expectedYear != null && { expectedYear: book.expectedYear }),
  };
}

function toSeriesLookupDto(outcome) {
  if (outcome.result === "unknown") {
    return { result: "unknown" };
  }

  const shared = {
    confidence: outcome.confidence,
    sources: outcome.sources.map(toSourceDto),
    ...(outcome.foundAs && {
      foundAs: { title: outcome.foundAs.title, author: outcome.foundAs.author },
    }),
  };

  if (outcome.result === "standalone") {
    return { result: "standalone", ...shared };
  }

  const { series } = outcome;
  return {
    result: "series",
    series: {
      name: series.name,
      ...(series.originalName && { originalName: series.originalName }),
      status: series.status,
      books: series.books.map(toLookupBookDto),
      ...(series.genres.length > 0 && { genres: series.genres }),
      ...(series.tropes.length > 0 && { tropes: series.tropes }),
      ...(series.age && { age: series.age }),
    },
    ...(outcome.number != null && { number: outcome.number }),
    ...shared,
  };
}

module.exports = { toSeriesLookupDto };
