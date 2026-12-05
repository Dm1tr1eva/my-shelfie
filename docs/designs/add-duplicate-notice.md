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
- Moving a matched book into the series on "Add": an add never changes a saved book.
- Fuzzy matching: typos, transliteration, translated titles.

## Scale assumptions

Up to 500 books and 40 results; the query changes on every keystroke.

## Approach

**Match.** Titles equal after `titleKey` (`normalizeName` without punctuation), and authors
agreeing as on the cover card (`namesSurname`: the shelf surname among the result's name words,
or different scripts, «Дж. К. Роулинг» and "J. K. Rowling"). The helpers move from
`lib/series-covers.ts` to `lib/book-match.ts`. Both titles also go through `stripSeriesPrefix` with the shelf book's series name (on step 2 also the found
series'), and a result whose title is only that series name is joined with its subtitle first,
as a save does («Тёмная империя. Книга вторая»). No edition allowance: «Дюна: Мессия Дюны» is
not «Дюна».

**Data.** `useBooks()` and `useSeriesList()`, already loaded. No new request.

**Step 1, a result.** Same volume id: unchanged. Same title and author, another volume id: a
line «В библиотеке уже есть «X»» (or «В вишлисте уже есть «X»»), the shelf title linking to its
book. Have / Want stay: it may be the other format. Naming the shelf book, not "similar", lets
the reader judge.

**Hand-typed.** The same line under the fields once both are filled, in a polite live region,
updated on typing; adding stays possible.

**Step 2, other books.** A book of the found series matched on the shelf outside the reader's
own series, strongly (each surname among the other side's names), shows «Уже в библиотеке» /
«Уже в вишлисте» as a link instead of Have / Want; like an own number, it is not offered,
cover-searched or `expected`. A weaker match (another script, one shared name word) gets the
step 1 line and keeps Have / Want: a wrong guess must not make a book impossible to add.

**Several matches.** A strong match wins, then a library book, then the first.

**Cost per keystroke.** The shelf is keyed once per `books` / `series` (`useMemo`); a keystroke
keys only the query.

**Links.** `/books/<id>` opens the book panel after the window's exit, as a save does; while
saving, links are inert.

## Trade-offs accepted

- **Following a link loses the search**: the window renders only on `/add`; Back returns to an
  empty window.
- **Beyond 500 books** only the first 500 are matched, as with `byVolume` today.
- **A matched book of the series stays where it is**, a gap on the series page; its link
  opens it for editing.
- **Exact titles only**: «Последнее желание (сборник)» is not matched. A surname written first
  reads as a first name, so such a match stays weak, only a note.
- **Another edition on the wishlist** gets no "Have it now".

## Cost

`lib/book-match.ts` with tests; `search-step.tsx`, `place-step.tsx`, `pick.tsx`; three keys in
three locales; window tests; docs. No server change.

## Open questions

- None.
