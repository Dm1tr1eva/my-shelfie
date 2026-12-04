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
- Covers in the shared lookup cache: Google's terms forbid copies (`docs/ROADMAP.md`, stage 7).

## Scale assumptions

One reader, up to ~15 other books per series: up to ~15 Google calls per found series, on a
quota shared by everything. Google's Books docs publish no default; developers report 1,000
queries a day in the Cloud console
([forum](https://discuss.google.dev/t/requesting-higher-quota-for-google-books-api-bookquest-app/286093)).

## Approach

**Live search per row through the existing endpoint.** When the card shows the other books, the
client asks `GET /api/books/search?q=<title> <author>` for each row, in number order, three at
a time, cancelled when the window closes or goes back to search. No server change: the endpoint
returns `volumeId`, HTTPS `coverUrl` and authors, as the panel's "Covers from Google Books" uses
it (`client/components/book-cover-picker.tsx`).

**A match or nothing.** After `normalizeName` (`client/lib/series-lookup.ts`), a result with a
cover matches when its title equals the row's or starts with it followed by `:` or ` (`, and
one of its authors shares a word of three or more letters with the book's ("Сара Маас",
"Сара Дж. Маас"). A title in another script than the author (Latin against Cyrillic) cannot
share a word, so there the title alone is enough if it equals the row's whole and has at least
three words: "A Court of Splintered Harmony" passes, "Ирий" does not. The first match in
Google's order wins; otherwise the placeholder stays. A pure `matchCover` in `lib/` holds the
rule.

**Saved like a picked book**, with `coverUrl` and `googleVolumeId`. "Add" never waits for a row.

**No jumps, a soft arrival.** The placeholder stays while searching, in the image's `w-10` 2:3
box. `BookCover` gains `reveal`: the image lies over the placeholder and fades in on `load` with
the default transition token; reduced motion makes it instant.

**Silence on failure.** A `502` (quota, outage) or a network error leaves the placeholder, with
no message or retry. Answers, not failures, stay in the window's memory, keyed by query.

**`langRestrict`: not added.** The title rule already picks the edition's language, and the
client has no reliable language: search results carry none and a typed book has none.

## Trade-offs accepted

- **A wrong match is possible** (same title, same surname, another book). The reader fixes it in
  the book panel with "Covers from Google Books" or a link.
- **Across scripts the title alone decides**, so a three-word title shared by two books can bring
  the wrong cover; a shorter one keeps the placeholder.
- **Up to ~15 extra Google calls per found series.** With ~3 search calls per sitting, about 55
  long series a day spend 1,000 queries and stop the search until midnight Pacific time.
- **"Add" pressed early saves fewer covers**, rather than a button that waits.

## Cost

Client only: `use-series-covers.ts`, `matchCover`, `BookCover` `reveal`, the memory in
`add-book-modal.tsx`, `place-step.tsx` wiring, tests.

## Open questions

- Covers for books already on the shelf without one: a "find covers" action on a series page?
- What is the key's real daily quota? Check the Cloud console's Quotas page.
