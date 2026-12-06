# Design: AI writes a series' annotation in "Fill empty fields with AI"

## Problem

"Fill empty fields with AI" in series edit mode (`client/components/series-edit.tsx:179-218`)
asks only the series lookup, so the Annotation field (`series-edit.tsx:406-414`) stays empty
until typed. Step 33's drafts (`POST /api/annotations/draft`) ask about "this very book"
(`annotationDraft/prompt.js`). The thinking and "not sure" blocks of
`annotation-ai.tsx:34,162,198` repeat `series-ai-fill.tsx:192,247,283` (trade-off in
`docs/features/annotation-draft.md`).

## Out of scope

Continuing a non-empty series annotation; editing the text inside its row; the failed block and
the server-side duplication (ADR 0002, point 3); the Add a book window.

## Scale assumptions

A few fills a week. A book draft costs about $0.023 and 6–11 s (measured 2026-12-04); a series
draft has the same shape. A lookup is cached.

## Approach

**The row.** An «Аннотация» row in the existing ✓/✕ panel, after Tropes, offered only when the
form's annotation is empty, like genres and tropes. It shows the text (up to 700 characters,
wrapped) and its sources as domain chips. ✓ puts it into the Annotation field, where it can be
edited; nothing is saved before Done. "Accept all" takes it too. `applySuggestion` checks
again that the field is still empty.

**When.** On the same click as the lookup, in parallel; the panel waits for both and appears
once. A draft that fails, finds nothing or hits its limit adds no row; the other rows still show.
A lookup that is "unknown" with a draft gives a review of that one row; neither gives "not sure"
as today. On demand lost: a second click and wait inside a panel meant to fill everything at
once, to save about $0.02 when the row is rejected.

**Request body.** `{ title: <series title>, authors: [<series author>], locale, subject:
"series" }`. `subject` is new, optional, a strict enum `book | series`, default `book`, so step
33's requests are unchanged. For `series` the prompt asks for 2–4 sentences on the premise of
the series as its first book sets it up, and a page confirms when it is about this series, or
one of its books, by this author. **Grounding holds**: `foundAs` (the series' name and author as
the page gives them) and at least one searched source stay required, else `unknown`. The row
does not show `foundAs`: the lookup's "Found" line names the series.

**Language.** The interface's, as for books. The field is empty, so the exception never applies.

**Limit.** The same `ANNOTATION_DRAFT_DAILY_LIMIT` counter; one fill uses one lookup and one
draft.

**Merging the duplicated blocks.** `components/ai-panel-parts.tsx` gets `AIBadge`,
`AIThinking` (heading, skeleton, Cancel) and `AIUnsure` (heading, hint, Retry, Hide), with texts
as props, since the two features keep their own keys. Both panels use them; nothing else moves.

## Trade-offs accepted

- Every fill of a series with no annotation pays a draft, rejected or not: about $0.02.
- A slow draft holds back the panel when the lookup is cached: about 8 s instead of instant.
- The draft and the lookup search separately and may rely on different pages.
- No "continue": a series annotation is either empty and filled, or the reader's own.

## Cost

Server: `subject`, the series task and confirmation rule in the prompt, tests. Client: one
suggestion kind, the parallel call, the row, the shared parts, i18n ×3, tests. About 350 lines,
no dependency; live check about $0.10.

## Open questions

1. Wait for both calls (recommended), or show the lookup rows first and add the annotation row
   when the draft arrives?
2. Move the server-side duplication (ADR 0002, point 3) here too? The brief names only the
   client blocks.
