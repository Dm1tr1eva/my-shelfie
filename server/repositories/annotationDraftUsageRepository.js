const AnnotationDraftUsage = require("../models/annotationDraftUsage");
const { createDailyUsageRepository } = require("./dailyUsageRepository");

module.exports = createDailyUsageRepository(AnnotationDraftUsage);
