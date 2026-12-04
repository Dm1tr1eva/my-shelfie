# Design: AI fills the genres, tropes and age of a series

## Problem

"Fill empty fields with AI" (`client/components/series-ai-fill.tsx`, `lib/series-fill.ts`)
suggests status, count and expected numbers only. Genres, tropes and age stay empty until typed,
because the series lookup answer (`server/services/seriesLookup/answer.js`) has no such fields.

## Out of scope

The Add a book window using these fields for a new series; book-level tags; "Write with AI"
(step 33); editing a suggestion inside its row before ✓.

## Scale assumptions

A few fills a week; tens of cached series entries; one lookup is about 110k input tokens, five
searches and 4k output tokens (measured 2026-12-04), about $0.03–0.06.

## Approach

**Same lookup, same cache.** The answer gains three fields, asked in the same prompt: `genres`
(up to 3, from the 12 preset keys listed in the prompt), `tropes` (up to 8, each at most 60
characters, in the edition's language like the titles) and `age` (the publisher's age mark: 0,
6, 12, 16 or 18, or null). The pages the lookup already reads (Goodreads, FantLab, LitRes,
publishers) carry them, so no search is added; about 100 more output tokens.
`LOOKUP_ANSWER_VERSION` goes to 4: an entry is asked again only when someone looks it up, about
$0.03–0.06 each, so tens of entries cost about $1–2 once.

A separate call lost: every fill would pay a model call, or a second cache with its own key, TTL
and limit.

**Soft parsing, field by field**, as `published` does: each field is parsed alone and a bad one
becomes empty, never `unknown`. Genres: an unknown name is dropped, duplicates removed. Tropes:
control and invisible characters stripped (they reach other users through the shared cache, as
`foundAs`), trimmed, empty and over-long ones dropped, duplicates ignoring case removed. Age:
18, 16, 12 map to `"18"`, `"16"`, `"12"`; 0 and 6 to nothing, since `none` means "not set".

**Suggestions only, empty fields only.** `suggestionsFor` gains three kinds, one row each:

| Field | Suggestion | When |
|---|---|---|
| Genre | the answer's genres, shown translated | the form has no genre |
| Tropes | the answer's tropes as chips | the form has no trope |
| Age | `12+`, `16+` or `18+` | the form says Not set |

As with expected numbers, a `low` answer gets none. `applySuggestion` checks again that the
field is still empty. A trope equal to one in the reader's library (`/api/tropes`, compared
ignoring case and `ё`) takes the reader's spelling, so one trope does not appear twice in the
filters; the rest are offered as new.

## Trade-offs accepted

- A genre outside the 12 presets is dropped, not offered as a custom genre: free model genres
  would grow the genre filter with near-duplicates.
- A trope is accepted with the whole row; removing one is done in the Tropes field after ✓.
- Tropes are in the edition's language: a reader who keeps English tropes gets Russian ones for
  a Russian edition.
- Every cached series is asked again once after the version bump.
- A filled field gets nothing, even if the answer has more genres or tropes.

## Cost

Server: prompt, answer schema and parsing, version bump, tests on the parser, the eval script
printing the new fields (about $0.30 for ten series). Client: three suggestion kinds, trope
matching, rows, i18n ×3. About 350 lines, no dependency.

## Open questions

Answered: tropes in the edition's language; a filled genre list gets nothing.

## As built

Reader's tropes come from the books and series already loaded (what `/api/tropes` returns).
