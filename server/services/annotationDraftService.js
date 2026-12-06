const annotationDraftUsageRepository = require("../repositories/annotationDraftUsageRepository");
const annotationDraftProvider = require("./annotationDraft/provider");
const { readAnnotationDraftConfig } = require("../config/annotationDraft");
const { HttpError } = require("../errors/httpError");

const DAY_MS = 24 * 60 * 60 * 1000;
const USAGE_TTL_DAYS = 2;

const FILLED_KEYS = { annotation: "text", genres: "genres", tropes: "tropes" };

function filledFields(draft) {
  return Object.keys(FILLED_KEYS).filter((field) => draft[FILLED_KEYS[field]] !== undefined);
}

function logModelCall(model, outcome) {
  const summary = outcome.draft
    ? { result: "draft", filled: filledFields(outcome.draft) }
    : { result: `unknown:${outcome.reason}` };
  console.log(
    "annotation_draft.model_call",
    JSON.stringify({ model, ...summary, ...outcome.usage }),
  );
}

async function draftAnnotation(userId, query, now = new Date()) {
  const { model, dailyLimit } = readAnnotationDraftConfig();
  annotationDraftProvider.assertConfigured();

  const day = now.toISOString().slice(0, 10);
  const expiresAt = new Date(now.getTime() + USAGE_TTL_DAYS * DAY_MS);
  const allowed = await annotationDraftUsageRepository.reserve(userId, day, dailyLimit, expiresAt);
  if (!allowed) throw new HttpError(429, "Daily annotation draft limit reached");

  const outcome = await annotationDraftProvider.draftAnnotation(query);
  logModelCall(model, outcome);

  return outcome.draft ? { result: "draft", ...outcome.draft } : { result: "unknown" };
}

module.exports = { draftAnnotation };
