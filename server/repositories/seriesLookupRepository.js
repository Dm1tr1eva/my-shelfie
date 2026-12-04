const SeriesLookup = require("../models/seriesLookup");
const SeriesLookupBook = require("../models/seriesLookupBook");
const { LOOKUP_ANSWER_VERSION } = require("../constants/seriesLookup");

const CURRENT = { version: LOOKUP_ANSWER_VERSION };

async function findBook(bookKey, now) {
  return SeriesLookupBook.findOne({ bookKey, ...CURRENT, expiresAt: { $gt: now } }).lean();
}

async function findSeriesById(seriesLookupId, now) {
  return SeriesLookup.findOne({ _id: seriesLookupId, ...CURRENT, expiresAt: { $gt: now } }).lean();
}

async function findSeriesByTitle(titleKey, authorKeys, now) {
  return SeriesLookup.findOne({
    titleKeys: titleKey,
    authorKeys: { $in: authorKeys },
    ...CURRENT,
    expiresAt: { $gt: now },
  })
    .sort({ updatedAt: -1 })
    .lean();
}

const DUPLICATE_KEY = 11000;

async function saveSeriesUnlessFresh(seriesKey, data, now) {
  try {
    return await SeriesLookup.findOneAndUpdate(
      {
        seriesKey,
        $or: [{ expiresAt: { $lte: now } }, { version: { $ne: LOOKUP_ANSWER_VERSION } }],
      },
      { $set: { ...data, seriesKey, ...CURRENT } },
      { upsert: true, returnDocument: "after", runValidators: true },
    ).lean();
  } catch (err) {
    if (err.code !== DUPLICATE_KEY) throw err;
  }

  return SeriesLookup.findOne({ seriesKey }).lean();
}

async function saveBook(bookKey, data) {
  await SeriesLookupBook.updateOne(
    { bookKey },
    { $set: { ...data, bookKey, ...CURRENT } },
    { upsert: true, runValidators: true },
  );
}

module.exports = {
  findBook,
  findSeriesById,
  findSeriesByTitle,
  saveSeriesUnlessFresh,
  saveBook,
};
