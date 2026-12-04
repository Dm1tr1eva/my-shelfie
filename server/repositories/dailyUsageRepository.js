const DUPLICATE_KEY = 11000;

function createDailyUsageRepository(Model) {
  async function reserve(userId, day, limit, expiresAt) {
    if (limit <= 0) return false;

    const underLimit = { userId, day, count: { $lt: limit } };

    try {
      await Model.updateOne(
        underLimit,
        { $inc: { count: 1 }, $setOnInsert: { expiresAt } },
        { upsert: true },
      );
      return true;
    } catch (err) {
      if (err.code !== DUPLICATE_KEY) throw err;
    }

    const { modifiedCount } = await Model.updateOne(underLimit, { $inc: { count: 1 } });
    return modifiedCount === 1;
  }

  return { reserve };
}

module.exports = { createDailyUsageRepository };
