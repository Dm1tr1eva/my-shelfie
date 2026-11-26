require("dotenv").config({ quiet: true });

const { parseArgs } = require("node:util");
const mongoose = require("mongoose");

const USAGE = `Turns every link of the retired kind "free" into an "ebook" link.

  node scripts/retire-free-links.js           counts only
  node scripts/retire-free-links.js --apply   counts, changes, counts again

The database is the one in MONGODB_URI.`;

const FREE = { "links.kind": "free" };

async function countFreeLinks(db) {
  const books = db.collection("books");
  const [row] = await books
    .aggregate([
      { $match: FREE },
      { $unwind: "$links" },
      { $match: FREE },
      { $group: { _id: null, links: { $sum: 1 }, books: { $addToSet: "$_id" } } },
    ])
    .toArray();

  return { books: row?.books.length ?? 0, links: row?.links ?? 0 };
}

async function retireFreeLinks(db) {
  const result = await db
    .collection("books")
    .updateMany(
      FREE,
      { $set: { "links.$[link].kind": "ebook" } },
      { arrayFilters: [{ "link.kind": "free" }] },
    );

  return { books: result.modifiedCount };
}

async function main() {
  const { values } = parseArgs({
    options: { apply: { type: "boolean" }, help: { type: "boolean" } },
  });
  if (values.help) {
    console.log(USAGE);
    return;
  }

  await mongoose.connect(process.env.MONGODB_URI);
  const { db } = mongoose.connection;

  try {
    console.log(`Database: ${db.databaseName}`);
    console.log("Before:", await countFreeLinks(db));
    if (values.apply) {
      console.log("Changed:", await retireFreeLinks(db));
      console.log("After:", await countFreeLinks(db));
    }
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}

module.exports = { countFreeLinks, retireFreeLinks };
