# Design: the Add a book window

## Problem

Adding a book is two pages (`add-book.tsx`, `add-details.tsx`) blind to series; the reader
types it by hand. The server can now look a series up ([series-lookup.md](../features/series-lookup.md)),
and handoff decisions 26–30 draw one window: search, the series card, the other books, one
"Add N books", then the series page with a toast and Undo.

## Out of scope

AI tags and annotation (decision 31, no endpoint); the series page (step 5); format, status,
rating, notes and links at add time — the book panel edits them.

## Scale assumptions

One reader, a few books a sitting, up to ~15 of one series at once.

## Approach

**Route.** As the book panel: `@panel/(.)add` intercepts a soft navigation and opens the window
over the current page, closing with `router.back()`; a direct visit to `/add` renders the
library underneath and closes to `/library`. The window hides off `/add`, since a slot keeps
its last match. `/add/[id]/details` goes.

**Shell.** `Drawer` gains `centered`: full screen below 768px, 600px from 768, 680px from
1440; it focuses a `data-autofocus` child.

**Step 1.** Search as you type (400 ms, "Show more"), Have / Want per row, "Powered by
Google"; a book on the shelf says where it is. "+ manually" opens title and author.

**Step 2** asks the lookup (cancellable "Looking for the series…"):
- `series`, `high` or `medium`: the card with "according to" two source links, "Yes, this
  series / Another series / Standalone", the other books with Have / Want, "not out yet" for
  unreleased ones, one "Add N books". A series of the reader's with the same title (or original
  title) and author is used instead of a new one; numbers she has are marked.
- `low`: "Where to add?" with the guess first, flagged "AI is not sure, check".
- `standalone`: "Where to add?" with Standalone chosen.
- `unknown`, cancelled, `429`, `502`, `503`: "Where to add?" (new series with name and number,
  standalone, a library series), the error in one line. No dead AI button.

**From a slot** (`?series=&number=`): "Add to series", the chip "In series: X" (× returns to
the plain search), the missing numbers with "Wait for release" (a `PATCH` of `expected`,
`source: manual`), and "+ manually". A pick goes straight into the slot.

**Saving** uses existing endpoints: `POST /api/series` (lookup status, unreleased numbers as
`expected`, `source: ai`), `POST /api/books` per book, a `PATCH` adding missing `expected`
numbers to an existing series; a failed step deletes what it created. Then `router.replace` to
the series page (or Library / Wishlist), toast "Added N books to X" with Undo, which deletes
them, a new series, and restores `expected`.

**Toast across navigation.** A store (`lib/flash-toast.ts`) and one `<FlashToast>` in the root
layout: the window is gone when it shows.

## Trade-offs accepted

- **The lookup writes only what the reader saw**: status and unreleased numbers are on the card;
  a series she already has keeps its status.
- **Rollback of a partial save is best-effort.**
- **`router.replace` from the intercepted window** lists the page underneath twice in history
  when it is the destination.
- **Series match is by normalised title and author**; "Сара Дж. Маас" ≠ "Sarah J. Maas", so
  the reader picks her library series by hand.
- **The details step goes**: tags, status and links are set in the panel after adding.

## Cost

New: route, window, step and toast files, `lib/series-lookup.ts`, tests. Edited: `Drawer`,
layout, `server-errors.ts`, i18n. Removed: `add-book`, `add-details`, `series-picker`,
`shop-link-editor`, their tests. No dependency, no server change.

## Open questions

- Should Undo also return to where the window was opened?
