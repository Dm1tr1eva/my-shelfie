# Design: say when a book is already on the shelf

## Problem

The Add a book window recognises a book only by its Google volume id
(`client/components/add/search-step.tsx`, `byVolume`). It misses:

1. another edition of the same book (another `volumeId`);
2. a book typed by hand (`ManualForm`), the usual way for Russian editions Google lacks;
3. on step 2, a book of the series that sits on the shelf without a series or in another one:
   only numbers of the reader's own series are marked (`place-step.tsx`, `ownNumbers`).

## Out of scope

- Blocking a duplicate: paper plus e-book is normal, as for "#N is already in the series".
- Moving a matched book into the series on "Add" (open question).
- Fuzzy matching: typos, transliteration, translated titles.

## Scale assumptions

Up to 500 books (the list the window already holds), 40 search results, a few dozen books in a
series. Comparing every pair per render is cheap.

## Approach

**Match.** Titles equal after `normalizeName`, and a shared surname. The surname rule
(`surnameOf`, `sharesAuthor`) moves from `lib/series-covers.ts` to `lib/book-match.ts`, which
`matchCover` imports, so there is one rule. Both titles first go through `stripSeriesPrefix`
with the shelf book's series name (on step 2 also the found series' name): «Ведьмак: Последнее
желание» from Google matches «Последнее желание» in «Ведьмак», and older shelf titles saved with
the prefix still match. No subtitle allowance as in `matchCover`: it would make «Дюна: Мессия
Дюны» a duplicate of «Дюна».

**Data.** `useBooks()` and `useSeriesList()`, which the window already calls; the page
underneath loads them, a direct visit to `/add` included. No new request.

**Step 1, a result.** Same volume id: unchanged. Same title and author, another volume id: a
line «В библиотеке уже есть «X»» (or «В вишлисте уже есть «X»»), the shelf title linking to its
book. Have / Want stay: it may be the other format. Naming the shelf book, rather than saying
"similar", lets the reader judge; the line has no gender of the reader and no full stop (copy
guide).

**Hand-typed.** The same line under the fields once both are filled, in a polite live region,
updated on typing; adding stays possible.

**Step 2, other books.** A book of the found series matched on the shelf outside the reader's
own series shows «Уже в библиотеке» / «Уже в вишлисте» as a link instead of Have / Want. Like
an own number, it is not offered, gets no cover search, and its number does not go to
`expected`.

**Several matches.** The first library book wins, then the first wishlist book.

**Links.** `/books/<id>` opens the book panel and leaves the window; while saving, links are
inert like everything else.

## Trade-offs accepted

- **Following a link loses the search**: the window renders only on `/add`; Back returns to an
  empty window.
- **Beyond 500 books** only the first 500 are matched, as with `byVolume` today.
- **A matched book of the series stays where it is**; the series page shows its number as a gap
  until it is moved from the book panel.
- **Exact titles only**: «Ведьмак. Последнее желание (сборник)» is not matched; two authors
  sharing a surname and a title would be (rare, and only a note).
- **Another edition on the wishlist** gets no "Have it now"; Have adds a second copy.

## Cost

`lib/book-match.ts` with tests; `search-step.tsx` (result line, manual note); `place-step.tsx`
(step 2); two keys in three locales; window tests; feature doc, ROADMAP. ~250 lines with tests.
No server change.

## Open questions

- Should "Add" move a matched shelf book into the series (one `PATCH /api/books/:id`, reverted
  by Undo)? It closes the gap, at the cost of a third kind of write in the save.
