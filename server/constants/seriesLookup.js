const LOOKUP_SERIES_STATUSES = ["ongoing", "complete", "unknown"];
const LOOKUP_CONFIDENCE_LEVELS = ["high", "medium", "low"];
const LOOKUP_EDITIONS = ["original", "ru", "uk"];
const LOOKUP_ANSWER_VERSION = 5;
const LOOKUP_GENRES = [
  "Fantasy",
  "Romantasy",
  "Romance",
  "Science fiction",
  "Mystery & thriller",
  "Horror",
  "Historical fiction",
  "Contemporary fiction",
  "Classics",
  "Young adult",
  "Non-fiction",
  "Poetry",
];
const LOOKUP_GENRES_MAX = 3;
const LOOKUP_TROPES_MAX = 8;
const LOOKUP_TROPE_MAX = 60;
const LOOKUP_TROPE_WORDS_MAX = 4;
const LOOKUP_AGE_MARKS = { 12: "12", 16: "16", 18: "18" };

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
  LOOKUP_GENRES,
  LOOKUP_GENRES_MAX,
  LOOKUP_TROPES_MAX,
  LOOKUP_TROPE_MAX,
  LOOKUP_TROPE_WORDS_MAX,
  LOOKUP_AGE_MARKS,
  isOutAnywhere,
  isOutEverywhere,
};
