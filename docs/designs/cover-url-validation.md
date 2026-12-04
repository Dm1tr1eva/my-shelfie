# Design: check a book's cover address on the server

## Problem

`server/validation/bookSchemas.js:53` declared `coverUrl: z.string().optional()`, so `POST` and
`PATCH /api/books` stored any text of any length, `javascript:` and `data:` included. Only the
client's `isHttpUrl` (`client/lib/links.ts:1`) kept them out; a direct request did not.
`BookCover` draws it as an `<img src>`, where `javascript:` does not run, but the API should
not rely on that.

## Out of scope

Fetching the address to see that it is an image, an allow-list of image hosts, rewriting `http`
to `https` on write, the client's own check.

## Scale assumptions

One cover write when a book is added or its cover is changed; a handful of readers.

## Approach

`coverUrl` is `""` or `z.httpUrl()` of at most `COVER_URL_MAX` (2,000) characters, in
`constants/library.js`. `z.httpUrl()` is the rule links already use (`linkSchema.url`), so a cover
and a link accept the same addresses. `""` stays accepted and, like `null` on `PATCH`, reads as
no cover (the DTO omits both), so nothing a client sends today to clear a cover starts failing.

`http` stays allowed. Google Books answers with `http://` thumbnails and the server rewrites them
to `https://` before the client sees them (`services/googleBooksService.js:16`), but an address
pasted by hand may be `http`, and the client accepts it. Browsers upgrade a mixed `<img>`;
refusing it would only turn a working save into an error.

2,000 characters: a Google thumbnail address is about 110 characters.

## What is already stored

The real database was not read. What writes a cover, by `git log -S coverUrl -- client`:

- the Google Books search, since `0b79fd0` (2026-10-09): `https://books.google.com/...`,
  rewritten by the server since `22f8ac0`;
- the series card's other books (`place-step.tsx`), from the same search;
- "Change cover" in the book panel, since `a6f316f` (2026-11-26): a Google result, or a link
  typed by hand and checked with `isHttpUrl`, trimmed. No earlier screen had a cover field.

So every stored cover is `http(s)`. `isHttpUrl` uses `new URL`, which accepts more than
`z.httpUrl()`: `localhost`, an IP address, a domain in Cyrillic (`https://пример.рф/a.jpg`), a
domain without a dot. A cover like that may exist if someone pasted one since 2026-11-26.

It does not block anything: `PATCH` validates only the fields in the body, the panel sends only
what changed, and `findOneAndUpdate` with `runValidators` checks only the paths it sets; the
model has no rule on `coverUrl`. Checked by hand against the test database: a book holding
`https://пример.рф/a.jpg`, and one holding `javascript:alert(1)`, still saved a rating and a
note with `200`. Only saving that same address again is refused.

## Trade-offs accepted

- **A cover on a Cyrillic, IP or `localhost` host can no longer be set.** The panel then says
  "Could not save" and keeps the old cover. Rare (no such cover is known), and the same rule
  already applies to links.
- **Stored covers are not cleaned.** They still render and do not block other edits.

## Cost

`validation/bookSchemas.js`, `constants/library.js`, four tests in `test/books.test.js`, docs.
No dependency, no migration.

## Open questions

- Can the author run a read-only count on production to confirm no stored cover fails the
  rule? It only matters for re-saving that cover. The pattern agreed with `z.httpUrl().max(2000)`
  on 16 sample addresses, except one with a user name (`https://u:p@host/`), which it counts as
  failing:
  `db.books.countDocuments({ $or: [{ coverUrl: { $type: "string", $ne: "", $not: /^https?:\/\/([a-z0-9-]+\.)+[a-z]{2,}(:\d+)?([\/?#]|$)/i } }, { coverUrl: /^[\s\S]{2001}/ }] })`
- Should the client use the server's rule (a cover or link on a Cyrillic domain gets "Not a
  valid address" instead of "Could not save")? A separate client step.
