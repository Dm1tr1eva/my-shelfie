# Design: covers for the other books of a found series

## Problem

On step 2 of the Add a book window the other books of a found series come from the series
lookup, which has titles and numbers but no covers (`server/models/seriesLookup.js`). Each row
draws the placeholder (`client/components/add/place-step.tsx`, `BookCover size="sm"`) and is
saved without `coverUrl` or `googleVolumeId`, unlike a book picked from search
(`client/components/add/pick.tsx`, `newBookFrom`).

## Out of scope

- Covers for books already on the shelf (see Open questions).
- A picked book typed by hand, and rows "on your shelf" (not added).
- Covers in the shared series-lookup cache: Google's terms forbid copies beyond the response's
  cache headers, and there are none (`docs/ROADMAP.md`, stage 7).

## Scale assumptions

One reader, up to ~15 other books per series: up to ~15 Google calls per found series. The
key's quota is shared by everything.

## Approach

**Live search per row through the existing endpoint.** When the card shows the other books, the
client asks `GET /api/books/search?q=<title> <author>` for each row, in number order, three at
a time, cancelled when the window closes or goes back to search. No server change: the endpoint
returns `volumeId`, HTTPS `coverUrl` and authors, and the panel's "Covers from Google Books"
uses it the same way (`client/components/book-cover-picker.tsx`).

**A match or nothing.** After `normalizeName` (`client/lib/series-lookup.ts`), a result matches
when its title equals the row's or starts with it followed by `:` or ` (`, one of its authors
shares a word of three or more letters with the book's author ("Сара Маас" and
"Сара Дж. Маас"), and it has a cover. The first match in Google's order wins; otherwise the
placeholder stays. A pure `matchCover(results, title, author)` in `lib/` holds the rule.

**Saved like a picked book.** A matched row adds `coverUrl` and `googleVolumeId` to its
`NewBook`. "Add" never waits: a row still searching is saved without a cover.

**No jumps, a soft arrival.** The placeholder stays while searching, in the same `w-10` 2:3 box
as the image. `BookCover` gains `reveal`: the image starts transparent and fades in on `load`
with the default transition token; reduced motion makes it instant.

**Silence on failure.** A `502` (Google's quota or outage) or a network error leaves the
placeholder, with no message and no retry.

**Reuse within the window.** Answers stay in memory, keyed by query, until the window closes.

**`langRestrict`: not added.** The title rule already picks the edition's language: a Russian
title matches only a Russian edition. The client also has no reliable language: search results
carry none and a typed book has none.

## Trade-offs accepted

- **A wrong match is possible** (same title, same surname, another book). The reader fixes it in
  the book panel with "Covers from Google Books" or a link.
- **A title in another script than the author misses**: "A Court of Silver Flames" with
  "Сара Дж. Маас" shares no word and keeps the placeholder. Better none than someone else's.
- **Up to ~15 extra Google calls per found series.**
- **"Add" pressed early saves fewer covers.** Waiting would make the button feel broken.

## Cost

Client only: `use-series-covers.ts`, `matchCover` in `lib/`, `BookCover` `reveal`,
`place-step.tsx` wiring, tests. No server change, no dependency, no message keys.

## Open questions

- Covers for books already on the shelf without one: a "find covers" action on a series page?
- Cross-script rows: accept a title-only match when the title's script differs from the
  author's? More covers, more risk.
- What is the key's daily Books quota? ~15 calls per series should be checked against it.
