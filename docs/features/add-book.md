# Feature: the Add a book window

**Last verified against code:** 2026-12-05

## What it does

One window adds a book, and with it the other books of its series, in a few taps: search Google
Books, mark a result Have or Want, see which series it belongs to (from
[series lookup](series-lookup.md)), mark what else of the series you have or want, add them all
with one button and land on the series page with an Undo toast. When no series is known the
window asks where the book goes. Opened from a gap of a series it adds straight into that number.
Design: [../designs/v3-add-modal.md](../designs/v3-add-modal.md); unreleased books of a series:
[../designs/add-unreleased.md](../designs/add-unreleased.md); their covers:
[../designs/add-series-covers.md](../designs/add-series-covers.md); the series name off a title:
[../designs/add-strip-series-prefix.md](../designs/add-strip-series-prefix.md); a book already on the
shelf: [../designs/add-duplicate-notice.md](../designs/add-duplicate-notice.md).

## Invariants

- The window writes only through existing endpoints: `POST /api/series`, `POST /api/books`,
  `PATCH /api/series/:id` (`expected`), `PATCH /api/books/:id` (moving a wishlist book to the
  library). The lookup's answer reaches the database only after "Add", and only what the window
  showed: the series name, its status and the unreleased numbers that do not become a book in
  this save. An unsure (`low`) guess writes only the series name and the book's number: no
  status, no `expected`.
- An unreleased book is an ordinary book once added: marked Want it is a wishlist book
  (`ownership: wanted`), marked Have a library book; its number is then not added to `expected`
  (a number the series already expects stays there). There is
  no separate "announced book" ([../design/decisions.md](../design/decisions.md)).
- A series of the reader's whose title (or the lookup's original title) matches, ignoring case,
  `ё`, quotes and spaces, and whose author shares a name with the book's (or has no author), is
  used instead of creating a second one. Its status is not changed; only `expected` numbers it
  lacks are added, and numbers she already has are marked "on your shelf" and not offered.
- A failed save deletes what that save created (books, a new series, added `expected`) and keeps
  the window open with the error. If that deletion fails too, the window says some books may have
  been saved and offers "Remove what was saved", which continues from where it stopped; the
  library is refreshed first, so adding again reuses a series the failed save created.
- While a save or that removal runs, the window cannot be closed or left: ×, Escape, the
  backdrop, Cancel and "Back to search" do nothing. Undo does the same after a successful save; an Undo that fails
  shows an error toast with Retry, which continues from where it stopped.
- A number the target series already has (a second edition: paper and e-book) is added like any
  other, with a quiet "#N is already in the series" on the card, on the AI's guess and under
  "To a series from my library".
- A title from Google or the lookup saved into a series (step 2 or a slot) loses the series
  name in front of it when a separator follows, and a number marker after that (rule below). A
  title that is only the series name takes its Google subtitle first («Тёмная империя. Книга
  вторая»). The cut never leaves two books of one save, or a book and its series, with one
  title. A title typed by hand, and any book saved without a series, keeps its title.
- A book already on the shelf is said, never blocked: a search result of another edition, and a
  hand-typed title and author, get «В библиотеке уже есть «X»» (or «В вишлисте…») with the
  shelf book linked, and still Have / Want. On step 2 a book of the found series on the shelf
  outside the reader's series is held back only on a strong match, both surnames among the
  other side's names: "In your library" / "In your wishlist" as a link instead of Have / Want,
  and it is not added, cover-searched or expected. A weaker match (another script, or one name
  word in common) gets the same note as step 1 and keeps Have / Want, so the reader decides.
  A shelf link slides the window away before the book panel opens; while saving the links are
  plain text.
- Every search result links to its Google Books page, and the "Powered by Google" mark is shown
  beside the results (Google Books terms).
- A cover of another book of the series is taken from Google only when the result's title and
  author match the row (rule below), and is saved as a URL with the volume id and that result's
  year, like a picked book. Covers live only in the window's memory, never in the shared lookup cache. Once one is
  shown, the "Powered by Google" mark stands beside "Other books of the series".

## Shape

- Routes: `app/@panel/(.)add/page.tsx` intercepts a soft navigation to `/add` and renders the
  window over the current page (closing with `router.back()`); `app/add/page.tsx` renders the
  library with the window on a direct visit (closing to `/library`). The window renders nothing
  off `/add`, because the slot keeps its last match on soft navigation.
- `components/add/add-book-modal.tsx` — the shell (`Drawer` with `centered`: full screen below
  768px, 600px from 768, 680px from 1280; from 768 its top stays 84px down, or 8% of the
  screen's height if less, and it grows down as results come, scrolling inside past
  `100dvh - 7rem` — [designs/sticky-top.md](../designs/sticky-top.md)), slot mode, saving, Undo.
- `components/add/use-book-search.ts` and `search-step.tsx` — search as you type (400 ms, three
  characters), "Show more", Have / Want per row (the pair is a group named by the book's title,
  so the buttons are not just "Have / Want"), a book already on the shelf, "+ manually".
- `components/add/place-step.tsx` — the lookup (cancellable), the series card, the other books,
  "Where to add?".
- `components/add/use-series-covers.ts` and `lib/series-covers.ts` — covers for the other books:
  `GET /api/books/search?q=<title> <author>` per row not on the shelf, three at a time.
  `CoverRequests` belongs to the window (`add-book-modal.tsx`): a query answered, running or
  queued twice is not sent again, "Another series" and "Back" drop only what has not started
  (the server calls Google anyway), a failure moves on to the next row, closing the window
  aborts the rest. `matchCover` takes the first result with a cover whose title (after
  `normalizeName`) equals the row's or adds a subtitle after `:` or ` (`, and whose author's
  surname (the last word of three letters or more) is one of the book's authors' surnames; when
  the title and the author are in different scripts (Latin and Cyrillic), the whole title alone
  matches if it has three words of letters or more. The cover fades in over the placeholder
  (`BookCover` `reveal`).
- `lib/series-title.ts` — `seriesTitles(books, seriesTitle)`, called by `save` in
  `lib/add-books.ts` for the books of a save with a series. A title equal to the series name
  gets ". {subtitle}" when the search result had one (`subtitle` on the planned book, never
  sent). Then `stripSeriesPrefix` runs on every title that was not typed (`typedTitle`, set by
  the "+ manually" form, never sent): the front must equal the series name after
  `normalizeName` and be followed by `. `, `: `, `, `, ` — `, ` – ` or ` - `; then a marker
  («Книга», «Книжка», «Book», «Том», «Частина», «Часть», «Part», «Volume» with an Arabic or a
  Roman number, Latin or Cyrillic «І», «Х», «И», or an ordinal up to ten in the three
  languages, «друг-» only in its Ukrainian forms, followed by a separator or the end) goes
  too; what is left must have a letter. A cut title equal to the series name or to another
  final title of the save goes back to its whole title, until none repeats. The series lookup
  is sent the result's `subtitle` too.
- `lib/book-match.ts` — `shelfMatcher(books, series)` returns
  `(query: { title, subtitle?, authors }, foundSeries?) => { book, strong } | undefined`; it
  keys the shelf once per `books` / `series` (each caller holds it in `useMemo`), so a keystroke
  only keys the query. A match needs titles equal after `titleKey` (`normalizeName` without punctuation), each also without the
  shelf book's series name and the found series' name in front (`stripSeriesPrefix`), a title
  that is only that series name joined with its subtitle first (`wholeTitle`), and authors that
  agree as the cover card has them for an exact title: the shelf author's surname among the
  result's name words (`namesSurname`), or another script. It is strong when the result's
  surname is also among the shelf author's names. A strong match wins, then a library book. `titleKey`, `namesSurname` and the name helpers are shared with the cover card
  (`lib/series-covers.ts`). The shelf notes are `ShelfNote` and `ShelfMark` in
  `components/add/pick.tsx`; the manual form's note is a polite live region.
- `components/add/slot-list.tsx` — the missing numbers of a series and "Wait for release".
- The window follows [interaction-states.md](interaction-states.md): the shared `.btn-*`,
  `.btn-round` and `.field` and the base styles give the transitions, pressed opacity and
  reduced motion; the window's own pills (Have / Want, the series choices, "Have it now",
  "Wait for release", "+ manually"), the "Where to add?" cards and the source links add their
  hover and pressed colours. It opens as a sheet on a phone and pops in from 768px, and leaves
  the same way when closed; after "Add" it goes with the navigation, without an exit animation.
- `lib/add-books.ts` (save and undo), `lib/series-lookup.ts` (request, matching, missing
  numbers), `lib/flash-toast.ts` with `components/flash-toast.tsx` in the root layout, so the
  toast outlives the window.

## What the lookup answer becomes

| Answer | The window shows |
|---|---|
| `series`, confidence `high` or `medium` | The card "This is #N in the series", name, author · books · status, "according to" the first two source domains as links; "Found as: TITLE — AUTHOR" when the answer names its book; "Yes, this series" (chosen), "Another series" (opens "Where to add?" without the guess), "Standalone book". With "Yes": the other books, each with Have / Want, an unreleased one already on Want, and under its title where it is out (see below); the button counts every marked book. |
| `series`, confidence `low` | "Where to add?" flagged "AI is not sure, check", "Found as: …", the guess first as an option (it writes only the name and the number), "New series" chosen and filled with the book's title and #1 |
| `standalone` | "Where to add?" with "Standalone book" chosen, the sources and "Found as: …" |
| `unknown` | "Where to add?" with "Standalone book" chosen and "No series found for this book." |
| `429`, `502`, `503`, a network error | the same, with "Series search did not work:" and the translated reason |
| cancelled | the same, with no message |

A book typed by hand is looked up the same way. A search result without authors is not looked
up (the endpoint needs one) and goes straight to "Where to add?".

**Where a listed book is out.** Each other book of the series carries at most one label, from
its `published` flags (`editionNote` in `lib/series-lookup.ts`): "announced, YEAR" ("announced"
without a year) when it is out in no language; "Russian only" or "Ukrainian only" when it is
out in just one of the two; "original only" when it is out in neither; nothing when it is out in
both. A book without `published` (a server older than the client) is read from `released`:
nothing when out, "announced" when not. The labels describe editions, so they do not follow the
interface language. "Found as" is plain text: the model's title and author, never a link —
[../designs/lookup-client.md](../designs/lookup-client.md).

## From a series slot

`/add?series=<id>&number=<n>` (the series page's gaps and "Add a book to the series", and the
library's gap tiles link here): the
title "Add to series", the chip "In series: X · #n" (× returns to the plain search for this
window), the missing numbers of the series while nothing is typed — from 1 to the highest of
`totalBooks`, the books' whole numbers and `expected`, minus the numbers that have a book — with
"announced, YEAR", "waiting for release" or "release date unknown", and "Wait for release",
which adds `{ number, source: "manual" }` to `expected`. A picked or hand-typed book is added
with that series and number without a lookup. Without `number` the first missing number is
used, or the whole number after the highest (#3 after 1, 2 and 2.5).

## After adding

The window slides away first (`Drawer`'s `ref` hands its owner `leaveThen`), then
`router.replace`s by one rule, decided by the author on 2026-12-04:

- a book added to a series, picked or created in the window, Have or Want: `/series/<id>`;
- a standalone book marked Want: `/wishlist?section=standalone`, where a wanted book without a
  series always lands;
- a standalone book marked Have: `/library`. It is not in the wishlist at all, so the author's
  "a single book goes to Standalone books" is read as the wanted one; the owned one keeps the
  library, as before.

No request is needed to choose. Then a toast: "Added N books to “X”", "“X” is in your library" or "… in your wishlist", with
Undo for ten seconds; the toast waits while the pointer or the keyboard focus is on it. Undo goes
back to the page the window was opened from (`router.back()`, since the replaced entry sits right
after it), or to `/library` after a direct visit, but only while the reader is still on the page
the add sent them to; after they have moved on, Undo removes the books and leaves them where they
are. Undo refetches the library keys but not the series it has just deleted, so
the series page under the toast stays as it was until it is left instead of saying "Series not
found" for a moment; a later visit to that address asks again and gets the 404. Moving a wishlist book to the library keeps the window open and has the same ten-second
toast.

## Trade-offs accepted

- **Wanted books of a series open the series, not the wishlist**: the series page shows every
  book of it, which the author preferred over the wishlist row
  ([wishlist-tabs.md](../designs/wishlist-tabs.md) chose the section before).
- **The toast appears once the window is gone**, with the new page, so Undo is never pressed
  while the window is still sliding away.
- **The toast lasts ten seconds**; after it is gone the books are removed from their panel.
- **Replacing the address from the intercepted window** leaves the page underneath twice in
  history when it is also the destination (adding from a gap of the series page); Undo's
  `router.back()` lands on the same page.
- **A second edition is not blocked**, only noted; the number shows twice on the series page.
  A slot opened with a number the series already has (only by typing the address) is not noted.
- **The lookup's `released` flag can be wrong** (it called a book announced that had been on
  sale for a month), so it only presets Want and never hides Have / Want; the labels follow `published`, which
  can be wrong the same way. A book wrongly called released starts unmarked and goes to no `expected`.
- **A book out only in Russian, only in Ukrainian or only in the original is not preset to
  Want**: Have / Want follows `released` ("out anywhere"), and the label says the rest.
- **"Found as" repeats the input when they match**: telling a Russian title from its English
  `foundAs` would need transliteration.
- **The expected year is not saved on an added unreleased book**: `Book.year` is the year of
  an edition Google found, and a release forecast is not one
  ([../designs/book-year.md](../designs/book-year.md)). A cleared unreleased book keeps its year
  in the series' `expected`.
- **The year saved is the edition's, not the first publication's**: the picked result's year,
  and for another book of the series the year of the result whose cover it took; a row with no
  matched cover gets none. It can be changed in the book panel.
- **Adding a book does not remove its number from an existing series' `expected`**: the window
  only adds numbers. The leftover entry is harmless, because the series page and the gaps look
  at the books first, and a book added from a slot leaves the same trace.
- **A cover from Google can belong to another book** with the same title and a shared name, or,
  across scripts, the same title of three words or more. The reader changes it in the book panel
  ("Covers from Google Books" or a link). A failed or quota-limited search leaves the
  placeholder silently, and "Add" does not wait for covers still being searched. A cover has no
  link of its own to Google Books; the mark beside the list stands for all of them.
- **Up to ~15 Google calls per found series**, on the quota shared with the search; about 55
  long series a day would spend a 1,000-query daily quota.
- **The shortened title is first seen on the series page**, not before saving; "Rename" in the
  book panel fixes a wrong cut. Only the series' own name is taken off (an original-language
  prefix stays), and number words past ten are not markers.
- **A shelf link leaves the window**, and Back opens an empty one. Notes look only at the first
  500 books, compare whole titles only («Последнее желание (сборник)» is not «Последнее
  желание»), and a series book found elsewhere on the shelf stays there: its number is a gap
  until it is moved from the book panel: "Add" does not move it, since an add never changes a
  book already saved, and the link opens it for editing. A surname written first counts as a
  first name, so such a match is only a note. Another edition on the wishlist gets no "Have it
  now".
- **Fractional numbers** (novellas such as #2.5) are offered as other books but never counted
  as missing.
- **The old details step is gone**: format, status, rating, genres, tropes, links and the note
  are set in the book panel after adding.

## Recovery

Nothing to repair: the window keeps no state of its own. A book added twice is deleted from its
panel; a series created by mistake is deleted from its page, which keeps its books as
standalone.

## ADRs

None.
