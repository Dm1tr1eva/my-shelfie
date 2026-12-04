const mongoose = require("mongoose");
const { dailyUsageSchema } = require("./dailyUsageSchema");

module.exports = mongoose.model("AnnotationDraftUsage", dailyUsageSchema("annotation_draft_usage"));
