const SeriesLookupUsage = require("../models/seriesLookupUsage");
const { createDailyUsageRepository } = require("./dailyUsageRepository");

module.exports = createDailyUsageRepository(SeriesLookupUsage);
