const mongoose = require("mongoose");
const { dailyUsageSchema } = require("./dailyUsageSchema");

module.exports = mongoose.model("SeriesLookupUsage", dailyUsageSchema("series_lookup_usage"));
