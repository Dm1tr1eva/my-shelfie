# Feature: the wishlist

**Last verified against code:** 2026-12-05

## What it does

Answers "what do I want to get next" in the three groups the v3 Wishlist page draws: series to
continue, series not started yet, and books outside any series, each newest first. One request carries everything a row needs, segments included, so the page
draws and filters without further calls. It replaced "Next to buy": `/next` redirects here
permanently, and `GET /api/next-to-buy` is gone. Designs:
[../designs/v3-wishlist-api.md](../designs/v3-wishlist-api.md),
[../designs/v3-wishlist-page.md](../designs/v3-wishlist-page.md).

## Invariants

- Only the session user's series and books are read; a book of another user can neither appear
  nor change the state of a segment, even if it points at one of the reader's series.
- Always three groups, in the order `continue`, `newSeries`, `standalone`, each with
  `count === items.length`.
- A series is in at most one group: `newSeries` when no book of it is owned; `continue` when one
  is owned and some segment is `wanted` or `missing`; nowhere when every segment is `owned`.
- A book without `ownership` counts as owned, as everywhere else; a wanted book is
  `standalone` only when it has no series or its series no longer exists.
- Segments ascend by number, one per number: `owned` beats `wanted` beats `missing`. The numbers
  are the books' numbers, the `expected` numbers, and every whole number from 1 to the larger of
  `totalBooks` and the highest of those, but no further than 999 (`SERIES_NUMBER_MAX`). A
  fraction keeps its own segment: `expected` `2.5` after an owned `1` gives `1`, `2`, `2.5`. An
  owned book without a number counts as owned for the group. Unnumbered books follow as `number: null`, oldest
  first.
- Order inside a group: newest first, then by id descending, so equal dates never depend on the
  database. A book row by its `createdAt`. A series row by the latest of its own `createdAt`
  and the `createdAt` of its wanted books; a series with no wanted book (Continue a series with
  only gaps) counts all its books instead. A missing date counts as the oldest. The desire level
  and the title do not order rows (see "Newest first" below).

## Endpoints

Requires a session (`401` otherwise).

| Method and path | Answers |
|---|---|
| `GET /api/wishlist` | `200` with `{ groups }`. `400` with `query: Unrecognized key: "…"` for any query parameter. `500 Failed to build the list` on an unexpected failure, a text the client translates. |

A series row: `{ type: "series", id, title, author?, status, desire, coverUrl?, segments,
genres, tropes, linkLanguages, linkKinds }`. A book row: `{ type: "book", id, title, author,
desire, coverUrl?, format, genres, tropes, linkLanguages, linkKinds }`. Absent `author` or
`coverUrl` means none is stored; the client draws the placeholder cover. `coverUrl` of a series
is that of its book, owned or wanted, with the lowest number that has one. `genres` and `tropes`
of a series are its own; `linkLanguages` and `linkKinds` are distinct values from the links of
its wanted books, or of the book itself.

```json
{
  "groups": [
    {
      "key": "continue",
      "count": 1,
      "items": [
        {
          "type": "series",
          "id": "6745a1…",
          "title": "Saga",
          "author": "Writer",
          "status": "ongoing",
          "desire": "high",
          "coverUrl": "https://…/1.jpg",
          "segments": [
            { "number": 1, "state": "owned" },
            { "number": 2, "state": "wanted" },
            { "number": 3, "state": "missing" }
          ],
          "genres": ["Fantasy"],
          "tropes": [],
          "linkLanguages": ["uk"],
          "linkKinds": ["ebook"]
        }
      ]
    },
    { "key": "newSeries", "count": 0, "items": [] },
    { "key": "standalone", "count": 0, "items": [] }
  ]
}
```

Search and filters run in the browser over this response and keep its order. The desire level changes through
`PATCH /api/series/:id` and `PATCH /api/books/:id` (`desire`, see [series.md](series.md) and
[books.md](books.md)); the client refetches the wishlist afterwards.

Code: `services/wishlist.js` (a pure function over the book and series DTOs),
`libraryService.wishlist`, `libraryController.wishlist`, `routes/library.js`.

## The page

`/wishlist` (`components/wishlist.tsx`, `wishlist-row.tsx`, `desire-pill.tsx`,
`lib/wishlist.ts`):

- The three groups are tabs in the server's order ([../designs/wishlist-tabs.md](../designs/wishlist-tabs.md)):
  a full-width segmented pill, the open tab navy, each tab with its count; inside a tab the
  server's order, also when search or filters narrow it. ←/→ (wrapping), Home and End move between tabs, only the open one is in the
  Tab order, and the panel fades in. Below a 40rem container a tab shows a short label
  ("Continue", "New", "Standalone") and keeps the full one for screen readers. The open tab is
  `?section=continue|new|standalone`; choosing a tab pushes a history entry, so Back and Forward
  move between tabs and the link can be shared; the pushed address carries the search and
  filters on screen with it. Without a valid `section` the first tab with rows in the whole
  wishlist opens (search and filters do not move it), Continue when all are empty. The tab is
  read only while the address is `/wishlist` itself: a book panel over the page
  (`@panel/(.)books/[id]`) or the Add a book window has an address without `section`, and the
  page under it keeps the tab it had (`useOwnSection`). Search and filters are read from the address once, on mount, so
  the panel does not move them either. An empty tab says what lands there; an empty
  wishlist is one empty state with "Add a book" and no tabs. Loading shows a skeleton, a failed
  load an error with "Try again".
- A row: a cover 88 px wide, 72 below 768 (a book's carries its format mark from 80 px), title, author, `SeriesSegments` for a
  series, the desire pill and a round arrow. The arrow is the one link, to `/series/[id]` or
  `/books/[id]`, named "title, author" and stretched over the row; the pill sits above it.
  Below 768px the pill goes under the segments.
- The desire pill cycles Very much → Want → Someday on each tap and shows the new level at
  once. One `PATCH` (`/api/series/:id` or `/api/books/:id`, `{ desire }`) goes out 400 ms after
  the last tap, or at once with `keepalive` when the page is left. Every success writes its
  level to the cache unless a newer request was confirmed first, so the cache holds what the
  server last confirmed. A failure of the newest request restores that level and shows an
  alert, unless another tap is still waiting to be sent: its request decides. The wishlist cache is updated
  in place and the other library keys refetched, so rows keep their order until the next load
  (SWR does not refetch on focus here). A live region announces each change.
- Search (title or author) and the library's filter panel: Genre, Tropes, Author, Series status
  (with "Standalone books"), Link language, Link type, with removable pills. Both live in the
  address as on the library (`q`, one parameter per group); groups the page does not have are
  dropped when read, and a change keeps `section`. They narrow all three tabs at once: the
  counts on the tabs become the matches, an open tab without a match says "Nothing in this
  section matches. Look in the other sections.", and nothing at all shows "No books match". The
  tab does not switch by itself. The panel's button reads "Show N results", over all tabs.

## Data

Owns nothing. Reads `books` through `bookRepository.findForWishlist` (wanted books and books in
a series, capped at 2,000) and `series` through `seriesService.listDocs`.

## Trade-offs accepted

- **A series with no books and no size is in New series** with zero segments, by the handoff's
  rule. Delete it from its page if it is not wanted.
- **A fully owned `ongoing` series without `totalBooks` or `expected` is left out**: nothing
  says another book exists. Recorded as an open question in the design.
- **Search matches a row's own title and author**, not the titles of a series' books.
- **No format, reading status, rating or "Have" filter values**: a series row has no single
  format, and the rest describe owned books. Age is not sent either: the client has no age
  filter yet.
- **Back restores the tab, not an earlier search**: search and filters replace the current
  history entry, so going back to an earlier tab keeps today's search on screen, and the next
  tab chosen writes it into the address again.
- **A panel can show the default tab under it after the page remounts.** Back from a series
  page to a book panel mounts the wishlist again under the book's address, which names no
  section, so the first tab with rows shows behind the panel. The right tab returns when Back
  reaches the wishlist. Keeping it would mean storing the tab outside the address.
- **The default tab can change between visits** as sections fill and empty; a link with
  `section` does not.
- **A desire change does not move a row**: the level no longer orders the list, so a row stays
  put after the next load too.
- **A change is lost if the tab dies** within 400 ms of the tap, before `keepalive` can send it.
- **Gaps stop at 999.** A number in the millions stored by mistake before the request limit
  once took two seconds and then a `500` (`Set maximum size exceeded`), and the one replica
  serves everyone; now it stays a single segment and nothing past 999 is filled in. A series
  numbered past 999 on purpose shows its numbers without the gaps between them.

## Newest first (2026-12-04)

**Problem.** The author: the order was unclear. Rows went by desire level, then series by title
and books by date (`services/wishlist.js` `compareSeriesRows`, `compareBooks` before this
change), and nothing on screen said so.

**Approach.** The author's decision over the handoff (decisions 32–34): every section lists
what was added last on top. The client never sorted (`lib/wishlist.ts` `narrowGroups` only
filters), so the change is on the server alone. A series row takes its date from its wanted
books, because they are what was added to the wish; the series' own `createdAt` counts too,
so a series made today from books saved long ago (books moved into it) still comes first. A
series to continue with only gaps has no wanted book, so it takes its newest book, the one that
put it in the list. No new index: the rows are sorted in memory from one read, which is
already ordered by `{ userId: 1, createdAt: -1 }`.

**Trade-offs accepted.**
- **The desire level no longer orders anything**; the pill on each row still shows it, and a
  "Very much" row can sit below a "Someday" one.
- **Adding an owned book does not lift a series that has wanted books**; only a new wanted book
  or a newer series date does. A series to continue with only gaps does move up when an owned
  book is added, since that book is its newest.
- **Editing a book does not move it**: `createdAt`, not `updatedAt`, is the date.

## Recovery

Nothing is stored, so nothing drifts. A wrong row is fixed at its source: the series' size or
`expected` list, or a book's number or ownership.

## ADRs

None yet.
