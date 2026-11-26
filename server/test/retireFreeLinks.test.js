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

    assert.deepEqual(before, { books: 2, links: 3, duplicates: 0 });
    assert.deepEqual(changed, { books: 2, merged: 0 });
    assert.deepEqual(afterwards, { books: 0, links: 0, duplicates: 0 });
    assert.deepEqual(mixed.links, [
      { kind: "ebook", languages: ["uk"], url: "https://library.example/one" },
      { kind: "paper", languages: ["ru"], url: "https://shop.example/paper" },
      { kind: "ebook", languages: ["en", "other"], url: "https://library.example/two" },
    ]);
  });

  it("merges a free link into an e-book link with the same address, joining their languages", async () => {
    const { insertedId } = await Book.collection.insertOne(
      stored("Twins", [
        { kind: "paper", languages: ["uk"], url: "https://one.example" },
        { kind: "free", languages: ["en"], url: "https://one.example" },
        { kind: "ebook", languages: ["uk", "en"], url: "https://one.example" },
        { kind: "free", language: "ru", url: "https://two.example" },
        { kind: "free", languages: ["other"], url: "https://two.example" },
        { kind: "ebook", languages: ["uk"], url: "https://three.example" },
        { kind: "ebook", languages: ["en"], url: "https://three.example" },
      ]),
    );
    const db = mongoose.connection.db;

    const before = await countFreeLinks(db);
    const changed = await retireFreeLinks(db);
    const book = await Book.collection.findOne({ _id: insertedId });

    assert.deepEqual(before, { books: 1, links: 3, duplicates: 2 });
    assert.deepEqual(changed, { books: 1, merged: 2 });
    assert.deepEqual(book.links, [
      { kind: "paper", languages: ["uk"], url: "https://one.example" },
      { kind: "ebook", languages: ["en", "uk"], url: "https://one.example" },
      { kind: "ebook", language: "ru", languages: ["ru", "other"], url: "https://two.example" },
      { kind: "ebook", languages: ["uk"], url: "https://three.example" },
      { kind: "ebook", languages: ["en"], url: "https://three.example" },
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
