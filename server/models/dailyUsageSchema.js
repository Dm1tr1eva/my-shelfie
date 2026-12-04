const mongoose = require("mongoose");

function dailyUsageSchema(collection) {
  const schema = new mongoose.Schema(
    {
      userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
      day: { type: String, required: true },
      count: { type: Number, required: true, min: 0 },
      expiresAt: { type: Date, required: true },
    },
    { collection },
  );

  schema.index({ userId: 1, day: 1 }, { unique: true });
  schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

  return schema;
}

module.exports = { dailyUsageSchema };
