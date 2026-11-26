require("dotenv").config({ quiet: true });

const { describe, it, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const Book = require("../models/book");
const { countFreeLinks, retireFreeLinks } = require("../scripts/retire-free-links");
const { connectTestDb, clearTestDb, disconnectTestDb } = require("./helpers/db");

before(connectTestDb);
after(disconnectTestDb);
beforeEach(clearTestDb);

function stored(title, links) {
  return {
    userId: new mongoose.Types.ObjectId(),
    title,
    author: "Someone",
    ownership: "wanted",
    ...(links && { links }),
  };
}

describe("retiring the free link kind", () => {
  it("turns every free link into an e-book link and leaves the rest of each link alone", async () => {
    const { insertedIds } = await Book.collection.insertMany([
      stored("Mixed", [
        { kind: "free", languages: ["uk"], url: "https://library.example/one" },
        { kind: "paper", languages: ["ru"], url: "https://shop.example/paper" },
        { kind: "free", languages: ["en", "other"], url: "https://library.example/two" },
      ]),
      stored("Other user", [{ kind: "free", languages: ["en"], url: "https://f.example" }]),
      stored("E-book", [{ kind: "ebook", languages: ["uk"], url: "https://shop.example/e" }]),
      stored("No links"),
    ]);
    const db = mongoose.connection.db;

    const before = await countFreeLinks(db);
    const changed = await retireFreeLinks(db);
    const afterwards = await countFreeLinks(db);
    const mixed = await Book.collection.findOne({ _id: insertedIds[0] });

    assert.deepEqual(before, { books: 2, links: 3 });
    assert.deepEqual(changed, { books: 2 });
    assert.deepEqual(afterwards, { books: 0, links: 0 });
    assert.deepEqual(mixed.links, [
      { kind: "ebook", languages: ["uk"], url: "https://library.example/one" },
      { kind: "paper", languages: ["ru"], url: "https://shop.example/paper" },
      { kind: "ebook", languages: ["en", "other"], url: "https://library.example/two" },
    ]);
  });

  it("makes a book with an old free link savable again", async () => {
    const { insertedId } = await Book.collection.insertOne(
      stored("Old", [{ kind: "free", languages: ["uk"], url: "https://library.example/old" }]),
    );

    await assert.rejects((await Book.findById(insertedId)).validate(), /links\.0\.kind/);
    await retireFreeLinks(mongoose.connection.db);
    await (await Book.findById(insertedId)).validate();
  });
});
