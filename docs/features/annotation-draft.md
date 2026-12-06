# Feature: write an annotation with AI

**Last verified against code:** 2026-12-06

## What it does

"Write with AI" under a book's annotation in the book panel asks a model with web search for a
short annotation of the book: two to four sentences for an empty field, one to three that
continue the text already there. The suggestion appears below the field with the book the model
found, the pages it read, and an editable text; ✓ appends it to the annotation as a new paragraph
and saves the field, ✕ drops it. Nothing reaches the user's shelf before ✓. Design:
[../designs/ai-write-annotation.md](../designs/ai-write-annotation.md).

The same endpoint writes a series' annotation, asked with `subject: "series"` by "Fill empty
fields with AI" in series edit mode: [series.md](series.md),
[../designs/series-ai-annotation.md](../designs/series-ai-annotation.md).

## Invariants

- The endpoint writes nothing but the caller's usage counter. The text is not cached, not
  logged and not stored on the server; it becomes part of the book only through the ordinary
  book `PATCH` after ✓.
- The suggestion is appended, never replaces: the field's text is kept as typed, trailing blank
  lines are trimmed and one blank line separates it from the suggestion (`withDraft` in
  `client/lib/annotation-draft.ts`).
- The language is the interface's (`locale`), unless the field already holds an annotation in
  another language: then the continuation is in that language.
- A draft names the book it found (`foundAs`) and has at least one source that was among the
  URLs the web search returned in that same call. Without either it is `unknown`, never an error.
- The model's text is reduced to one plain line before it leaves the server: control characters
  become spaces, invisible format characters are dropped, whitespace is collapsed, at most 1,000
  characters.
- A user makes at most `ANNOTATION_DRAFT_DAILY_LIMIT` calls a UTC day, counted separately from
  series lookups; an invalid value stops the server at boot. A server without `ANTHROPIC_API_KEY` answers `503` before anything is counted.
- The API key is sent only to `https://api.anthropic.com`, as for series lookup.

## Shape

`routes/annotations.js` → `controllers/annotationDraftController.js` →
`services/annotationDraftService.js` (limit, logging) → `services/annotationDraft/provider.js` →
`anthropicAdapter.js` (one request), `prompt.js`, `answer.js` (parsing, grounding). The usage
counter is `repositories/annotationDraftUsageRepository.js`, built by the same factory as the
series lookup counter (`repositories/dailyUsageRepository.js`, schema `models/dailyUsageSchema.js`).

The Anthropic call: the series lookup model (`SERIES_LOOKUP_MODEL`, default `claude-haiku-5-5`),
effort `medium`, `max_tokens` 3000, web search at most 3 times, no retries, 45 s timeout. The
answer is JSON in the text (`foundAs`, `text`, `sources`); structured outputs are not used,
because they do not combine with web search citations. The prompt treats the title, authors and
annotation as data, asks for the premise only (no spoilers, no praise, own words) and for facts
taken from the pages it read. For a series it adds that the title and author name a series, that
a page about the series or one of its books confirms it, and that the premise is the one the
first book sets up; the rest of the prompt is the same.

The client is `client/components/annotation-ai.tsx`: idle, thinking (skeleton, Cancel aborts the
request), failed (Try again, except over the daily limit), unsure (Try again, Hide) and review.
The button is off while a request runs and when the field holds more than 4,000 characters, with
a hint saying why, and stays off from ✓ until the panel has gone, so a second request cannot
reopen it. The panel appears and leaves with the motion tokens; after ✓ it leaves once the
save has finished, whether it succeeded or not (see Trade-offs).

## Endpoints

| Method and path | Who may call it | Answers |
|---|---|---|
| `POST /api/annotations/draft` | a signed-in user | `200` `{ result: "draft", text, foundAs: { title, author }, sources: [{ url, domain }] }` or `{ result: "unknown" }` |

Body (strict, unknown fields are `400`): `title` 1–200 characters, `authors` 1–5 names of 1–200,
`locale` one of `en`, `ru`, `uk`, optional `annotation` 1–4,000 after trimming, optional
`subject` one of `book`, `series` (default `book`; anything else is `400`). A series annotation
is only written new: `subject: "series"` with an `annotation` is `400`. An absent
`annotation` asks for a new one; an empty string is `400`, the client leaves the field out.

Errors: `400` invalid body; `401` not signed in; `429` "Daily annotation draft limit reached";
`502` "Annotation drafts are unavailable right now" (the provider failed or timed out; the call
is counted); `503` "Annotation drafts are not configured" (no key; not counted).

## Data

`annotation_draft_usage`: `userId`, `day` (`YYYY-MM-DD`, UTC), `count`, `expiresAt`. Unique
`{ userId, day }`, so parallel requests cannot both take the last call; a TTL index on
`expiresAt` (two days) removes old days. Nothing else is stored.

## Trade-offs accepted

- **A draft can still come back `unknown` although the book exists.** On 2026-12-04 one of nine
  scripted answers, and on 2026-12-06 two of the Ukrainian ones, were `invalid_answer`: valid JSON
  that ended with the text and left `sources` out. The prompt now asks for `sources` before
  `text` and says it is required; three Ukrainian reruns then passed. The user sees "AI is not
  sure which book this is" with Try again; the reason is in the log. A structured-output retry
  would double the cost of every failure for a rare case.
- **A failed save after ✓ still closes the panel.** ✓ puts the suggestion into the field first,
  then saves the field; if the save fails, the text stays in the field with the field's usual
  error toast and Retry, exactly as typed text does. Keeping the panel open would offer ✓ again
  and append the same text twice.
- **Server duplication with series lookup, to merge in its own step**: about 35 lines of
  `annotationDraft/answer.js` (URL matching, reading the JSON object) repeat the series lookup's
  `answer.js`; about 30 lines of the adapter (the client, the search tool, the error wrapping)
  and the usage day and expiry in the service repeat their series lookup twins. The move to one
  module is a refactor of its own (ROADMAP, step 45;
  [ADR 0002](../adr/0002-annotation-drafts-use-lookup-helpers.md)). On the client, the badge,
  thinking and "not sure" blocks are shared since 2026-12-06 (`components/ai-panel-parts.tsx`).
- **A title or author over 200 characters gets no draft**: the endpoint answers `400`, while a
  book's own title and author have no such limit. Titles from Google Books stay far below it,
  and a hand-typed one that long is not a real case yet.
- **A failed or timed-out call is counted.** The model was paid for; not counting it would let a
  failing provider be called without a limit.
- **The text is not checked against the pages.** The prompt asks for facts from the pages read
  and the sources are verified, but the sentences themselves are not; the footer says AI can be
  wrong, and nothing is saved before the user reads it.

## Observability

Each call the provider answers logs one line, `annotation_draft.model_call`, with the model, the result (`draft` or
`unknown:<reason>`: `invalid_answer`, `not_found`, `no_source`, `search_error`, `paused`,
`refusal`, `max_tokens`), requests, searches and tokens — never the title, the text, the user or
the key. A call the provider fails (`502`) logs `Annotation draft provider failed` with the
error's name, status and message instead; it is counted against the limit all the same.

Live measurement, 2026-12-04, Claude Haiku 5.5: nine calls from a script and two from the panel,
about $0.26 in all.

| Case | Result | Searches | Cost | Time |
|---|---|---|---|---|
| RU interface, empty field | draft in Russian, 543 characters | 2 | $0.023 | 8 s |
| UK interface, empty field | draft in Ukrainian | 2 | $0.023 | 11 s |
| EN interface, empty field | draft in English | 2 | $0.023 | 7 s |
| RU interface, Russian annotation | continuation in Russian | 2 | $0.023 | 11 s |
| RU interface, English annotation | continuation in English | 1 | $0.012 | 6 s |
| EN interface, Russian annotation | continuation in Russian | 2 | $0.023 | 11 s |
| A made-up book | `unknown:not_found` | 3 | $0.034 | 5 s |
| UK interface, Russian title | `unknown:invalid_answer`, then a draft in Ukrainian | 2 | $0.023 each | 8 s |

Series drafts, 2026-12-06, the same model: seven calls from a script and two from the panel.

| Case | Result | Searches | Cost | Time |
|---|---|---|---|---|
| RU interface, a series | draft in Russian, 541 characters | 2 | $0.023 | 9 s |
| EN interface, a series | draft in English, 507 characters | 1 | $0.012 | 7 s |
| A made-up series | `unknown:not_found` | 3 | $0.034 | 5 s |
| UK interface, a series, before the `sources` fix | `unknown:invalid_answer` twice | 2 | $0.023 each | 8 s |
| UK interface, after the fix | drafts in Ukrainian, three of three | 2–3 | $0.023–0.036 | 9–12 s |

About $0.023 a draft, $0.036 at most; 30 drafts a day cost a user at most about $1.10.

## Recovery

To lift one user's limit for today:
`db.annotation_draft_usage.deleteOne({ userId: ObjectId("<id>"), day: "<YYYY-MM-DD>" })`. To stop
drafts without a code change, set `ANNOTATION_DRAFT_DAILY_LIMIT=0` on Render; series lookup keeps
working. Removing `ANTHROPIC_API_KEY` stops both.

## ADRs

- [0002: annotation drafts reuse the series lookup's Anthropic helpers and usage counter](../adr/0002-annotation-drafts-use-lookup-helpers.md)
