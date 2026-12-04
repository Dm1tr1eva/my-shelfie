# Design: "Write with AI" for a book's annotation

## Problem

The book panel's annotation (`client/components/book-panel.tsx:243`) is typed by hand only. The
handoff (decision 21, `ai-states-1440`) puts "Write with AI" beside it; nothing is written
before ✓ (decision 49).

## Out of scope

- The series annotation: the handoff fills it from "Fill empty fields with AI"; planned after
  step 32 with this endpoint.
- Caching drafts, an "AI" label, streaming.

## Scale assumptions

One reader, a few drafts a week.

## Approach

**Endpoint.** `POST /api/annotations/draft`, signed in, strict body: `title` (1–200), `authors`
(1–5 × 1–200), `locale` (`en`, `ru`, `uk`), optional `annotation` (1–4000, the field's text). It reads and writes no
book or series. Answer: `{ result: "draft", text, foundAs, sources }` or `{ result: "unknown" }`.
Nothing is cached (ADR 0001 does not apply).

**Module.** `services/annotationDraft/` (prompt, answer, adapter); from `seriesLookup/` it only
imports the adapter's search helpers, newly exported, and copies the URL matching of `answer.js`,
which step 32 edits. Same model (`SERIES_LOOKUP_MODEL`, Claude
Haiku), effort `medium`, `web_search` with at most 3 searches, `max_tokens` 3000, no retry; a
`pause_turn` is "unknown".

**Grounding.** The model answers `{foundAs, text, sources}`. As in the lookup: `foundAs` only
when a searched page is about this very book by this author; without it, or with no searched
source, the answer is "unknown". Facts come from pages, not memory.

**Text.** In the interface's language (`locale`), unless the field holds text in another
language: then in that one, so a paragraph never mixes languages. One paragraph, own words (never a quoted blurb), premise only, no spoilers, no
praise. Empty field: 2–4 sentences. Non-empty: 1–3 new sentences continuing it, repeating nothing.
The server replaces `\p{Cc}`/`\p{Cf}` with spaces; over 1,000 characters is "unknown". Shown as
plain text.

**Applying.** ✓ never touches the user's text: the suggestion, editable before ✓ (handoff), is
appended as a new paragraph to whatever the field holds then, and the field's usual save runs;
the panel leaves after it succeeded. ✕ or Hide drops it.

**States** (`annotation-ai.tsx`, under the field): idle navy pill, disabled above 4,000
characters; thinking: skeleton + Cancel (aborts), the field stays editable; unknown: "Not sure
which book this is" + Retry; review: "Found: <title> — <author>" with sources, the suggestion with
the burgundy bar, ✓ / ✕, "AI can be wrong…"; `429` (no Retry), `502`, `503` with Retry.

**Limit.** Its own per-user daily counter (`annotation_draft_usage`) and
`ANNOTATION_DRAFT_DAILY_LIMIT` (default 30, `0` turns drafts off), reserved before the call, so
drafts never use up the Add window's lookups; the reservation code is shared.

**Privacy.** The privacy page (EN/RU/UK) adds: title, authors and the current annotation go to
Anthropic through our server and are not kept.

**Logging.** `annotation_draft.model_call`, never text or user.

## Trade-offs accepted

- Every click is a paid call, bounded by the limit and the Console spend cap.
- A cancelled draft still counts.
- Text typed during thinking may push the field past 5,000 on ✓; the save fails with the
  existing error and nothing is lost.
- `foundAs` cannot be verified, as in the lookup.
- The thinking and unknown blocks repeat ~15 lines of `series-ai-fill.tsx`, and the URL matching
  ~25 lines of the lookup's `answer.js`, staying out of step 32's diff; merged after it.

## Cost

Haiku 5.5: $0.10 / $0.50 per million tokens, $0.01 a search; ~$0.03 a draft. Measured live on
about six drafts (RU, UK, EN, empty and extended, a made-up book), ≤ $0.30. Server ~6 files,
client ~3 plus i18n ×3, a feature doc; ~700 lines. No new dependency or schema.

## Open questions

None; settled by the author on 2026-12-04.
