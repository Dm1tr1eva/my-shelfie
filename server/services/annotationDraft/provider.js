const { readAnnotationDraftConfig } = require("../../config/annotationDraft");
const {
  assertAnthropicConfigured,
  createAnthropicAnnotationDrafter,
} = require("./anthropicAdapter");

function assertConfigured() {
  assertAnthropicConfigured();
}

function draftAnnotation(query) {
  const { model } = readAnnotationDraftConfig();
  return createAnthropicAnnotationDrafter({ model }).draft(query);
}

module.exports = { assertConfigured, draftAnnotation };
