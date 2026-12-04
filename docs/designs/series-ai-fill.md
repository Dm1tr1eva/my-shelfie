# Design: "Fill empty fields with AI" and expected numbers in series edit mode

## Problem

Edit mode (`client/components/series-edit.tsx`) has no AI help and neither shows nor sends
`expected`, so a wrong `ai` entry from the Add a book window cannot be corrected. The handoff
(decision 49) wants AI suggestions accepted one by one, never over typed values.

## Out of scope

Genres, tropes and age ([ROADMAP](../ROADMAP.md) step 23: new answer fields, parsed leniently
so one bad field cannot void the Add window's answer); the annotation (step 24, its own "Write
with AI"); an "AI" label after saving.

## Scale assumptions

One reader, a few fills a week, up to 50 expected entries a series.

## Approach

**Expected numbers by hand.** A new "Expected" row lists entries by number: `#N`, optional
year, source, ×. "+ number" adds a `manual` entry; changing a year makes it `manual`. A number
with a book or an entry is refused. Done sends `expected` whole. AI never changes `manual` or
`fantlab` entries.

**The lookup as it is.** The button sends `{ title, authors: [author] }` to
`POST /api/series/lookup`: no schema change, cache version, price or `max_tokens` change. No
`language`, as the Add window sends none, so cache keys match; titles follow the series
title's language (`lookup-languages`), never the interface's `en`.

| Field | Suggestion | When |
|---|---|---|
| Status | `ongoing` or `complete` | form says `unknown` |
| Books in the series | largest whole number among the answer's and the series' books | above the form's value, or blank |
| Expected `#N` | add, with year, if out in no language and no book has N | no entry for N |
| | new year | `ai` entry with another year |
| | remove | `ai` entry the answer lists as out, or N now has a book |

An `ai` entry the answer omits stays. With confidence `low`, expected gets no suggestion.

**Race with the form.** Suggestions are computed when the answer arrives, against the form
then; ✓ checks again and never overwrites a field filled meanwhile.

**Review.** The header names the series found, "Found: <name> (<original>)", with sources: the
cache matches a title and any shared author, so a hand-made "Academy" may meet another series.
Then "AI filled N fields", Accept all / Reject all, and an `AISuggestionRow` (✓ / ✕) per
suggestion; ✓ puts the value into the form. Footer: "AI can be wrong…". Nothing is saved
before Done; pending suggestions are dropped.

**States.** Disabled without title and author. Thinking: skeleton rows and Cancel (aborts); the
form stays editable; Done aborts and saves; the form's Cancel aborts and drops all. `unknown`
or `standalone`: "Not sure which series this is", Retry. Nothing new: "Everything AI knows is
already here". `429`, `502`, `503`: the existing texts, Retry except on `429`.

**Shared cache (ADR 0001).** Unchanged: only title and author go out.

## Trade-offs accepted

- A wrong cached answer stays up to 30 days. No "Ask again" past the cache: the model likely
  repeats itself, and bypassing would let a user rewrite the shared entry. Hand editing fixes
  the series.
- A cancelled fill still counts toward the daily limit.
- `readable` is never suggested; the count is only raised, never lowered.

## Cost

Client only: Expected row, button, suggestion rows, a pure `suggestionsFor(form, books,
answer)` with unit tests, i18n ×3; ~500 lines. No server change or dependency. Starts after
`lookup-languages` is merged.

## Open questions

None; settled by the author on 2026-12-04.
