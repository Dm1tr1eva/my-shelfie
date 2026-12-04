# Design: adding the unreleased books of a series

## Problem

Step 2 of the Add a book window lists the other books of a found series, but a book the lookup
calls unreleased gets "not out yet" instead of Have / Want
(`client/components/add/place-step.tsx:405`) and can only become an `expected` number of the
series (`place-step.tsx:241`). A seven-book series with two announced books adds at most five.

The `released` flag is also unreliable: the lookup ([series-lookup.md](../features/series-lookup.md))
called #6 of "A Court of Thorns and Roses" announced when it had been on sale since 27 October
2026. A control hidden behind that flag is unreachable when the model is wrong.

## Out of scope

- Correcting the lookup's `released` flag or its cache.
- A release-year field on `Book`.
- The window opened from a series slot: its search results and "+ manually" already have
  Have / Want, so an announced book can be put into the slot as Want today. A gap has no title,
  so it cannot offer a one-tap Want the way the series card does.

## Scale assumptions

One reader, up to ~15 books of one series in one sitting, a few unreleased among them.

## Approach

**Every other book of the series gets Have / Want**, the same group named by its title, whatever
`released` says. Books already on the shelf keep "on your shelf".

**An unreleased book starts as Want**; a released one starts unmarked, as now. The reader can
switch it to Have (the flag may be wrong) or clear it. The default is computed, not stored: the
step keeps only the reader's explicit choices (`Map<number, Ownership | null>`) and falls back
to `released ? null : "wanted"`, so no effect has to seed state when the lookup answers.

**"announced, YEAR" stays** under the title; the "not out yet" text goes, with its message key
in all three languages.

**The button counts every marked book**: the screenshot's series becomes "Add 7 books".

**Saving.** A marked unreleased book is an ordinary book (`ownership: wanted` by default), as
`docs/design/decisions.md` says: there is no separate "announced book". `expected` is built
from the unreleased numbers that do **not** become a book in this save, and not on the shelf.
A cleared unreleased book therefore still goes to `expected`, as today. The same rule drops the
picked book's own number from `expected` when the lookup calls the picked book unreleased.

Undo already deletes every book the save created, so wanted unreleased books go with it.

The alternative, "not out yet" plus a separate "Want" link, lost: it keeps a false claim on
screen and adds a second control shape for one choice.

## Trade-offs accepted

- **The release year is not saved on the book.** `Book` has no year field
  (`server/models/book.js`) and this change does not add one; the year stays visible only in the
  window. A cleared book keeps it in `expected`.
- **Default Want may add books the reader did not think about.** One tap clears it, the
  button shows the count, and Undo removes them.
- **A wrong `released` flag still shows "announced, YEAR"** on a book that is out: a label,
  not a gate. An unreleased book with no year has no label at all; its preset Want is the hint.

## Cost

Edited: `place-step.tsx`, its tests, three `add.ts` message files, the feature doc and the
roadmap. No new file besides this doc, no server change, no dependency.

## Open questions

- Should a cleared unreleased book stay a gap ("waiting for release") or simply be omitted?
  Kept as a gap, which is today's behaviour.
