const annotationDraftUsageRepository = require("../repositories/annotationDraftUsageRepository");
const annotationDraftProvider = require("./annotationDraft/provider");
const { readAnnotationDraftConfig } = require("../config/annotationDraft");
const { HttpError } = require("../errors/httpError");

const DAY_MS = 24 * 60 * 60 * 1000;
const USAGE_TTL_DAYS = 2;

function logModelCall(model, outcome) {
  const result = outcome.draft ? "draft" : `unknown:${outcome.reason}`;
  console.log("annotation_draft.model_call", JSON.stringify({ model, result, ...outcome.usage }));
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
