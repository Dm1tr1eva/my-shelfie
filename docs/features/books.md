# Feature: books

**Last verified against code:** 2026-12-06

## What it does

Lets a signed-in user keep a personal list of books: add one by hand, list and filter it,
read or edit a single entry, remove one. No sharing, no catalogue shared across users — one
list per user, matching the Stage 0 scope decision in [../ROADMAP.md](../ROADMAP.md).

## Invariants

- A book always belongs to exactly one user (`Book.userId`), set once at creation from the
  authenticated session and never from the request body.
- `status` is one of `want | reading | dropped | read`; `rating`, when present, is `1`–`5`.
- `format` is `paper`, `ebook` or `audio`, default `paper`, chosen per book and not shared with
  the series. A book saved before the field existed reads as `paper`: Mongoose applies the schema
  default when it loads the document, so there is no migration and the DTO adds no fallback.
- `desire` is `high | normal | someday`, default `normal`; `ageRating` is `none | 12 | 16 | 18`,
  default `none`. The default is the "not set" value, so neither can be cleared with `null`. Old
  books read with the defaults, the same way as `format`. A book in a series whose `ageRating` is
  set (not `none`) is returned with the series' value; otherwise with its own, which is kept
  either way and comes back if it leaves the series.
- `review` is no longer written. It meant the same as `notes` in the v3 design: the DTO
  returns an old `review` as `notes` when `notes` is empty and never returns `review`, and any
  `PATCH` of `notes` (`null` included) also clears the stored `review`, so clearing the note
  cannot bring the review back. Design: [../designs/v3-data-model.md](../designs/v3-data-model.md).
- A book that **enters** `reading` gets `startedAt`, and one that enters `read` gets
  `finishedAt`, set to today (the current UTC date at midnight) when the request sends no such
  date and the book has none. It enters a status when it is created with it or when a `PATCH`
  sets a status different from the stored one; sending the stored status again sets nothing. A
  date in the request, or `null`, always wins; a stored date is never overwritten; leaving a
  status never clears a date; `read` does not set `startedAt`; `dropped` and `want` set nothing.
  Design: [../designs/auto-reading-dates.md](../designs/auto-reading-dates.md).
- A caller can only see, change or delete their own books. A book that exists but belongs to
  someone else is indistinguishable, from the outside, from a book that does not exist.

## Shape

Three layers, per `CLAUDE.md`: `controllers/bookController.js` (parses and validates the
request with Zod, calls the service, maps the result through a DTO) →
`services/bookService.js` (the series rules and the reading dates set by the status; a
`PATCH` that sets a status or touches the series reads the book once first) → `repositories/bookRepository.js` (every `Book` Mongoose call,
`userId` as the required first parameter of each method, folded into the query itself rather
than checked afterwards — so another user's book is indistinguishable from a missing one).
The repository also absorbs Mongoose's `CastError`: a malformed id returns `null`, the same
"not found" every caller already handles, instead of an exception only some callers would
know to catch. Validation schemas live in
`validation/bookSchemas.js`; the response shape in `dto/bookDto.js`.

Errors are not caught in the controller. Validation goes through `validation/validate.js`,
which throws a `400` `HttpError` with each issue as `field: message` (`body: …` for the
whole body), joined by `; `; a service throws `HttpError` for a failure it knows (`400
seriesId: unknown series`, `400 seriesNumber: needs a seriesId`). Anything else reaches the
central handler (`middleware/errors.js`), which answers `500` with the text the route names
through `failsWith` (`Failed to create book`, …) and logs the method, path and stack. Design:
[../designs/central-error-handler.md](../designs/central-error-handler.md).

## Endpoints

All routes are mounted at `/api/books` and require `requireAuth` (a valid `token` cookie).
Every request body is validated against a `zod` schema that mirrors `server/models/book.js`
exactly and rejects an unrecognized field — sending `userId` or `_id` in a body answers `400`,
it does not get silently dropped.

| Method and path | Answers |
|---|---|
| `POST /` | `201` with the created book. `400` on a schema violation (missing `title`/`author`, bad `status`/`rating`, a `year` that is not a whole number from 1000 to 2100, a `coverUrl` that is not an `http(s)` address, an unrecognized field — `review` included). |
| `GET /` | `200` with `{ books, total, page, limit }`, scoped to the caller. `?status=` filters; `?page=`/`?limit=` paginate (default `page=1`, `limit=20`). Also `?ownership=`, `?seriesId=`, `?genre=`, `?trope=`, `?q=` — see [series.md](series.md). |
| `GET /search?q=&startIndex=` | `200` with `{ results, nextStartIndex? }`, up to ten Google Books matches for the text, starting at `startIndex` (0 to 40, default 0); `nextStartIndex` is present only when another page may follow. `400` unless `q` is 3–200 characters and `startIndex` is the only other parameter. `502` when Google fails. See "Book search" below. Registered before `/:id`, or `search` would be read as an id. |
| `GET /:id` | `200` with the book. `404` if it does not exist, belongs to another user, or `:id` is not a valid ObjectId. |
| `PATCH /:id` | `200` with the updated book. `400` if the body carries no recognized field, or a value fails schema validation. `404` under the same three conditions as `GET /:id`. |
| `DELETE /:id` | `204` with no body; the book's progress entries go with it ([reading-progress.md](reading-progress.md)). `404` under the same three conditions as `GET /:id`. |

**What "field absent" means on `PATCH`:** a field missing from the body is left untouched. A
body with none of the schema's fields present answers `400` ("No updatable fields provided").

**What `null` means on `PATCH`:** clear the field. Allowed for the optional fields only —
`coverUrl`, `description`, `year`, `rating`, `pages`, `durationMinutes`, `recommend`, `startedAt`,
`finishedAt`; `null` for `title`, `author`, `status`, `desire`, `ageRating`, `moods` or `quotes`
answers `400`. Mongoose stores `null`, and the DTO omits it, so a
cleared field is absent from the response exactly like one that was never set. A cleared date
stays cleared — `null` is not coerced into 1970; a test pins that. `status: read` with
`finishedAt: null` stores the book as read with no date (and `reading` with `startedAt: null`
likewise), which is how a client says "finished long ago, date unknown".

**Response shape:** `id` (string), `userId` (string — not secret; the caller already knows it
is their own book), `title`, `author`, `status`, `format`, `desire`, `ageRating`, `moods`,
`quotes`, `createdAt`, `updatedAt`, plus whichever of
`coverUrl`/`googleVolumeId`/`year`/`description`/`rating`/`pages`/`durationMinutes`/`recommend`/`startedAt`/`finishedAt`
are set. An unset optional field is omitted from the object, not sent as `null`. No `_id`, no
`__v`, no `review`.

**The cover address.** `coverUrl` is an `https` or `http` address accepted by `z.httpUrl()` —
the same rule as `links[].url` — of at most `COVER_URL_MAX` (2,000) characters, or `""`.
`javascript:`, `data:` and any other scheme answer `400`, on `POST` and `PATCH` alike. `""` and
`null` (on `PATCH`) both clear it. Google Books covers arrive as `https` (the search rewrites
`http`); `http` stays allowed for an address typed by hand. `z.httpUrl()` also refuses a host
that is `localhost`, an IP address, or not in Latin letters (`пример.рф`), which the client's
`isHttpUrl` accepts. Design: [../designs/cover-url-validation.md](../designs/cover-url-validation.md).

**The v3 fields and their limits.** `pages` and `durationMinutes`: whole numbers from 1 to
10,000, allowed on any format (the client shows duration for an audiobook and pages otherwise).
`moods`: up to `MOODS_MAX` (12), each 1–`MOOD_NAME_MAX` (40) characters after trimming, unique
ignoring letter case, through `validation/textList.js` like genres. The mood constants are their
own, not the genre ones: today the numbers match, but moods are not genres and may change on
their own. Pages, duration and quote pages share `BOOK_LENGTH_MAX` (10,000). `recommend`: `yes | maybe | no`. `quotes`: up to 50
`{ text, page? }`, text 1–2,000 characters after trimming, page 1–10,000, no other field;
replaced as a whole, an empty array clears them.

**Body size.** `express.json` accepts up to 512 KB (`server/app.js`). The largest valid book —
50 quotes of 2,000 Cyrillic characters, plus the note, annotation, moods and tropes at their
limits — is about 230 KB, and a test sends it. A larger body is refused by Express with `413`
and an HTML page, not `{ error }`; only a body far past the documented limits can get there.

## Book search

`services/googleBooksService.js` calls the Google Books `volumes` endpoint with `GOOGLE_BOOKS_API_KEY`
and maps each volume to `{ volumeId, title, subtitle?, authors, year?, pageCount?, coverUrl?, link? }`
(`pageCount` only when Google has a positive whole number, so the add flow can prefill `pages`;
`year` only when the date starts with a year from 1000 to 2100, so a "0000" date cannot make
adding the book fail with `400`). Design and
the terms it honours: [google-books-search.md](../designs/google-books-search.md).

- **Free text only.** `q` goes to Google as typed: `inauthor:` and `intitle:` find nothing for
  Cyrillic, while plain text finds the book.
- **Paging, five pages at most.** `startIndex` goes to Google as given; the page size is fixed
  at ten. `nextStartIndex` is sent when Google returned a full page of ten volumes (counted
  before volumes without a title are dropped) and the next page would still start at 40 or
  below, so the most a search shows is fifty. Google's own `totalItems` is not used: it is an
  estimate that changes between pages. Past fifty, narrowing the text finds the book faster
  than scrolling.
- **Covers are https.** Google returns `http://` thumbnails; the service rewrites them, or the
  deployed HTTPS site would log mixed-content warnings.
- **Optional means optional.** Only `volumeId` and `title` are guaranteed; a volume without a
  title is dropped. `link` is `canonicalVolumeLink`, falling back to `infoLink`, which for
  e-books is a Google Play Books page. `subtitle` is trimmed and left out when blank; the Add
  a book window uses it only for a title that is just the series name.
- **Failure is a `502`.** A non-2xx answer, a network error or the 8-second timeout throws
  `UpstreamError`, an `HttpError` the central handler answers as `502` with a generic message.
  Google's own text never reaches the client. A missing key is a plain `500`: a misconfiguration is not Google's
  fault. Google answered `503` twice in a row on 2026-10-08 and was fine a minute later.
- **The key stays on the server.** It is read from the environment, sent only to Google, and a
  test pins that it cannot appear in a response.
- **Nothing is copied.** The responses carry no `Cache-Control`, so no result is cached or
  stored. A book added from a result keeps `googleVolumeId` and a `coverUrl` pointing at
  Google; the description is not copied.

## Frontend consumer

`client/lib/books.ts`: `useBooks()` and `useBook(id)` (`swr` hooks) read; `useBookActions()`
creates, updates and deletes, then revalidates every library key (`/api/books`,
`/api/series`, `/api/wishlist`, `/api/tropes`) through the current `SWRConfig` cache. After a
delete the deleted book's own key is left alone — refetching it would answer `404` and put an
error in the browser console.

The screens, from the handoff in [../design/](../design/), are described in
[series.md](series.md) and [../designs/library-and-wishlist.md](../designs/library-and-wishlist.md).
The list is loaded once with `?limit=500` — no pagination UI, so a shelf past that size would be
silently truncated, and the counts and gaps with it — and everything else is derived on the
client.

- `/library` — `components/library.tsx`, the v3 library
  ([../designs/v3-library.md](../designs/v3-library.md)), derived in `lib/shelves.ts`. Every
  book, owned and wanted, on one page: a shelf per series (newest first), then "Standalone
  books" by title. A series shelf holds its books by number (unnumbered last) and one dashed
  gap tile per run of missing whole numbers, counted up to the largest of `totalBooks`, the
  highest book number and the highest `expected` number; the gap opens
  `/add?series=…&number=<first>`. When `Series.expected` gives a year for any number of the
  run, the tile says "Not before <the earliest of them>" from 768 px (and in its accessible
  name at every width); the source is left to the series page. A half number (#2.5) is a book
  and never fills a gap. Seven slots a row from 64rem (1024 px at the default font size), four
  below — `matchMedia` asks the same query as Tailwind's `lg:`, so the count and the grid
  never disagree; a series of seven slots shows whole, a longer one shows one slot fewer and a
  "+N more" tile (N books and missing numbers) to `/series/[id]`; standalone books wrap onto
  as many shelves as they need. The series header (title, author, status, `SeriesSegments`) is
  one link to the series page. A tile is a cover, a two-line title and one meta line: status
  and rating for an owned book, "In wishlist" with a dimmed cover for a wanted one; below 768
  px the text is for screen readers only. Search matches title, author or series title. The
  filter button opens `FilterPanel` in a `Drawer` (side panel 420 px from 768 px, bottom sheet
  below; Esc, scrim and × close it, focus moves in and back; the portal is mounted only in the
  browser, so a server render draws nothing): I have, Status, Format, Genre, Age (only when
  some book has one), Tropes (with search), Author, Series status (with "Standalone books"),
  Link language, Link type, Rating (5, 4, 3 and lower, none). Status and Rating match books
  you have only: a wanted book shows neither, so it never matches one. Genre, Tropes and
  Author fold after four. The choices are a draft until "Show N books", whose count follows
  it; Reset empties the draft, closing drops it. Applied filters show as removable navy pills
  under the title and as a count on the button. Under a search or a filter a series shows only
  its matching books and disappears when none match; segments always describe the whole
  series. Gap tiles stay under a search and under the series-wide groups (genre, tropes, age,
  series status, author — a series book carries its series' genres, tropes and age) and hide
  as soon as a group about single books is on (I have, Status, Format, Rating, Link language,
  Link type, `BOOK_FILTER_KEYS` in `lib/filters.ts`): a missing book has none of those. The
  search and the applied filters are kept in the address (`lib/library-params.ts`): `q` and
  one parameter per group, repeated per value, in the panel's order
  (`/library?q=ash&have=wanted&genre=Fantasy`). The page reads them once with
  `useSearchParams` (inside a `Suspense` boundary in `app/library/page.tsx`, as the Next guide
  for `useSearchParams` advises and `/add` already does; the 16.3 build passes with or without
  it, checked 2026-11-26) and writes every change — typing, "Show N books", Reset, removing a
  pill — with `history.replaceState`, so a reload or a way back from a book or a series
  restores them and typing adds no history entries. Unknown parameters, values outside a fixed
  group's list (I have, Status, Format, Age, Series status, Rating, Link language and type),
  empty values, repeats and values over 200 characters are dropped without an error; free
  values (genre, trope, author) are kept as they are, and one the library no longer has shows
  as a pill that removes it. No tabs, stats line, view toggle or series notes, as in the v3
  handoff.
- `/wishlist` — `components/wishlist.tsx`: three groups of rows from `GET /api/wishlist` with a
  desire pill that cycles, search and the library's filter panel —
  [wishlist.md](wishlist.md), [../designs/v3-wishlist-page.md](../designs/v3-wishlist-page.md).
- `/books/[id]` — the v3 book panel, `components/book-panel.tsx`
  ([../designs/v3-book-panel.md](../designs/v3-book-panel.md)). A cover, a tile or a row link
  anywhere in the app is a soft navigation that the root `@panel` slot intercepts
  (`app/@panel/(.)books/[id]`): the panel opens over the page it came from, the address becomes
  `/books/<id>`, and closing (×, Escape, a click on the scrim) is `router.back()`, so the page
  underneath, its scroll, search and library filters stay as they were and the focus goes back
  to the cover that opened it. `@panel/default` renders nothing, and so does `@panel/series/[id]`: the series name in the panel's header is its one link out, and that page moves the slot off the intercepted book (without it the same book could not be opened again from the series page, checked 2026-11-26 on Next 16.4.5). The slot keeps its last page mounted, so the panel also renders nothing once `usePathname()` is no longer `/books/<id>`, and asks for its book again when the address comes back to it (Back and Forward), so a book deleted in between shows as not found. The Next guide closes a modal with a
  catch-all `@panel/[...catchAll]` page instead; that slot matched every address, and an unknown
  one answered `200` with an empty page instead of `404` (checked with `next start`, 2026-11-26). A
  direct visit or a reload of `/books/<id>` renders the library with the panel open
  (`app/books/[id]/page.tsx`); closing it replaces the address with `/library`. With `?review`
  in the address (Finished on Home, [home-stats.md](home-stats.md)) the panel asks for the book
  again, then scrolls Impressions to its top, puts the cursor at the end of "My note" and drops
  `review` from the address; without it nothing moves. The panel is
  the `Drawer` at 460 px from 768 px and 500 px from 1024 px over a lighter scrim
  (`scrim-light`, 0.28), and a sheet from 32 px below the top with a grab handle on phones.
  Inside, while loading: a skeleton; a `404` (another user's, deleted or malformed id): "Book
  not found" and Close; any other failure: "Could not load this book" and Try again. A book
  already in the library's cached list (`BOOK_LIST_KEY`) is drawn from it at once
  (`fallbackData` in `useBook`) and refreshed when its own request answers; opening sends that
  request once. A change made before that answer is saved against the listed copy: autosave
  reads the book through `cachedBook`, the book's own key first and the list second, since
  `fallbackData` is never written to the cache. A click shows `@panel/(.)books/[id]/loading.tsx` at once: `BookPanelLoading`, a
  dialog with the cached title and series, a skeleton and no fields, replaced by the panel when
  the route answers; the panel then mounts with `appear={false}`, so it does not slide in a
  second time — [../designs/perceived-speed.md](../designs/perceived-speed.md).
  - Top: the series and `#N` (a link to the series) or "Standalone book"; the cover, 144 px wide
    (104 below 768), which opens larger when its large image passed (below), with
    "Change cover", which opens a card under the header
    ([../designs/cover-picker.md](../designs/cover-picker.md)): tabs Google Books · From a link ·
    No cover (a `tablist` with arrows, Home and End; each tab as wide as its label, short labels
    below a 22rem card and 12 px text below 17rem, so Ukrainian fits at 320 px), opened on
    the current cover's tab (none → No cover, a `books.google.*` host → Google Books, else From a
    link with the address filled in). Google Books: "N covers found" and 80 px thumbnails of the
    book from the existing search of its title and author (`coverChoices` in
    `lib/series-covers.ts`). A result is this book when its title, compared without punctuation,
    quotes or `ё`, is the book's or the book's followed by edition text after `:`, `(`, `,` or a
    dash, and one of its authors' names contains the surname of one of the book's authors (the
    last word of three letters or more of each name in the book's author; "Rowling, J.K.",
    "Tolstoy Leo" and «Лев Толстой (граф)» agree, a namesake «Сара Кейт» for «Сара Маас» does
    not), or, for the exact title only, its author is written in another script (a translation:
    «Дж. К. Роулинг» and "J. K. Rowling"; a summary titled «…: краткое содержание» by a Latin
    author is not this book). Only those covers are offered; when no result is this book, every
    result's cover is, under "These may be other books: check before choosing.", since the reader
    picks by eye here (2026-12-04: a stricter rule left the card empty for translated books, and
    Google answers some titles with the author's other books only). The Add a book window keeps
    its strict `matchCover`, because nobody looks before that cover is saved. Every choice is saved at
    once, without the optimistic write, with the Saved / Undo toast (the author's decision of
    2026-12-04 over the handoff's Cancel · Save): a click on a thumbnail; a link once it loads as
    an image (pasting, leaving the field or Enter; Enter on a loaded link that is not the cover,
    after Undo, saves it again); "Use a plain cover" on No cover, next to the plain cover and one
    line, `aria-disabled` while the cover is already plain. The ring and check sit on the cover
    being saved, then on the saved one, and go back to it when saving fails (the error toast
    has Retry); a choice equal to the saved cover sends nothing. While a cover saves, nothing else
    can be chosen: thumbnails and the plain button are `aria-disabled` and ignore clicks, the link
    field is read-only, tabs still switch. "Could not open an image at this link" saves nothing;
    text that is not an `http(s)` address asks for https; the message is the field's description.
    The big cover shows the saved cover. Renaming the book with the card open searches again:
    the old covers go and "Looking for covers…" shows until the new answer, and an answer that
    comes late for the old title is dropped. The card stays open to try another; Done and Escape
    (while the focus is in the card or nowhere, no dialog is open over the panel and nothing else
    took the key) fade it out without undoing anything, a save already sent still lands, and the
    focus returns to "Change cover". A thumbnail shows its focus 6 px out, past the selection
    ring. The
    title and author with a pencil that turns them into fields, with no Done button (the
    author's decision of 2026-12-04): Enter or leaving both fields saves both in one change,
    without the optimistic write and with one Saved / Undo toast that restores both, and only a
    changed field is sent; Tab from the
    title to the author stays in the fields; Escape puts the old values back. Enter and Escape
    give the focus back to the pencil. An empty title is not saved: the old one comes back with
    "The book needs a title." under the field, or under the heading when the fields were left,
    until the title is typed again, Escape cancels or the pencil is pressed; an empty author keeps
    the old one. The author line reads "Author · 2023" when the book has a year and the author
    alone when not (the panel only: tiles and rows show no year). The pencil also turns the year
    into a narrow "Year" field beside the author (numeric keyboard, four characters) that saves
    with the other two in the same change and Undo; an emptied year clears it (`null`), and text
    that is not a whole number from 1000 to 2100 is not saved: the old year comes back with
    "A year from 1000 to 2100" under the fields, or under the author line when the fields were
    left, the same way as an empty title.
  - Properties: I have it (Yes / Want), Format (Paper, E-book, Audiobook), Pages or, for an
    audiobook, Duration in hours and minutes (stored as `durationMinutes`), then for a book you
    have: Status (an audiobook says Listening and Listened for `reading` and `read`), and by
    status — Reading: Progress, Started, Finished; To read: nothing more; Dropped: Progress in
    grey, Rating, Started, Finished; Read: Rating, Started, Finished. A wanted book shows no
    status and none of those. Progress is the latest entry of `GET /api/progress` for the
    book (0% without one), shown as a bar and a percent and never entered here; entering it is
    Home's job. The rating is five stars; pressing the chosen one again clears it. Dates are
    "Pick a date" until set, a native date field while editing (Enter or leaving it saves,
    Escape cancels), and have a clear button.
  - "Fill empty fields with AI", above the first field it fills while one is empty: a standalone
    book's genres, tropes and annotation, a series book's annotation. It names the fields it
    will fill, and offers what it found as ✓/✕ rows; ✓ saves the field at once with Undo,
    "Accept all" saves every row in one change. A filled field is never touched:
    [annotation-draft.md](annotation-draft.md).
  - Genre and Tropes, right under the properties: a standalone book edits them with
    `GenreMultiSelect` and `TagInput` (saved at once, trope suggestions from the library); a
    series book shows the series' genres and tropes read-only under "From the series “X”, edited
    on the series page", the series name linking to it.
  - Annotation: an auto-growing field holding the book's own annotation, for a series book too
    (the series' description stays on the series page), with "What the book is about" while
    empty.
  - Links: one row per link (kind, domain, every language code, an open button, a remove
    button); "+ link" opens a form with Type, Link and a language picker (search, several
    languages, removable codes). A link needs an `http(s)` address and at least one language;
    a new link is outlined for a moment. No more than ten, the API's limit.
  - Impressions: six preset moods stored in English (Gripping, Cozy, Tense, Funny, Sad,
    Inspiring) and shown translated, plus moods of your own ("+ own"; one that matches a mood
    already there, in any of the three languages, is refused), twelve at most; Would
    recommend? (Yes / Maybe / No, pressing the chosen one clears it); quotes with an optional
    page, added and removed; My note (the API returns an old `review` here as `notes`).
  - "Delete book" at the end asks in `ConfirmDialog` (Cancel on the left and focused, Delete on
    the right; the text names the series when there is one); deleting closes the panel, the
    page underneath reloads its lists, and the focus goes to the page's heading, since the
    cover that opened the panel is gone. A book deleted while an old copy is still cached (a
    way forward to its address) shows only "Book not found", never its fields.
  - **Autosave** (`lib/use-book-autosave.ts`). Choices (toggle, selects, stars, dates, moods,
    recommend, links, quotes) are sent at once and shown at once (the SWR cache is
    updated before the answer). Pages, duration, title and author are sent on leaving the field
    or Enter; the annotation and the note on leaving the field. Saves go one at a time in the
    order they were made, so two quick clicks never land the wrong way round. Every save shows
    a navy toast "Saved" with Undo for five seconds; Undo sends back the values the book had
    before that save (a value that was empty is cleared) and says "Change undone". A failed save
    puts a choice back as it was, leaves typed text in its field and shows an error toast that
    stays, with Retry. Closing the panel first sends any field still being edited (an unsaved
    quote form included) and waits; if that fails the panel stays open with the error. A rename
    left by clicking Close is one change with one Undo: the save its fields sent on leaving is
    awaited, not sent again field by field. Leaving
    it another way (the browser's Back, a link) sends such a field as the panel goes; a
    cancelled quote form is dropped. A text typed again after an Undo is sent again, even when
    it equals what was saved before. After a
    save or a delete every library key (`/api/books…`, `/api/series…`, `/api/wishlist`,
    `/api/tropes`) is revalidated, so the page underneath shows the change.
  - `components/toast.tsx` and `components/confirm-dialog.tsx` are shared for the series page.
    A toast waits while the pointer or the keyboard focus is on it and then goes on with the time
    it had left; a toast may ask for longer than five seconds (the Add a book window's Undo asks
    for ten).
    Escape inside the panel closes only the innermost thing that handles it (a list, a form,
    the dialog): `Drawer` ignores an Escape whose default was prevented.
- `/add` — the Add a book window over the current page: search, the series found by series
  lookup, the other books of the series, "Where to add?", the slot of a series and an Undo
  toast — [add-book.md](add-book.md). It replaced the two add pages and their details step on
  2026-12-03; format, status, rating, tags, links and the note are set in the book panel.
- A book of a series has "Add a book to this series" (search opened for
  the next number); "Where to get it" shows for a wishlist book only: its links grouped by what they lead to
  (Paper, E-book, Audio, Read online — no "buy", as in the v3
  handoff), each with a badge per language of the link, and the same four kinds as a "Link type" filter —
  [../designs/link-kinds.md](../designs/link-kinds.md). A link carries `languages`, an array;
  the book panel picks several. Filters and badges read every language of a link.
- Every cover of a saved book carries a round mark in its top-right corner, an open book for
  paper, an e-reader for an e-book and headphones for an audiobook (the `format` prop of
  `BookCover`; the headphones are drawn in `book-cover.tsx` until the icon set is reworked). The
  mark is a `role="img"` labelled "Paper book", "E-book" or "Audiobook", so the format is also in
  words. A cover narrower than 80 px (the phone library) leaves the mark out, as the
  v3 375 mockup does, so it cannot cover the `#N` pill; the series rows leave it out below 768
  too, where their 80 px cover carries `#N` and the format is in the meta line. It shows in
  the library tiles and rows, the series page, the wishlist rows and the book panel; not on
  search results. The format is a three-option select in the book panel —
  [../designs/book-format.md](../designs/book-format.md).
- A Google Books cover (`books.google.*`, path `/books/content` or `/books/publisher/content`)
  is asked for in a larger size: every `BookCover` but a `small` one drops `edge` and adds
  `fife=w400-h600`, which Google fills up to the box. The image stays hidden over the drawn placeholder until it loads and then fades in
  with the default duration token. When both sides come back under the box (under 400 wide
  and 600 high), it is a library scan that may show a contents or title page, so the plain
  128-px `zoom=1` cover replaces it; an error falls back the same way, and an image that
  finished before hydration is settled on mount. A cover that kept the large size carries
  `data-large-cover` and is reported through `onLargeCover` with its `fife=w800-h1200` address.
  A `small` cover (a row cover of 40–64 px: search results, the series books and slots of the Add
  window, Home "very much" and the month popover, where 128 px is already 2×) only drops `edge`,
  draws its placeholder without the title and uses the small `#N` and mark; a pasted
  link keeps its address. Nothing is copied or stored: the cover stays a link to Google —
  [../designs/cover-quality.md](../designs/cover-quality.md).
- **Cover sizes.** `BookCover` always fills its parent; the caller sets the width, on its grid
  column or a wrapper (CSS px at 1440 / 375): book panel 144 / 104, series rows and gap rows
  104 / 80 (gap 12 below 768), wishlist rows 88 / 72, Add window search results 64 / 56, picked
  book 88 / 72, series books and slots 56 / 48, the cover card 80, Home "very much" 56. The
  library shelves and the other Home lists keep theirs —
  [../designs/cover-sizes.md](../designs/cover-sizes.md).
- **Cover lightbox** (`components/cover-lightbox.tsx`). In the book panel a cover reported by
  `onLargeCover` gets a button over it, "Open the cover larger" (`cursor-zoom-in`, a darker
  hover and press), hidden while the cover card is open; a cover that fell back to 128 px or a
  pasted link is a plain image. The lightbox is a `dialog` named after the book, portalled at
  `z-[55]` over the panel on `bg-scrim-strong`: the loaded `w400` image at once, the `w800-h1200`
  one fading in over it (an error keeps the first), `min(70dvh, (100vw − 2rem) × 1.5)` high.
  The focus goes to Close, ringed in `outline-page` on the dark scrim, and Tab keeps it there;
  ×, Escape and a click anywhere (the image included) close it with a fade and a pop, and the
  focus returns to the cover. The second click of the double-click that opened it
  (`event.detail > 1`) does not close it. It shows the cover it was opened with: if the book's
  cover changes meanwhile (a refetch on focus), it stays open until closed.
- `/series/[id]` — `components/series-page.tsx`, the v3 series page described in
  [series.md](series.md). `/next`, the old Next to buy, redirects permanently to `/wishlist`
  since the v3 Wishlist step
- Labels (`components/chips.tsx`, the v3 rules of one form per meaning): an owned book shows its
  reading status as a dot and a word (`StatusDot`: To read, Reading, Read, Dropped; «В планах» /
  «У планах» in Russian and Ukrainian); a wanted book on the series page and in list rows shows
  the bookmark pill "In wishlist" (`WishlistLabel`); series status is an outline pill, a link
  language a one-colour outline code, a number `#N` in Inter tabular figures, on covers a white
  pill top-left
- Filters on the Library and the Wishlist share `lib/filters.ts`, `components/filter-panel.tsx`
  and `components/catalogue-toolbar.tsx` (search, the filter button, removable pills); values
  within a group are OR, groups are AND, and both pages filter in the browser —
  [../designs/v3-library.md](../designs/v3-library.md), [wishlist.md](wishlist.md).
- Loading shows `components/skeleton.tsx` with a visible status line; a failed load shows
  `ErrorState` with "Try again" (the hooks expose `reload`); a missing book or series shows
  `NotFound` with a way back.
- `/dashboard` and `/dashboard/books/[id]` only redirect to `/library` and `/books/[id]`
- Tropes use `components/tag-input.tsx`: a field that grows and wraps with its text, 60
  characters a trope and 30 a book (the server's limits), a counter for the last ten characters,
  and "Already added" with the existing chip highlighted when the typed text is a trope the book
  has (case-insensitive); the text is kept. Each tag is one frame holding its text and a round
  remove button, so the button plainly belongs to that tag.
- The series state is chosen with pills (`SeriesStatePills`): "Still coming out", "Finished",
  "Don't know". Chips and the filters show Ongoing, Complete, Unknown.

**Search.** The Add a book window calls `GET /api/books/search` 400 ms after typing stops (three
characters at least), aborting the previous request, and keeps nothing between searches — no SWR
cache, because the results may not be stored. "Show more" asks for the next page of the text
that was searched, appends it and skips volumes already listed; a failed page leaves the list
and says so. Changing the text drops a late answer, so a list never mixes two queries; while a
new search runs the old list stays, dimmed. A result already on the shelf says "In your library"
or "In your wishlist", the latter with "Have it now". Every result links to its Google Books page
and the "Powered by Google" mark (`client/public/powered-by-google.png`, unaltered) is shown
beside the results again (it had been missing since `786bd7c`), as in the book panel's cover
picker. A failed search says so and leaves adding by hand working. Covers are drawn
through a plain `<img>` (`components/book-cover.tsx`); `next/image` would copy them into
Vercel's optimizer. A book with no cover gets a generated one instead of an empty box: a
palette colour picked from a hash of its title, so it never changes between renders, with the
real title in Playfair italic, as in the handoff's stand-in covers. Choices from a short list
use `components/select.tsx`, a listbox styled with the tokens, never the browser's native
`<select>`. `/privacy` states what is stored and gives the takedown contact.

## Data

One collection, `Book` (`server/models/book.js`): `userId`, `title`, `author`, `coverUrl`,
`googleVolumeId`, `year` (a whole number from `YEAR_MIN` 1000 to `YEAR_MAX` 2100, optional:
the edition's year from Google, or typed — [../designs/book-year.md](../designs/book-year.md)),
`description`, `format`, `pages`, `durationMinutes`, `status`, `rating`, `review`
(legacy, read only), `moods`, `recommend`, `quotes`, `desire`, `ageRating`, `startedAt`,
`finishedAt`, plus `createdAt` / `updatedAt` from `timestamps: true`. Compound index `{ userId: 1, createdAt: -1 }` — covers
both the filter every query uses and the sort `GET /` applies.

## Trade-offs accepted

- **Trying covers costs a save each.** Every choice in the cover card is saved at once and
  replaces the Undo toast, so Undo goes back one step only. A link that finishes loading while
  another cover saves (its tab opened in that moment) shows "Image loaded" without saving; Enter
  saves it. Escape with the focus on another field of the panel closes the panel, as with rename.
- **A surname spelt another way is not the same author in the cover card**: "Dostoyevsky" for
  "Dostoevsky" is not matched, so that edition's cover is left out while another result is this
  book. Matching transliterations would need fuzzy comparison for a rare case; every cover still
  shows when nothing matches.
- **When no result is this book, the card offers covers of other books.** Google answers some
  titles («Тёмные руны») with the author's other books only; the card shows them with a note
  rather than nothing, and the reader decides. An edition under another title (the US "Sorcerer's
  Stone") is not called this book while another result is.
- **Closing the lightbox before a changed cover has loaded loses the focus.** The cover button
  stays while the lightbox is open, so the focus has somewhere to return; once closed it goes
  until the new cover's large image passes, and the focus lands on the page. It takes a cover
  changed on another device in the seconds the lightbox is open.
- **A link that loads as an image is a cover.** Nothing checks its size or type, and a host that
  later blocks hotlinking shows a broken image, as any stored link would.

- **Offset pagination, not cursor.** `CLAUDE.md` asks for cursor pagination on time-ordered
  lists; this project's own applicability note exempts it at this scale. Revisit if a list
  can exceed a few thousand rows or gains inserts while a page is being read.
- **Reading dates are UTC days and one pair per book.** A book finished between midnight and
  01:00 or 02:00 in Germany gets yesterday's date unless the client sends its own; adding an
  old book as read dates it today (and counts it in this year's stats) unless the client sends
  a date or `null`; a re-read keeps a stored `finishedAt`, so it counts in the first reading's
  year. Books marked read before 2026-11-26 stay undated — the query under Recovery lists them.
- **`finishedAt >= startedAt` is not enforced, and the rule above can break it.** A book created
  as read with only `finishedAt: "2024-05-01"` and then set to `reading` gets today's
  `startedAt`, later than its finish. Fixing it means either clearing `finishedAt` on a re-read
  (a mis-tap would then lose the real date) or keeping a history of readings; neither is built
  until re-reads are something the screens show.
- **`review` stays in the database.** The DTO hides it behind `notes`; moving the text is a
  one-off query under Recovery, not code.
- **Nothing ties `durationMinutes` to an audiobook or `pages` to print.** A book switched to
  audio keeps its pages; the client decides which to show.
- **Text being typed is saved on leaving the field, not while typing.** Closing the panel or
  leaving it by Back or a link saves it, but closing or reloading the tab in the middle of a
  sentence loses that sentence.
- **Undo reverts the latest save only.** There is no history of changes.
- **A series book's genres and tropes, and the series a book is in, are not edited in the
  panel.** They belong to the series; the Add a book window puts a book into a series when it is
  added, and the series page's edit mode is next.
- **A direct visit always shows the library underneath**, whatever page the link was copied
  from, and `/books/*` highlights no nav item.
- **A deploy briefly mixes link shapes.** The API now sends `links[].languages` and no longer
  `links[].language`. Vercel and Render finish deploying at different times, so for a few
  minutes an open tab running the old client can meet the new server (or the new client the old
  server) and fail to draw link badges. No compatibility code is kept for that window: reload
  open tabs after a deploy.
- **A body over 512 KB answers `413 { error: "Request body is too large" }`**, and malformed
  JSON `400 { error: "Request body is not valid JSON" }`. Nothing within the documented limits
  gets near 512 KB, but the notes textarea has no `maxLength`, so the client translates the
  first; it never sends the second.
- **The `free` link kind is retired without a fallback (2026-11-26).** "Free e-book download"
  read as a fifth kind beside Paper, E-book, Audio and Online, and is now an e-book link. The
  API refuses `free`. A stored book still holding one shows the bare key `domain.linkKind.free`
  as that link's name (the client has no label for it, and `t` falls back to the key), and any change to its links answers `400`, because the panel sends
  the whole list back; other fields still save, since `findOneAndUpdate` validates only the
  paths it changes. The command under Recovery converts stored links; no read-time mapping is
  kept for books it missed.
- **A cover stored before the server checked it (2026-12-04) is kept as it is.** Only the client
  checked covers until then, with `isHttpUrl`, so a stored one is `http(s)`, but it may sit on a
  host `z.httpUrl()` refuses. It still renders, and other fields still save, since only the
  fields in a `PATCH` body are validated; only saving that same address again answers `400`,
  which the panel shows as "Could not save" while keeping the old cover. The real database was
  not counted; the read-only query is in the design.
- **No rate limiting, no idempotency key on `POST /`.** A double-submit creates two books. No
  concrete user action produces this today (one browser tab, no retry logic on the frontend
  yet), so it is not built — see `CLAUDE.md` principle 2.

## Recovery

No known way, today, for a book to end up orphaned (`userId` pointing at a deleted user) or
stuck in an inconsistent state — there is no user-deletion endpoint yet and every write goes
through the ownership-scoped repository methods above. If that changes, the fix for an
orphaned book is a direct Mongo query:

```js
db.books.deleteMany({ userId: { $nin: db.users.distinct("_id") } })
```

Read books with no finish date (marked read before the dates were set by the status), to date
by hand with `updateOne({ _id }, { $set: { finishedAt: ISODate("…") } })`. `finishedAt: null`
matches a missing field and a cleared one alike:

```js
db.books.find({ status: "read", finishedAt: null }, { title: 1, updatedAt: 1 })
```

To move old reviews into empty notes for good (the DTO already shows them there), once. A
book that has both keeps its `review` hidden; merge those by hand if the text matters:

```js
db.books.updateMany(
  { review: { $nin: [null, ""] }, notes: { $in: [null, ""] } },
  [{ $set: { notes: "$review" } }, { $unset: "review" }],
)
```

Links of the retired kind `free` become e-book links. A free link whose address the book
already has as an e-book link (or as another free link) is merged into that one, their
languages joined, so no book ends up with two identical e-book links. Run the script twice:

1. **Before the deploy** that drops `free`. The deployed code already accepts `ebook`, so books
   stay savable throughout.
2. **Again after the deploy.** Until then the old client still offers "Free e-book download",
   and a link added in between would outlive the first run. The script is idempotent: a run with
   nothing left changes nothing.

From `server/`, with `MONGODB_URI` pointing at the database:

```bash
node scripts/retire-free-links.js           # counts books, free links and duplicates to merge
node scripts/retire-free-links.js --apply   # changes them and counts again; "After" must be 0
```

The script prints the database name first; check it. To count in mongosh before and after:

```js
db.books.countDocuments({ "links.kind": "free" })
```

## ADRs

None yet.
