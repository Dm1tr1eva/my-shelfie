# Feature: fill a book's empty fields with AI

**Last verified against code:** 2026-12-06

## What it does

"Fill empty fields with AI" in the book panel asks a model with web search about the book and
offers what it found for the fields that are empty: genres, tropes and the annotation of a
standalone book, only the annotation of a series book (its genres and tropes belong to the
series). The offer is a ✓/✕ review with the book the model found and the pages it read; each ✓
saves its field at once with Undo in the toast, "Accept all" saves every row in one change with
one Undo. A field the user has filled is never offered or changed, and nothing reaches the
shelf before ✓. It replaced "Write with AI" on 2026-12-06, and an annotation is no longer
continued. Design: [../designs/book-ai-fill.md](../designs/book-ai-fill.md); the earlier one,
[../designs/ai-write-annotation.md](../designs/ai-write-annotation.md), is history.

The same endpoint writes a series' annotation, asked with `subject: "series"` by "Fill empty
fields with AI" in series edit mode: [series.md](series.md),
[../designs/series-ai-annotation.md](../designs/series-ai-annotation.md).

## Invariants

- The endpoint writes nothing but the caller's usage counter. The answer is not cached, not
  logged and not stored on the server; it becomes part of the book only through the ordinary
  book `PATCH` after ✓.
- The server returns only the fields that were asked for (`fields`) and that the answer filled;
  the client also offers a field only while it is still empty, and checks that again on ✓.
- Genres are only the series lookup's presets, at most 3; tropes only those a page found names
  for this book, at most 8 tags of up to four words and 60 characters without `, ; : . ! ?`, both
  read by the series lookup's `readGenres` and `readTropes`; a trope that reads as a description
  is dropped, not cut. A trope the user already has elsewhere is offered in the user's
  spelling.
- The language is the interface's (`locale`).
- A draft names the book it found (`foundAs`) and has at least one source that was among the
  URLs the web search returned in that same call. Without either it is `unknown`, never an error.
  A found book with nothing for the asked fields is a draft without fields: "nothing new found";
  asked for the annotation alone, it is `unknown` (`no_text`), so a page from before `fields`
  never gets a draft without text. A text that is missing, empty or over 1,000 characters drops
  only the text, never the genres and tropes of the same answer.
- The model's text is reduced to one plain line before it leaves the server: control characters
  become spaces, invisible format characters are dropped, whitespace is collapsed, at most 1,000
  characters.
- A user makes at most `ANNOTATION_DRAFT_DAILY_LIMIT` calls a UTC day, counted separately from
  series lookups; an invalid value stops the server at boot. A server without `ANTHROPIC_API_KEY` answers `503` before anything is counted.
  After a `429` the panel shows the limit again without a request until it is closed.
- The API key is sent only to `https://api.anthropic.com`, as for series lookup.

## Shape

`routes/annotations.js` → `controllers/annotationDraftController.js` →
`services/annotationDraftService.js` (limit, logging) → `services/annotationDraft/provider.js` →
`anthropicAdapter.js` (one request), `prompt.js`, `answer.js` (parsing, grounding). The usage
counter is `repositories/annotationDraftUsageRepository.js`, built by the same factory as the
series lookup counter (`repositories/dailyUsageRepository.js`, schema `models/dailyUsageSchema.js`).

The Anthropic call: the series lookup model (`SERIES_LOOKUP_MODEL`, default `claude-haiku-5-5`),
effort `medium`, `max_tokens` 3000, web search at most 3 times, no retries, 45 s timeout. The
answer is JSON in the text (`foundAs`, `sources`, `genres`, `tropes`, `text`); structured outputs
are not used, because they do not combine with web search citations. The prompt treats the
title and authors as data, names one task per asked field and says the others stay empty; the
annotation is the premise only (no spoilers, no praise, own words), facts from the pages read;
tropes must be named by a page, never inferred from the plot, each a tag of one to four words
as Goodreads or LiveLib writes it, translated and never paraphrased. For a series it adds that the
title and author name a series and that the premise is the one the first book sets up.

The client: `client/components/book-ai-fill.tsx` (idle, thinking with Cancel, failed, unsure,
limit, nothing, review with a sticky bar once the head scrolls away; the focus moves into the
card as it changes; a decided row folds away and is left out of Accept all at once; the card
goes when no row is left undecided; "nothing" names only the fields still empty, and goes
quietly when the reader filled them all meanwhile) and `client/lib/book-fill.ts`
(which fields are empty, which suggestions to show, the change ✓ saves). The panel
(`components/book-panel.tsx`) puts the button above the first field it fills, saves through
`useBookAutosave`, rings a field it just filled for 1.5 s and moves focus to the next ✓, or to
the field after the last one.

## Endpoints

| Method and path | Who may call it | Answers |
|---|---|---|
| `POST /api/annotations/draft` | a signed-in user | `200` `{ result: "draft", foundAs: { title, author }, sources: [{ url, domain }], text?, genres?, tropes? }` or `{ result: "unknown" }` |

Body (strict, unknown fields are `400`): `title` 1–200 characters, `authors` 1–5 names of 1–200,
`locale` one of `en`, `ru`, `uk`, optional `subject` one of `book`, `series` (default `book`),
optional `fields`: a non-empty list of distinct `annotation`, `genres`, `tropes` (default
`["annotation"]`). A series is asked only for its annotation: other fields are `400`. The old
`annotation` field (text to continue) is now an unknown field, `400`.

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
- **No continuation.** An annotation the user started is left alone; "Write with AI" could add
  sentences to it, and the author agreed on 2026-12-06 to drop that for one button over the
  empty fields.
- **A failed save after ✓ still removes the row.** ✓ puts the value into the field and saves it;
  if the save fails, the field's usual error toast offers Retry, as for anything typed. Keeping
  the row would offer ✓ again for a field that already holds the value.
- **Tropes are often missing.** The prompt forbids tropes a page does not name, so most answers
  bring none; of the four live calls on 2026-12-06 one had tropes. An empty tropes field is
  better than invented ones.
- **Server duplication with series lookup, to merge in its own step**: about 35 lines of
  `annotationDraft/answer.js` (URL matching, reading the JSON object) repeat the series lookup's
  `answer.js`; about 30 lines of the adapter (the client, the search tool, the error wrapping)
  and the usage day and expiry in the service repeat their series lookup twins. The move to one
  module is a refactor of its own (ROADMAP, step 47;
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
`unknown:<reason>`: `invalid_answer`, `not_found`, `no_source`, `no_text`, `search_error`, `paused`,
`refusal`, `max_tokens`), for a draft the fields it filled (`filled`), requests, searches and tokens — never the title, the text, the user or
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

Book panel fill, 2026-12-06, the same model, four calls from the panel at 1440 and 375 px:

| Case | Result | Searches | Time |
|---|---|---|---|
| RU interface, Circe, genres, tropes and annotation empty | genres and annotation, three times | 2 | about 20 s |
| The same | genres, five tropes and annotation | 2 | about 20 s |

About 22,000 input and 2,100 output tokens a call: the same two searches as an annotation alone.

About $0.023 a draft, $0.036 at most; 30 drafts a day cost a user at most about $1.10.

## Recovery

To lift one user's limit for today:
`db.annotation_draft_usage.deleteOne({ userId: ObjectId("<id>"), day: "<YYYY-MM-DD>" })`. To stop
drafts without a code change, set `ANNOTATION_DRAFT_DAILY_LIMIT=0` on Render; series lookup keeps
working. Removing `ANTHROPIC_API_KEY` stops both.

## ADRs

- [0002: annotation drafts reuse the series lookup's Anthropic helpers and usage counter](../adr/0002-annotation-drafts-use-lookup-helpers.md)
