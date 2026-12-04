# Design: "Fill empty fields with AI" in series edit mode

## Problem

Edit mode (`client/components/series-edit.tsx`) has no AI help, and expected numbers cannot
be edited. The handoff (decision 49) wants suggestions accepted one by one. Series lookup
lacks genres, tropes, annotation and age (`server/services/seriesLookup/answer.js:23-31`).

## Out of scope

"Write with AI" on a book; an "AI" label after saving; title and author (the lookup's
input).

## Scale assumptions

One reader, a few fills a week; dozens of cached series.

## Approach

**One lookup, wider answer.** The client calls the existing `POST /api/series/lookup` with
`{ title, authors: [author], language }` (interface locale): cache, limit and errors stay. A
second model call lost: the same pages answer both, and the add flow wants these fields too.
The answer gains four series facts:

| Field | Source | "Empty" |
|---|---|---|
| Status | `status` (`ongoing`, `complete`) | `unknown` |
| Books in the series | largest whole `number` in `books` | blank |
| Genre | new `genres`: up to 3 from the default list (copied to the server) | none |
| Tropes | new `tropes`: up to 8, in the edition's language | none |
| Annotation | new `annotation`: the model's own words, ≤800 characters, never a copied blurb | blank |
| Age | new `ageRating`: `12`, `16`, `18` or `null` | Not set |
| Expected | books not out anywhere (`lookup-languages`), with `expectedYear` | no `manual` or `fantlab` entry |

"Empty" is read from the form at the click. Expected is the one field that replaces data: its
`ai` entries, never typed ones.

**Shared cache (ADR 0001).** The new fields are public facts from the same bibliographic
input, so they join `series_lookups`; the four conditions hold. The cache version goes one past
`lookup-languages`. Nothing from the form is sent; accepted values become the user's only
through Done's `PATCH`.

**Review.** A suggested field shows an `AISuggestionRow` (burgundy bar, value, ✓ / ✕). ✓ puts
the value into the control, still editable; ✕ leaves it empty. Header: "AI filled N fields",
Accept all / Reject all, sources; footer: "AI can be wrong…". Nothing is saved before
Done; a pending suggestion is dropped at Done; Cancel drops everything.

**States.** Disabled without title and author, or with nothing empty. Thinking: skeleton rows
and Cancel, which aborts the request (the server still counts and caches). `unknown`,
`standalone` or nothing new: "Not sure which series this is", Retry. `429`, `502`, `503`: the
existing texts, Retry except on `429`. Low confidence adds "AI is not sure, check".

**Expected numbers.** The mechanism refreshes `ai` entries but cannot correct a wrong answer:
pressing again returns the same cached entry for up to 30 days. Correcting needs manual edits.

## Trade-offs accepted

- A wrong cached answer stays until it expires or is deleted.
- Every lookup pays for the new fields (~400 tokens, under $0.003); `max_tokens` 4000 → 5000,
  checked with the eval script.
- The annotation is model text up to 800 characters, shown as plain text.
- A cancelled or failed fill counts toward the daily limit.
- No genre outside the default list, no `readable` status.

## Cost

Server: schema, prompt, model, DTO, genre list, tests; ~200 lines. Client: button, rows,
`suggestionsFor(form, answer)` with tests, i18n; ~400 lines. No dependency.

## Open questions

- Expected numbers by hand in edit mode (number, year, ×; `source: "manual"`, never replaced by
  AI): this step or the next?
- Does a book out only in the original count as expected for a Russian reader?
- Should "Ask again" skip a wrong cached answer?
