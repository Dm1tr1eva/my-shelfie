const { z } = require("zod");
const { readGenres, readTropes } = require("../seriesLookup/answer");

const MAX_SOURCES = 5;
const MAX_TEXT = 1000;
const NAME_MAX = 150;

function asPlainLine(text) {
  return text
    .replace(/\p{Cc}+/gu, " ")
    .replace(/\p{Cf}/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

const foundAsText = z.string().transform(asPlainLine).pipe(z.string().min(1).max(NAME_MAX));

const foundAsSchema = z.object({ title: foundAsText, author: foundAsText });

const textSchema = z
  .string()
  .transform(asPlainLine)
  .pipe(z.string().max(MAX_TEXT))
  .nullable()
  .optional();

const answerSchema = z
  .object({
    foundAs: z.unknown().optional(),
    text: z.unknown().optional(),
    sources: z.array(z.string()).max(MAX_SOURCES),
    genres: z.unknown().optional(),
    tropes: z.unknown().optional(),
  })
  .strict();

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
  const kept = new Map();
  for (const source of sources) {
    const comparable = comparableUrl(source);
    if (comparable && searched.has(comparable) && !kept.has(comparable)) {
      kept.set(comparable, source);
    }
  }
  return [...kept.values()];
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

function filledFields(answer, fields, text) {
  const filled = {};
  if (fields.includes("annotation") && text) filled.text = text;
  if (fields.includes("genres")) {
    const genres = readGenres(answer.genres);
    if (genres.length > 0) filled.genres = genres;
  }
  if (fields.includes("tropes")) {
    const tropes = readTropes(answer.tropes);
    if (tropes.length > 0) filled.tropes = tropes;
  }
  return filled;
}

function readDraft(text, searchedUrls, fields) {
  const parsed = answerSchema.safeParse(readJsonObject(text));
  if (!parsed.success) return { draft: null, reason: "invalid_answer" };

  const answer = parsed.data;
  const annotationText = fields.includes("annotation") ? textSchema.safeParse(answer.text) : null;
  if (annotationText && !annotationText.success) return { draft: null, reason: "invalid_answer" };
  const foundAs = foundAsSchema.safeParse(answer.foundAs);
  if (!foundAs.success) return { draft: null, reason: "not_found" };

  const sources = verifiedSources(answer.sources, searchedUrls);
  if (sources.length === 0) return { draft: null, reason: "no_source" };

  return {
    draft: {
      foundAs: foundAs.data,
      sources,
      ...filledFields(answer, fields, annotationText?.data),
    },
    reason: null,
  };
}

module.exports = { readDraft };
