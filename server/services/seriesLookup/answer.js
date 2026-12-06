const { z } = require("zod");
const {
  LOOKUP_SERIES_STATUSES,
  LOOKUP_CONFIDENCE_LEVELS,
  LOOKUP_EDITIONS,
  LOOKUP_GENRES,
  LOOKUP_GENRES_MAX,
  LOOKUP_TROPES_MAX,
  LOOKUP_TROPE_MAX,
  LOOKUP_TROPE_WORDS_MAX,
  LOOKUP_AGE_MARKS,
  isOutAnywhere,
} = require("../../constants/seriesLookup");

const MAX_SOURCES = 5;
const MAX_BOOKS = 60;
const TITLE_MAX = 150;
const BOOK_NUMBER_MAX = 1000;

const bookNumber = z.number().positive().max(BOOK_NUMBER_MAX);

const publishedFlag = z
  .boolean()
  .nullish()
  .transform((value) => value ?? false);

const publishedSchema = z.object(
  Object.fromEntries(LOOKUP_EDITIONS.map((edition) => [edition, publishedFlag])),
);

const answerBookSchema = z
  .object({
    number: bookNumber,
    title: z.string().trim().min(1).max(TITLE_MAX),
    published: z.unknown().optional(),
    expectedYear: z.number().int().min(1900).max(2200).nullable(),
  })
  .strict();

function withoutInvisibleCharacters(text) {
  return text.replace(/\p{Cc}+/gu, " ").replace(/\p{Cf}/gu, "");
}

const foundAsText = z
  .string()
  .transform(withoutInvisibleCharacters)
  .pipe(z.string().trim().min(1).max(TITLE_MAX));

const foundAsSchema = z.object({
  title: foundAsText,
  author: foundAsText,
});

function readsAsTag(trope) {
  return (
    !/[,;:.!?…，；：。！？]/u.test(trope) && trope.split(/\s+/u).length <= LOOKUP_TROPE_WORDS_MAX
  );
}

const tropeText = z
  .string()
  .transform(withoutInvisibleCharacters)
  .pipe(z.string().trim().min(1).max(LOOKUP_TROPE_MAX).refine(readsAsTag));

const answerSchema = z
  .object({
    foundAs: z.unknown().optional(),
    genres: z.unknown().optional(),
    tropes: z.unknown().optional(),
    age: z.unknown().optional(),
    series: z.string().trim().min(1).max(TITLE_MAX).nullable(),
    seriesOriginal: z.string().trim().min(1).max(TITLE_MAX).nullable(),
    number: bookNumber.nullable(),
    books: z.array(answerBookSchema).max(MAX_BOOKS),
    status: z.enum(LOOKUP_SERIES_STATUSES),
    confidence: z.enum(LOOKUP_CONFIDENCE_LEVELS),
    sources: z.array(z.string()).max(MAX_SOURCES),
  })
  .strict()
  .refine(
    (answer) =>
      answer.series !== null ||
      (answer.seriesOriginal === null && answer.number === null && answer.books.length === 0),
    { message: "A standalone answer carries no series, number or books" },
  )
  .refine(
    (answer) => new Set(answer.books.map((book) => book.number)).size === answer.books.length,
    { message: "Book numbers must be unique" },
  );

function comparableUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch (err) {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  url.hash = "";
  return url.href.replace(/^http:/, "https:").replace(/\/$/, "");
}

function verifiedSources(sources, searchedUrls) {
  const searched = new Set([...searchedUrls].map(comparableUrl).filter(Boolean));
  const kept = [];
  for (const source of sources) {
    const comparable = comparableUrl(source);
    if (comparable && searched.has(comparable) && !kept.includes(source)) {
      kept.push(source);
    }
  }
  return kept;
}

function readJsonObject(text) {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end < start) return undefined;

  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch (err) {
    return undefined;
  }
}

function withReadablePublished(books) {
  return books.flatMap((book) => {
    const published = publishedSchema.safeParse(book.published);
    return published.success ? [{ ...book, published: published.data }] : [];
  });
}

function withoutYearOnceOut(book) {
  return isOutAnywhere(book.published) ? { ...book, expectedYear: null } : book;
}

function listOf(value) {
  return Array.isArray(value) ? value : [];
}

function readGenres(value) {
  const kept = [];
  for (const item of listOf(value)) {
    if (typeof item !== "string") continue;
    const name = item.trim().toLowerCase();
    const genre = LOOKUP_GENRES.find((preset) => preset.toLowerCase() === name);
    if (genre && !kept.includes(genre)) kept.push(genre);
  }
  return kept.slice(0, LOOKUP_GENRES_MAX);
}

function readTropes(value) {
  const kept = [];
  for (const item of listOf(value)) {
    const trope = tropeText.safeParse(item);
    if (!trope.success) continue;
    const key = trope.data.toLowerCase();
    if (!kept.some((other) => other.toLowerCase() === key)) kept.push(trope.data);
  }
  return kept.slice(0, LOOKUP_TROPES_MAX);
}

function readAge(value) {
  return typeof value === "number" ? (LOOKUP_AGE_MARKS[value] ?? null) : null;
}

function parseAnswer(text, searchedUrls) {
  const parsed = answerSchema.safeParse(readJsonObject(text));
  if (!parsed.success) return null;

  const answer = parsed.data;
  const foundAs = foundAsSchema.safeParse(answer.foundAs);

  return {
    ...answer,
    foundAs: foundAs.success ? foundAs.data : null,
    genres: readGenres(answer.genres),
    tropes: readTropes(answer.tropes),
    age: readAge(answer.age),
    books: withReadablePublished(answer.books)
      .map(withoutYearOnceOut)
      .sort((a, b) => a.number - b.number),
    sources: verifiedSources(answer.sources, searchedUrls),
  };
}

module.exports = { parseAnswer, readGenres, readTropes };
