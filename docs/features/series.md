# Feature: series and ownership

**Last verified against code:** 2026-12-06

## What it does

Turns the shelf into a catalogue. A book is either owned or wanted; a book can belong to a
series with a number; a series has its own status and note. What is wanted next, series by
series, is the wishlist ([wishlist.md](wishlist.md)). Design and reasons: [library-and-wishlist.md](../designs/library-and-wishlist.md).

## Invariants

- A series, like a book, belongs to exactly one user, set from the session and never from the
  request body. Another user's series is indistinguishable from a missing one (`404`).
- A book can only point at a series of the same user. Creating or updating a book with another
  user's `seriesId` answers `400`.
- A `seriesNumber` without a `seriesId` is rejected: on create by the schema, on update by
  the book service. Taking a book out of its series (`seriesId: null`) clears the number with it.
  Books saved before this rule may still hold a number with no series; the client ignores it.
- A book stored without `ownership` is owned. Queries never match on `ownership: "owned"`;
  they exclude `"wanted"`.
- Reading status and ownership are independent: a wanted book may be marked read, and an owned
  one may be "want to read".
- Deleting a series never deletes books: they lose `seriesId` and `seriesNumber` and become
  standalone, and each keeps the series' genres and tropes followed by its own stored ones
  (duplicates ignoring case dropped, cut to 12 genres and 30 tropes from the end). The series
  and all its books change in one transaction, or nothing changes
  ([../designs/series-delete-keeps-tags.md](../designs/series-delete-keeps-tags.md)).

## Endpoints

Everything requires a session (`401` otherwise).

| Method and path | Answers |
|---|---|
| `POST /api/series` | `201` with the series. `400` on an empty title, an unknown status, a `totalBooks` that is not a whole number from 1 to 200, or an unrecognised field. |
| `GET /api/series` | `200` with `{ series }`, each with `ownedCount` and `wantedCount`, newest first. |
| `GET /api/series/:id` | `200` with `{ series, books }`; books by number, unnumbered last. `404` for a missing, foreign or malformed id. |
| `PATCH /api/series/:id` | `200` with the updated series. `null` clears `author`, `note`, `totalBooks` and `annotation`; `null` for `ageRating`, `desire` or `expected` answers `400`. `404` as above. |
| `DELETE /api/series/:id` | `204`. The books are kept, unlinked and given the series' genres and tropes, in one transaction. `404` as above. |
| `GET /api/wishlist` | The v3 wishlist in three groups, see [wishlist.md](wishlist.md). |
| `GET /api/tropes` | `200` with `{ tropes }`: the user's own tropes, each once, sorted. Feeds suggestions in the tag input. |
| `GET /api/books` | Gains `?ownership=owned\|wanted`, `?seriesId=`, `?genre=`, `?trope=` and `?q=` (a case-insensitive text match on title and author, treated as plain text). `400` on an invalid value. |

**What "absent" and `null` mean on a book:** `PATCH` with `seriesId: null` and
`seriesNumber: null` takes the book out of its series; the same goes for `notes` and
`annotation`. The arrays `genres`, `tropes` and `links` are replaced as a whole, and an empty
array clears them.

## Missing numbers

The Library has its own rule ([v3-library.md](../designs/v3-library.md)): every whole number up to the largest of
`totalBooks`, the highest book number and the highest `expected` number that has no book, owned
or wanted, is missing, and each run of them is one dashed gap tile, which shows the earliest
`expectedYear` its numbers have in `expected` ("Not before 2027").

## The series page

`/series/[id]` is `components/series-page.tsx`, the v3 page
([../designs/v3-series-page.md](../designs/v3-series-page.md)), reading `GET /api/series/:id`.

- **Header, read-only.** The title in Playfair with the age (`AgeChip`, "16+", named "Age 16+")
  glued to the title's last word by a no-break space, so the two wrap together while a long word can still break; the author and the
  outline status chip; Genre and Tropes rows; the series annotation. A navy card says how many
  are owned ("2 of 6 owned") with `SeriesSegments` stretched across it; the count is the
  library's: every book of the series, unnumbered ones included, and every missing number.
  Below 768 px the card is a strip, and genre, tropes and annotation fold behind a round
  "Show more" button on the card's bottom edge.
- **My note** (`series-note.tsx`) is edited in place: its pencil, or "Add a note", turns it into
  a field; leaving the field saves it (`PATCH` of `note`, `null` when emptied) with a "Saved"
  toast and Undo; Escape drops the change, and nothing is sent later when the page goes away, and the focus goes back to the pencil or to "Add a note"; a failure keeps the typed text and shows an error
  toast with Retry.
- **Edit mode** (`series-edit.tsx`), behind the pencil next to the title: Title, Author, Status
  (four segments), Books in the series (a whole number from 1 to 200 typed as text, so "1e" or "-" is refused instead of read as empty; empty clears it), Expected, Age (Not set, 12+, 16+,
  18+), Genre, Tropes and Annotation, then "Delete series" on the left and Cancel and Done on
  the right. Done checks the title (not blank), the count and the expected years, then sends every field, `expected` whole, in one
  `PATCH` and closes; a refused save stays in the form with the reason, and Done can be pressed again. Cancel is held while a save is on its way; Cancel, and Escape on a phone, drop the changes. From 768 px the focus goes to Title when the form opens, and back to the pencil after Cancel or Done. From 768 px the form replaces the header card and keeps the progress
  card and the note beside it; below, it is a near full-screen sheet (`Drawer`). "Delete series"
  asks in `ConfirmDialog` (the books stay in the library as standalone books and take the series' genres and tropes, as `DELETE` does)
  and then goes to `/library`. There is no co-author field (the model has one `author`).
- **Expected numbers** (`expected-editor.tsx`): on the page a run of missing numbers is one row
  with the earliest `expectedYear` of its numbers and that entry's source ("Added by hand: not
  before 2027", "According to FantLab", "AI estimate"). In edit mode the Expected row lists the
  entries by number, `#N`, an optional year (1900–2200), the source and ×. "Add number" (or
  Enter) adds a `manual` entry; a number above zero, `2.5` allowed, that has no book and no entry,
  at most 50 entries. Changing a year makes the entry `manual`. Design:
  [series-ai-fill.md](../designs/series-ai-fill.md).
- **Fill empty fields with AI** (`series-ai-fill.tsx`, rules in `lib/series-fill.ts`): the
  button in the form's navy bar sends `{ title, authors: [author] }` to series lookup
  ([series-lookup.md](series-lookup.md)), no `language`, so the Add window's cache entries
  match; it is disabled without a title and an author. While it thinks, a panel above the
  fields shows skeleton lines and Cancel (which aborts); the form stays editable, Done aborts
  and saves, Cancel of the form aborts and drops everything. When the answer arrives,
  `suggestionsFor` compares it with the form as it is then:
  - Status: `ongoing` or `complete`, only when the form says Unknown.
  - Books in the series: the largest whole number among the answer's and the series' books, when
    the field is empty or lower. The count is never lowered.
  - Expected, only when the answer's confidence is not `low`: a number out in no language that
    has no book and no entry is added with its year; an `ai` entry with another year gets the
    new year; an `ai` entry the answer lists as out, or whose number now has a book, is removed.
    A `manual` or `fantlab` entry is never touched; an `ai` entry the answer omits stays.
  - Age, Genres, Tropes, only when the answer's confidence is not `low` and the field is empty
    (Not set, no genre, no trope): the answer's `age` as `12+`, `16+` or `18+`; its genres,
    translated; its tropes as chips. A trope the reader already has on a book or a series
    (compared ignoring case and `ё`, as the books and series are when the answer arrives, since
    on a series page opened directly they may still be loading when it is asked) is offered in
    the reader's spelling, so the trope filter
    does not get it twice. The row is accepted whole; one trope is removed in the Tropes field
    after ✓. Design: [series-ai-tags.md](../designs/series-ai-tags.md).
  - Annotation, only when the field is empty when the button is pressed: the same click also
    asks `POST /api/annotations/draft` with the series' title and author, the interface's
    locale and `subject: "series"` ([annotation-draft.md](annotation-draft.md)), in parallel
    with the lookup and aborted with it. The panel waits for both and appears once. A draft
    adds the last row: the text, wrapped, and its sources; the row's buttons are named
    "Accept: Annotation" and "Reject: Annotation". A draft that fails, hits its own daily limit
    or finds nothing adds no row and no error; the other rows still show. When the lookup is
    `unknown` or `standalone`, or fails, but the draft has a text, the panel shows that one row
    without the "Found" line; when the series has nothing else to fill, the row alone follows
    "Found". After a lookup answered `429`, the next fills ask for no draft until a lookup
    succeeds again, so each click over the limit does not pay for one. ✓ puts
    the text into the Annotation field only if it is still empty, where it can be edited before
    Done. Design: [series-ai-annotation.md](../designs/series-ai-annotation.md).

  The panel says "Found: <name> (<original>)" with up to two sources, "AI filled N fields", the
  hint, Reject all and Accept all, one row per suggestion with ✓ and ✕ (a burgundy bar on the
  left), and "AI can be wrong…". ✓ puts the value into the form (`applySuggestion` checks again
  and does nothing if the field was filled in the meantime); nothing is saved before Done. Rows
  and the panel fade out. Other answers: `unknown` or `standalone` say "AI is not sure which
  series this is" with Try again; no suggestion says "Everything AI knows is already here";
  `502` and `503` show the existing lookup error texts with Try again; `429` has the form's own
  text ("Today's search limit is used up. Fill the fields in by hand or try again tomorrow.") and
  no Try again. Those
  three states also have Hide, which the design left out: without it a panel with nothing to
  accept could only be closed with the form.
- **Books** (`series-books.tsx`): the slots of `seriesSlots` (`lib/shelves.ts`, shared with the
  library), by number, unnumbered books last. A book row is one link to `/books/[id]`, which opens
  the book panel over the page: `#N` (on the cover below 768 px), the cover, the title, one meta
  line (the status in the format's words and the format, or only "In wishlist" for a wanted book)
  and, for a book being read, a progress bar from `GET /api/progress`. A gap row shows `#4–6`, a
  dashed cover, "Not in the catalogue yet" and a round `+` to `/add?series=…&number=<first>`.
  Under the list, "Add a book to the series" opens the Add a book window over the page at
  `/add?series=…` with no number, for a book the lookup did not recognise: the window takes the
  first missing number, or the whole number after the highest (#3 after 1, 2 and 2.5) ([add-book.md](add-book.md), "From a series
  slot"). Neither the window nor the book panel can change that number yet (Trade-offs).
- **States:** a skeleton while loading, "Series not found" for a `404`, "Could not load this
  series" with Try again, and "No books in this series yet" with "Add a book" for an empty series.
  A series in the cached `/api/series` list is drawn at once with its books from the cached book
  list (`fallbackData` in `useSeries`) and refreshed when its own request answers; a click shows
  `series/[id]/loading.tsx` (the skeleton) at once, and `@panel/series/[id]/loading.tsx` (empty)
  keeps the panel slot from holding the navigation back —
  [../designs/perceived-speed.md](../designs/perceived-speed.md).

## Data

`Series` (`server/models/series.js`): `userId`, `title`, `author`, `status`
(`ongoing | readable | complete | unknown`; `readable` is a series still coming out whose books so
out far can be read as they are, see [../designs/readable-series.md](../designs/readable-series.md)), `note`, `totalBooks` (optional whole number, 1 to 200: how
many books the series has or has announced), `genres` (free text: 1 to 40 characters, up to 12, unique ignoring case), `tropes` (up to 30, 60
characters each), `annotation` (up to 5000 characters), `ageRating` (`none | 12 | 16 | 18`,
default `none`), `desire` (`high | normal | someday`, default `normal`, for the wishlist row of
the series), `expected` (up to 50 `{ number, expectedYear?, source }`: a number above 0, unique
in the list; a whole year from 1900 to 2200; `source` one of `fantlab | ai | manual`, where `ai` marks a
number taken from [series lookup](series-lookup.md); replaced as a whole, `[]` empties it), `tagsMerged` (internal), timestamps; index `{ userId, createdAt }`.
Series saved before the v3 fields read with the defaults and an empty `expected`. A book of the
series is returned with the series' `ageRating` when it is set (not `none`), otherwise with its
own. Design:
[../designs/v3-data-model.md](../designs/v3-data-model.md).

`Book` gains `ownership` (`owned | wanted`), `seriesId`, `seriesNumber`, `genres` (the same
rule as on a series, in `validation/genre.js`), `tropes`, `links` (`{ kind, languages, url }` with `kind` one of `paper | ebook | audio | online`,
default `paper`; `languages` 1 to 4 distinct values of `ru | uk | en | other`; http(s) only — a
body with the old single `language` answers `400`, and a link stored before reads as
`languages: [language]`), `notes` and `annotation`; index `{ userId, seriesId, seriesNumber }`. The
client offers a list of defaults (`DEFAULT_GENRES` in `lib/books.ts`) plus every genre
the user's own books and series use (`lib/genres.ts`), and a field to add another.
Design: [../designs/custom-genres.md](../designs/custom-genres.md).

## Trade-offs accepted

- **Every fill of a series without an annotation pays a draft**, about $0.02 to $0.04, also
  when the row is rejected, and the panel waits for it: about 8 s when the lookup is cached.
  A failed lookup also waits for the draft, so the paid text is still offered; its error shows
  only when there is no draft.
- **Counts come from one aggregation per list request**, not stored on the series, so they can
  never disagree with the books. At a few hundred books this is cheap.
- **The wishlist's query is capped at 2,000 books** (`findForWishlist`). A personal shelf is
  far below that.
- **No uniqueness on series titles.** Two series may share a title; the author tells them
  apart by author and notes.
- **The progress card counts unnumbered books**, as the library's segments do, so "2 of 6"
  can include a book with no number.
- **A wrong cached lookup answer stays up to 30 days.** There is no "Ask again" past the cache:
  the model would likely repeat itself, and bypassing it would let one user rewrite the shared
  entry. The Expected row fixes the series by hand.
- **A fill cancelled with Cancel still counts toward the daily lookup limit**; the request has
  already gone out.
- **AI never suggests "Readable now"**, and only raises the count.
- **AI adds nothing to a filled genre, trope or age field**, even when the answer has more.
- **AI tropes are in the edition's language**, and often missing: the pages the lookup reads
  (FantLab, LitRes, publishers) rarely name tropes, so the row appears for few series (2 of 9
  in the 2026-12-04 run).
- **The number of a book added from "Add a book to the series" is the window's guess**: the
  first missing number or the whole number after the highest. Slot mode has no number field, and the
  book panel shows a book's number without editing it; removing the series chip (×) leads to
  "Where to add?" with a number field, at the cost of a lookup.
- **At 768 px every trope shows**; the mockup's "+2" fold is not built.
- **Done sends every field**, not only the changed ones; one person edits a series.
- **Genres and tropes live on the series; the annotation stays the book's.** A book with a
  `seriesId` is returned with the series' values in `genres` and `tropes` (the overlay is
  `toBookDto(book, series)`); the values stored on the book are kept and come back if it leaves
  the series. Its `annotation` is always its own (v3 decision 21, since 2026-11-26; before
  that the series' description was returned in its place), and the series' description is the
  series' `annotation`, shown on the series page. Putting a book into a series adds its genres
  and tropes to the series and gives the series the book's annotation as a description if it
  has none. A series saved before this took the union
  of its books' tags the first time it was read and was marked `tagsMerged`; one created
  through the API is born merged, so tags an author removes are not brought back. Design:
  [series-tags.md](../designs/series-tags.md).
- **A trope cannot be true of one book of a series only.**
- **A missing number has no title.** Only the count of the series is stored, not its list of
  titles, so a gap says "#4" until the book is added. Fetching titles belongs to the AI stage.
- **An expected number stays when its book arrives.** `expected` is not cleaned when a book with
  that number is added; whoever reads it skips numbers that have a book.
- **A deleted series' description and age rating are not handed to its books.** A book has its
  own annotation, and it falls back to its own age once the series is gone. Tags over a book's
  limit are dropped from the end, so its own hidden ones go first.
- **Deleting a series needs a replica set** for its transaction; Atlas is one.
- **The size is the author's word.** It is not checked against anything; a book numbered above
  it raises the total shown, it does not fail.

## Recovery

Books saved before this feature have no `ownership`, no tags and no links; they read as owned
with empty arrays and need no repair. A series whose books were all removed stays in the list
with zero counts; delete it from its page. To find books pointing at a deleted series, which
should not occur because deleting unlinks them in the same transaction:

```js
db.books.find({ seriesId: { $nin: db.series.distinct("_id") }, seriesId: { $exists: true } })
```

## ADRs

None for user series. The shared series lookup cache: [ADR 0001](../adr/0001-shared-reference-data.md).
