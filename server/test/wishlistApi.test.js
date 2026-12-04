require("dotenv").config({ quiet: true });

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const Book = require("../models/book");
const Series = require("../models/series");
const { useTestApp } = require("./helpers/app");

const { api, signIn, userIdOf, addBook, addSeries } = useTestApp();

function wishlistOf(cookie, query = "") {
  return api(`/api/wishlist${query}`, { cookie });
}

function itemsIn(response, key) {
  return response.body.groups.find((group) => group.key === key).items;
}

function titlesIn(response, key) {
  return itemsIn(response, key).map((item) => item.title);
}

function addedOn(Model, id, createdAt) {
  return Model.collection.updateOne(
    { _id: new Model.base.Types.ObjectId(id) },
    { $set: { createdAt } },
  );
}

describe("GET /api/wishlist", () => {
  it("answers 401 without a session", async () => {
    const response = await wishlistOf(undefined);

    assert.equal(response.status, 401);
  });

  it("answers three empty groups for a user who wants nothing", async () => {
    const alice = await signIn("alice@example.com");
    await addBook(alice, { title: "Owned and alone" });

    const response = await wishlistOf(alice);

    assert.equal(response.status, 200);
    assert.deepEqual(response.body, {
      groups: [
        { key: "continue", count: 0, items: [] },
        { key: "newSeries", count: 0, items: [] },
        { key: "standalone", count: 0, items: [] },
      ],
    });
  });

  it("groups the shelf into series to continue, new series and standalone books", async () => {
    const alice = await signIn("alice@example.com");
    const started = await addSeries(alice, { title: "Started", totalBooks: 3, desire: "high" });
    const untouched = await addSeries(alice, { title: "Untouched" });
    await addBook(alice, {
      title: "Started 1",
      seriesId: started.id,
      seriesNumber: 1,
      coverUrl: "https://covers.example/s1.jpg",
    });
    await addBook(alice, {
      title: "Started 2",
      seriesId: started.id,
      seriesNumber: 2,
      ownership: "wanted",
    });
    await addBook(alice, {
      title: "Untouched 1",
      seriesId: untouched.id,
      seriesNumber: 1,
      ownership: "wanted",
    });
    const loose = await addBook(alice, {
      title: "Loose",
      author: "Someone",
      ownership: "wanted",
      desire: "someday",
    });

    const response = await wishlistOf(alice);

    assert.equal(response.status, 200);
    assert.deepEqual(itemsIn(response, "continue"), [
      {
        type: "series",
        id: started.id,
        title: "Started",
        author: "An author",
        status: "unknown",
        desire: "high",
        coverUrl: "https://covers.example/s1.jpg",
        segments: [
          { number: 1, state: "owned" },
          { number: 2, state: "wanted" },
          { number: 3, state: "missing" },
        ],
        genres: [],
        tropes: [],
        linkLanguages: [],
        linkKinds: [],
      },
    ]);
    assert.deepEqual(titlesIn(response, "newSeries"), ["Untouched"]);
    assert.deepEqual(itemsIn(response, "standalone"), [
      {
        type: "book",
        id: loose.id,
        title: "Loose",
        author: "Someone",
        desire: "someday",
        format: "paper",
        genres: [],
        tropes: [],
        linkLanguages: [],
        linkKinds: [],
      },
    ]);
    assert.deepEqual(
      response.body.groups.map((group) => group.count),
      [1, 1, 1],
    );
  });

  it("never shows another user's books or series", async () => {
    const alice = await signIn("alice@example.com");
    const bob = await signIn("bob@example.com");
    const bobsSeries = await addSeries(bob, { title: "Bob's series" });
    await addBook(bob, { title: "Bob's owned", seriesId: bobsSeries.id, seriesNumber: 1 });
    await addBook(bob, {
      title: "Bob's wanted",
      seriesId: bobsSeries.id,
      seriesNumber: 2,
      ownership: "wanted",
    });
    await addBook(bob, { title: "Bob's loose", ownership: "wanted" });
    await addSeries(bob, { title: "Bob's new series" });
    await addBook(alice, { title: "Alice's loose", ownership: "wanted" });

    const response = await wishlistOf(alice);

    assert.equal(response.status, 200);
    assert.deepEqual(titlesIn(response, "continue"), []);
    assert.deepEqual(titlesIn(response, "newSeries"), []);
    assert.deepEqual(titlesIn(response, "standalone"), ["Alice's loose"]);
  });

  it("does not let another user's owned book start your series", async () => {
    const alice = await signIn("alice@example.com");
    const bob = await signIn("bob@example.com");
    const alicesSeries = await addSeries(alice, { title: "Alice's series" });
    await addBook(alice, {
      title: "Alice's wanted",
      seriesId: alicesSeries.id,
      seriesNumber: 2,
      ownership: "wanted",
    });
    await Book.collection.insertOne({
      userId: new Book.base.Types.ObjectId(await userIdOf(bob)),
      title: "Bob's book in Alice's series",
      author: "Bob",
      seriesId: new Book.base.Types.ObjectId(alicesSeries.id),
      seriesNumber: 1,
    });

    const response = await wishlistOf(alice);

    assert.deepEqual(titlesIn(response, "newSeries"), ["Alice's series"]);
    assert.deepEqual(titlesIn(response, "continue"), []);
  });

  it("reads documents saved before desire, ownership and tags existed through the models' defaults", async () => {
    const alice = await signIn("alice@example.com");
    const userId = new Book.base.Types.ObjectId(await userIdOf(alice));
    await addBook(alice, { title: "Keen", ownership: "wanted", desire: "high" });
    await addBook(alice, { title: "Later", ownership: "wanted", desire: "someday" });
    await Book.collection.insertOne({
      userId,
      title: "Old wanted",
      author: "Someone",
      ownership: "wanted",
      createdAt: new Date(2020, 0, 1),
    });
    const { insertedId } = await Series.collection.insertOne({
      userId,
      title: "Old series",
      tagsMerged: true,
    });
    await Book.collection.insertOne({
      userId,
      title: "Old owned",
      author: "Someone",
      seriesId: insertedId,
      seriesNumber: 1,
    });
    await addBook(alice, {
      title: "Old series 2",
      seriesId: String(insertedId),
      seriesNumber: 2,
      ownership: "wanted",
    });

    const response = await wishlistOf(alice);

    assert.equal(response.status, 200);
    assert.deepEqual(titlesIn(response, "standalone"), ["Later", "Keen", "Old wanted"]);
    assert.equal(itemsIn(response, "standalone")[2].desire, "normal");
    assert.deepEqual(itemsIn(response, "continue"), [
      {
        type: "series",
        id: String(insertedId),
        title: "Old series",
        status: "unknown",
        desire: "normal",
        segments: [
          { number: 1, state: "owned" },
          { number: 2, state: "wanted" },
        ],
        genres: [],
        tropes: [],
        linkLanguages: [],
        linkKinds: [],
      },
    ]);
  });

  it("answers a bounded row for a book saved with a number in the millions", async () => {
    const alice = await signIn("alice@example.com");
    const userId = new Book.base.Types.ObjectId(await userIdOf(alice));
    const saga = await addSeries(alice, { title: "Saga" });
    await addBook(alice, { title: "One", seriesId: saga.id, seriesNumber: 1 });
    await Book.collection.insertOne({
      userId,
      title: "Typo",
      author: "Someone",
      ownership: "wanted",
      seriesId: new Book.base.Types.ObjectId(saga.id),
      seriesNumber: 1e7,
    });

    const response = await wishlistOf(alice);
    const segments = itemsIn(response, "continue")[0].segments;

    assert.equal(response.status, 200);
    assert.equal(segments.length, 1000);
    assert.deepEqual(segments.at(-1), { number: 1e7, state: "wanted" });
  });

  it("lists every section newest first, whatever the desire level or title", async () => {
    const alice = await signIn("alice@example.com");
    const keenSaga = await addSeries(alice, { title: "A keen saga", desire: "high" });
    const laterSaga = await addSeries(alice, { title: "B later saga", desire: "someday" });
    const keenNew = await addSeries(alice, { title: "A keen new", desire: "high" });
    const laterNew = await addSeries(alice, { title: "B later new", desire: "someday" });
    const dated = [];
    async function add(fields, createdAt) {
      const book = await addBook(alice, fields);
      dated.push(addedOn(Book, book.id, createdAt));
    }
    await add({ seriesId: keenSaga.id, seriesNumber: 1 }, new Date(2020, 0, 1));
    await add({ seriesId: laterSaga.id, seriesNumber: 1 }, new Date(2020, 0, 1));
    await add(
      { seriesId: keenSaga.id, seriesNumber: 2, ownership: "wanted" },
      new Date(2026, 0, 1),
    );
    await add(
      { seriesId: laterSaga.id, seriesNumber: 2, ownership: "wanted" },
      new Date(2026, 5, 1),
    );
    await add({ seriesId: keenNew.id, seriesNumber: 1, ownership: "wanted" }, new Date(2026, 1, 1));
    await add(
      { seriesId: laterNew.id, seriesNumber: 1, ownership: "wanted" },
      new Date(2026, 6, 1),
    );
    await add({ title: "A keen loose", ownership: "wanted", desire: "high" }, new Date(2026, 2, 1));
    await add({ title: "B loose", ownership: "wanted" }, new Date(2026, 4, 1));
    await add(
      { title: "C later loose", ownership: "wanted", desire: "someday" },
      new Date(2026, 8, 1),
    );
    for (const item of [keenSaga, laterSaga, keenNew, laterNew]) {
      dated.push(addedOn(Series, item.id, new Date(2020, 0, 1)));
    }
    await Promise.all(dated);

    const response = await wishlistOf(alice);

    assert.equal(response.status, 200);
    assert.deepEqual(titlesIn(response, "continue"), ["B later saga", "A keen saga"]);
    assert.deepEqual(titlesIn(response, "newSeries"), ["B later new", "A keen new"]);
    assert.deepEqual(titlesIn(response, "standalone"), [
      "C later loose",
      "B loose",
      "A keen loose",
    ]);
  });

  it("keeps a series in its place when its desire level changes", async () => {
    const alice = await signIn("alice@example.com");
    const first = await addSeries(alice, { title: "A first" });
    const second = await addSeries(alice, { title: "B second" });
    await addedOn(Series, first.id, new Date(2026, 0, 1));
    await addedOn(Series, second.id, new Date(2025, 0, 1));

    const before = await wishlistOf(alice);
    const patched = await api(`/api/series/${second.id}`, {
      method: "PATCH",
      cookie: alice,
      body: { desire: "high" },
    });
    const after = await wishlistOf(alice);

    assert.equal(patched.status, 200);
    assert.deepEqual(
      itemsIn(before, "newSeries").map((item) => item.id),
      [first.id, second.id],
    );
    assert.deepEqual(
      itemsIn(after, "newSeries").map((item) => item.id),
      [first.id, second.id],
    );
  });

  it("rejects a query parameter", async () => {
    const alice = await signIn("alice@example.com");

    const response = await wishlistOf(alice, "?q=dune");

    assert.equal(response.status, 400);
    assert.deepEqual(response.body, { error: 'query: Unrecognized key: "q"' });
  });
});
