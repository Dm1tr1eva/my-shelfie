# ADR 0002: annotation drafts reuse the series lookup's Anthropic helpers and usage counter

**Status:** accepted, 2026-12-04

## Context

`CLAUDE.md` (Shape) asks for an ADR when one feature module imports another beyond a written
list. Annotation drafts ([features/annotation-draft.md](../features/annotation-draft.md)) call
the same model with the same web search tool as series lookup
([features/series-lookup.md](../features/series-lookup.md)), and count calls per user per day
the same way.

The series lookup adapter already holds the generic parts of an Anthropic web-search call: the
fixed API address, adding up usage, collecting the URLs a search returned, reading the text
after the last search, spotting a failed search and naming a stop reason. Step 32 of the
ROADMAP is changing the series lookup's prompt and answer files at the same time, so moving
these helpers to a neutral module now would collide with it.

## Decision

1. `services/annotationDraft/anthropicAdapter.js` may import, one way, these six exports of
   `services/seriesLookup/anthropicAdapter.js`: `ANTHROPIC_API_URL`, `addUsage`,
   `collectSearchedUrls`, `finalText`, `hasFailedSearch`, `reasonForStop`. Nothing in series
   lookup imports from annotation drafts.
   Amended 2026-12-06: `services/annotationDraft/answer.js` may also import, one way,
   `readGenres` and `readTropes` from `services/seriesLookup/answer.js`, so a book's genres and
   tropes from the book panel's fill pass the same presets and limits as a series'
   ([designs/book-ai-fill.md](../designs/book-ai-fill.md)). They move with the rest in point 3.
2. The per-user daily counter is shared code, not a shared feature:
   `repositories/dailyUsageRepository.js` and `models/dailyUsageSchema.js` build one repository
   and one collection per feature (`series_lookup_usage`, `annotation_draft_usage`), and each
   feature reaches only its own.
3. Step 32 has landed (2026-12-05). The six helpers move to a neutral module (for example
   `services/anthropic/`), together with the URL matching and JSON reading that
   `annotationDraft/answer.js` copies from the series lookup today, as a refactor of its own
   after the series annotation (ROADMAP, step 47), not inside a feature change. This ADR is then
   marked superseded. Amended 2026-12-06: the move was planned with the series annotation
   (step 43), which shipped without it.

## Consequences

- A change to one of the six helpers changes drafts too. The draft adapter's tests
  (`test/annotationDraftAdapter.test.js`) cover each of them through the draft path, so such a
  change shows up there.
- The duplication listed in the feature doc's trade-offs stays until the move in point 3.
