# Design: say when a book is already on the shelf

## Problem

The Add a book window recognises a book only by its Google volume id
(`client/components/add/search-step.tsx`, `byVolume`). It misses:

1. another edition of the same book (another `volumeId`);
2. a book typed by hand (`ManualForm`), common for editions Google lacks;
3. on step 2, a book of the series that sits on the shelf without a series or in another one:
   only numbers of the reader's own series are marked (`place-step.tsx`, `ownNumbers`).

## Out of scope

- Blocking a duplicate: paper plus e-book is normal, as for "#N is already in the series".
- Moving a matched book into the series on "Add" (open question).
- Fuzzy matching: typos, transliteration, translated titles.

## Scale assumptions

Up to 500 books, 40 results, a few dozen series books: every pair per render is cheap.

## Approach

**Match.** Titles equal after `titleKey` (`normalizeName` without punctuation), and authors that
agree as the cover card has them for an exact title (`namesSurname`: the shelf author's surname
among the result's name words, or names in different scripts, «Дж. К. Роулинг» against "J. K.
Rowling"). The helpers move from `lib/series-covers.ts` to `lib/book-match.ts`, one rule. Both titles also go
through `stripSeriesPrefix` with the shelf book's series name (on step 2 also the found
series'), and a result whose title is only that series name is joined with its subtitle first,
as a save does («Тёмная империя. Книга вторая»). No edition allowance: «Дюна: Мессия Дюны» is
not «Дюна».

**Data.** `useBooks()` and `useSeriesList()`, which the window already calls; the page
underneath loads them, a direct visit to `/add` included. No new request.

**Step 1, a result.** Same volume id: unchanged. Same title and author, another volume id: a
line «В библиотеке уже есть «X»» (or «В вишлисте уже есть «X»»), the shelf title linking to its
book. Have / Want stay: it may be the other format. Naming the shelf book, not "similar", lets
the reader judge.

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
- **Exact titles only**: «Последнее желание (сборник)» is not matched; one title by two authors
  sharing a name word, or one in Latin letters, is (rare, and only a note).
- **Another edition on the wishlist** gets no "Have it now".

## Cost

`lib/book-match.ts` with tests; `search-step.tsx`, `place-step.tsx`, `pick.tsx`; three keys in
three locales; window tests; docs. No server change.

## Open questions

- Should "Add" move a matched shelf book into the series (one `PATCH /api/books/:id`, reverted
  by Undo)? It closes the gap, at the cost of a third kind of write in the save.
