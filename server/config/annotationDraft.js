const { z } = require("zod");
const { readSeriesLookupConfig } = require("./seriesLookup");

const DEFAULT_DAILY_LIMIT = 30;

const envSchema = z.object({
  ANNOTATION_DRAFT_DAILY_LIMIT: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.coerce.number().int().min(0).max(1000).default(DEFAULT_DAILY_LIMIT),
  ),
});

function readAnnotationDraftConfig(env = process.env) {
  const parsed = envSchema.safeParse({
    ANNOTATION_DRAFT_DAILY_LIMIT: env.ANNOTATION_DRAFT_DAILY_LIMIT,
  });

  if (!parsed.success) {
    const problems = parsed.error.issues.map(
      (issue) => `${issue.path.join(".")}: ${issue.message}`,
    );
    throw new Error(`Invalid annotation draft configuration: ${problems.join("; ")}`);
  }

  return {
    model: readSeriesLookupConfig(env).model,
    dailyLimit: parsed.data.ANNOTATION_DRAFT_DAILY_LIMIT,
  };
}

module.exports = { readAnnotationDraftConfig };
