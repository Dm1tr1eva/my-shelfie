const LOOKUP_SERIES_STATUSES = ["ongoing", "complete", "unknown"];
const LOOKUP_CONFIDENCE_LEVELS = ["high", "medium", "low"];
const LOOKUP_EDITIONS = ["original", "ru", "uk"];
const LOOKUP_ANSWER_VERSION = 2;

function isOutAnywhere(published) {
  return LOOKUP_EDITIONS.some((edition) => published[edition]);
}

function isOutEverywhere(published) {
  return LOOKUP_EDITIONS.every((edition) => published[edition]);
}

module.exports = {
  LOOKUP_SERIES_STATUSES,
  LOOKUP_CONFIDENCE_LEVELS,
  LOOKUP_EDITIONS,
  LOOKUP_ANSWER_VERSION,
  isOutAnywhere,
  isOutEverywhere,
};
