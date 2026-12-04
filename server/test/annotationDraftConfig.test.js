const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const { readAnnotationDraftConfig } = require("../config/annotationDraft");

describe("annotation draft configuration", () => {
  it("defaults to the series lookup's model and thirty drafts a day", () => {
    assert.deepEqual(readAnnotationDraftConfig({}), {
      model: "claude-haiku-5-5",
      dailyLimit: 30,
    });
  });

  it("treats an empty limit as unset", () => {
    assert.deepEqual(
      readAnnotationDraftConfig({ ANNOTATION_DRAFT_DAILY_LIMIT: "" }),
      readAnnotationDraftConfig({}),
    );
  });

  it("takes its own limit, zero included, and the series lookup's model", () => {
    const config = readAnnotationDraftConfig({
      ANNOTATION_DRAFT_DAILY_LIMIT: "0",
      SERIES_LOOKUP_DAILY_LIMIT: "7",
      SERIES_LOOKUP_MODEL: "claude-sonnet-5-5",
    });

    assert.deepEqual(config, { model: "claude-sonnet-5-5", dailyLimit: 0 });
  });

  it("refuses a limit that is not a whole number from 0 to 1000", () => {
    for (const value of ["ten", "2.5", "-1", "1001"]) {
      assert.throws(
        () => readAnnotationDraftConfig({ ANNOTATION_DRAFT_DAILY_LIMIT: value }),
        /ANNOTATION_DRAFT_DAILY_LIMIT/,
      );
    }
  });

  it("does not read the API key, so it can never appear in the config", () => {
    const config = readAnnotationDraftConfig({ ANTHROPIC_API_KEY: "sk-ant-secret" });

    assert.ok(!JSON.stringify(config).includes("sk-ant-secret"));
  });
});
