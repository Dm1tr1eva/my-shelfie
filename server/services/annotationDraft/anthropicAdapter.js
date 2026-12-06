const Anthropic = require("@anthropic-ai/sdk");
const { HttpError } = require("../../errors/httpError");
const {
  ANTHROPIC_API_URL,
  addUsage,
  collectSearchedUrls,
  finalText,
  hasFailedSearch,
  reasonForStop,
} = require("../seriesLookup/anthropicAdapter");
const { buildSystemPrompt, buildUserMessage } = require("./prompt");
const { readDraft } = require("./answer");

const MAX_TOKENS = 3000;
const MAX_SEARCHES = 3;
const TIMEOUT_MS = 45000;
const EFFORT = "medium";

const WEB_SEARCH_TOOL = {
  type: "web_search_20260318",
  name: "web_search",
  max_uses: MAX_SEARCHES,
  allowed_callers: ["direct"],
};

class AnnotationDraftUnavailableError extends HttpError {
  constructor() {
    super(502, "Annotation drafts are unavailable right now");
    this.name = "AnnotationDraftUnavailableError";
  }
}

function assertAnthropicConfigured() {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new HttpError(503, "Annotation drafts are not configured");
  }
}

function createDefaultClient() {
  assertAnthropicConfigured();
  const apiKey = process.env.ANTHROPIC_API_KEY;
  return new Anthropic({ apiKey, baseURL: ANTHROPIC_API_URL, maxRetries: 0, timeout: TIMEOUT_MS });
}

function createAnthropicDrafter({ model, client }) {
  async function send(params) {
    try {
      return await client.messages.create(params);
    } catch (err) {
      if (err instanceof Anthropic.APIError) {
        console.error(
          `Annotation draft provider failed: ${err.name} ${err.status ?? "no status"}`,
          err.message,
        );
        throw new AnnotationDraftUnavailableError();
      }
      throw err;
    }
  }

  async function draft(query) {
    const usage = { requests: 0, inputTokens: 0, outputTokens: 0, searches: 0 };
    const response = await send({
      model,
      max_tokens: MAX_TOKENS,
      output_config: { effort: EFFORT },
      system: buildSystemPrompt(),
      tools: [WEB_SEARCH_TOOL],
      messages: [{ role: "user", content: buildUserMessage(query) }],
    });
    addUsage(usage, response.usage);

    const stopped = reasonForStop(response.stop_reason);
    if (stopped) return { draft: null, reason: stopped, usage };
    if (hasFailedSearch(response.content)) return { draft: null, reason: "search_error", usage };

    const searchedUrls = new Set();
    collectSearchedUrls(response.content, searchedUrls);
    return { ...readDraft(finalText(response.content), searchedUrls, query.fields), usage };
  }

  return { draft };
}

function createAnthropicAnnotationDrafter({ model }) {
  return createAnthropicDrafter({ model, client: createDefaultClient() });
}

module.exports = {
  assertAnthropicConfigured,
  createAnthropicDrafter,
  createAnthropicAnnotationDrafter,
  AnnotationDraftUnavailableError,
};
