# Design: covers for the other books of a found series

## Problem

The other books of a found series (Add a book, step 2) come from the series lookup, which has no
covers (`server/models/seriesLookup.js`), so each row shows the placeholder
(`client/components/add/place-step.tsx`) and is saved without `coverUrl` or `googleVolumeId`.

## Out of scope

- Covers for books already on the shelf (see Open questions).
- A picked book typed by hand, and rows "on your shelf" (not added).
- Covers in the shared lookup cache: Google's terms forbid copies (`docs/ROADMAP.md`, stage 7).

## Scale assumptions

Up to ~15 other books per series, so up to ~15 Google calls per found series, on a shared
quota. Google publishes no default; developers report 1,000 queries a day
([forum](https://discuss.google.dev/t/requesting-higher-quota-for-google-books-api-bookquest-app/286093)).

## Approach

**Live search per row through the existing endpoint.** While the card shows the other books,
the client asks `GET /api/books/search?q=<title> <author>` for each row, in number order, three
at a time. No server change: the endpoint returns `volumeId`, HTTPS `coverUrl` and authors, as
the panel's "Covers from Google Books" uses it.

**Requests belong to the window** (`CoverRequests`, held by `add-book-modal.tsx`). The server
calls Google whether or not the browser cancels, so a cancel saves no quota. A query already
answered or running, or twice in one queue, is not sent again; "Another series" or "Back"
only drops what has not started. Closing the window aborts the rest.

**A match or nothing.** After `normalizeName` (`client/lib/series-lookup.ts`), a result with a
cover matches when its title equals the row's or starts with it followed by `:` or ` (`, and
a surname matches: the last word of three letters or more of an author ("Маас" in
"Сара Дж. Маас", "Толкин" in "Толкин Дж. Р. Р."), of each of the book's authors. A title in
another script than the author (Latin against Cyrillic) is matched by the whole title alone if
it has at least three words of letters: "A Court of Splintered Harmony" passes, "Ирий — 1"
does not. The first match in Google's order wins, else the placeholder stays (`matchCover`).

**Saved like a picked book**: `coverUrl`, `googleVolumeId`.

**No jumps.** `BookCover` gains `reveal`: the image lies over the placeholder, in the same box,
and fades in on `load` with the default transition token.

**Silence on failure.** A `502` (quota, outage) or a network error leaves the placeholder, with
no message; the next rows are still asked.

**"Powered by Google"** sits beside "Other books of the series" once a cover is shown.

**No `langRestrict`.** The title already picks the edition's language, and the client knows no
reliable language.

## Trade-offs accepted

- **A wrong match is possible** (same title and surname). The book panel's "Covers from Google
  Books" or a link fixes it.
- **Across scripts the title alone decides**, so a three-word title shared by two books can bring
  the wrong cover; a shorter one keeps the placeholder.
- **Up to ~15 extra Google calls per found series.** With ~3 search calls per sitting, about 55
  long series a day spend 1,000 queries and stop the search until midnight Pacific time.
- **"Add" pressed early saves fewer covers**, rather than a button that waits.
- **No link to Google Books per cover**: the mark is shown, the rows stay compact.

## Cost

Client only: `use-series-covers.ts`, `matchCover`, `BookCover` `reveal`, wiring, tests.

## Open questions

- Covers for books already on the shelf: a "find covers" action on a series page?
- What is the key's real daily quota? Check the Cloud console's Quotas page.
