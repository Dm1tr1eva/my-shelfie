require("dotenv").config({ quiet: true });

const { parseArgs } = require("node:util");
const mongoose = require("mongoose");
const { languagesOf } = require("../dto/bookDto");

const USAGE = `Turns every link of the retired kind "free" into an "ebook" link. A free link
whose address the book already has as an e-book link is merged into it, languages joined.

  node scripts/retire-free-links.js           counts books, links and duplicates only
  node scripts/retire-free-links.js --apply   counts, changes, counts again

The database is the one in MONGODB_URI.`;

const FREE = { "links.kind": "free" };

function retireLinks(links) {
  const kept = [];
  let merged = 0;

  for (const link of links) {
    const wasFree = link.kind === "free";
    const isEbook = wasFree || link.kind === "ebook";
    const twin =
      isEbook &&
      kept.find(
        (other) =>
          other.link.kind === "ebook" && other.link.url === link.url && (wasFree || other.wasFree),
      );

    if (twin) {
      twin.link = {
        ...twin.link,
        languages: [...new Set([...languagesOf(twin.link), ...languagesOf(link)])],
      };
      merged += 1;
    } else {
      kept.push({ link: wasFree ? { ...link, kind: "ebook" } : link, wasFree });
    }
  }

  return { links: kept.map((item) => item.link), merged };
}

async function planFreeLinks(db) {
  const books = await db
    .collection("books")
    .find(FREE, { projection: { links: 1 } })
    .toArray();

  return books.map((book) => ({
    id: book._id,
    free: book.links.filter((link) => link.kind === "free").length,
    ...retireLinks(book.links),
  }));
}

async function countFreeLinks(db) {
  const plans = await planFreeLinks(db);

  return {
    books: plans.length,
    links: plans.reduce((sum, plan) => sum + plan.free, 0),
    duplicates: plans.reduce((sum, plan) => sum + plan.merged, 0),
  };
}

async function retireFreeLinks(db) {
  const plans = await planFreeLinks(db);
  if (plans.length === 0) return { books: 0, merged: 0 };

  const result = await db.collection("books").bulkWrite(
    plans.map((plan) => ({
      updateOne: { filter: { _id: plan.id }, update: { $set: { links: plan.links } } },
    })),
  );

  return {
    books: result.modifiedCount,
    merged: plans.reduce((sum, plan) => sum + plan.merged, 0),
  };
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
