const { z } = require("zod");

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

const answerSchema = z
  .object({
    foundAs: z.unknown().optional(),
    text: z.string().transform(asPlainLine).pipe(z.string().max(MAX_TEXT)).nullable(),
    sources: z.array(z.string()).max(MAX_SOURCES),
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

function readDraft(text, searchedUrls) {
  const parsed = answerSchema.safeParse(readJsonObject(text));
  if (!parsed.success) return { draft: null, reason: "invalid_answer" };

  const answer = parsed.data;
  const foundAs = foundAsSchema.safeParse(answer.foundAs);
  if (!foundAs.success || !answer.text) return { draft: null, reason: "not_found" };

  const sources = verifiedSources(answer.sources, searchedUrls);
  if (sources.length === 0) return { draft: null, reason: "no_source" };

  return { draft: { text: answer.text, foundAs: foundAs.data, sources }, reason: null };
}

module.exports = { readDraft };
