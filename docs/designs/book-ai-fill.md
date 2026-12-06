# Design: "Fill empty fields with AI" in the book panel

## Problem

The book panel offers AI only under the annotation ("Write with AI",
`client/components/book-panel.tsx:380`). A standalone book's genres and tropes
(`book-panel.tsx:424-440`) are typed by hand; the series page fills its own with one ✓/✕
panel (`series-ai-fill.tsx`).

## Out of scope

A series book's tags (the series page fills them); age, year, status; editing inside a row;
the Add a book window; the shared Anthropic module (step 44).

## Scale assumptions

A few fills a week; a draft costs about $0.023 and 6–12 s.

## Approach

**Button.** «Заполнить пустое с ИИ», the series page's sparkle pill in outline colours, in its
own row after the properties, above the tags. Shown only when a field it fills is empty:
Genre, Tropes or Annotation for a standalone book, Annotation for a series book. Hidden
otherwise.

**Panel.** Takes the button's place: thinking ("Looking for the book…", Cancel), then the
series panel itself: "Found: title — author" with sources, the count, Reject all / Accept all,
one row per field (Genre, Tropes as chips, Annotation with sources), its label above
the value at every width, since the drawer is 500 px. Hint and footer say ✓ saves at once,
undone from the toast. Other states: the series ones, book texts.

**Saving.** There is no Done, so ✓ saves its field at once through `useBookAutosave`, with the
usual "Saved · Undo" toast; Accept all saves the remaining rows in one `PATCH`, and one Undo
empties them again. A field filled meanwhile, the annotation being typed included, is skipped. ✕ and Reject all save nothing. A failed save shows the
toast's Retry and the row still leaves, as "Write with AI" does now.

**Data: one annotation draft call.** `POST /api/annotations/draft` gains optional `fields`, a
non-empty unique subset of `annotation`, `genres`, `tropes` (default `["annotation"]`; a series
allows only that). The client asks for the empty ones. The call that finds the book also
returns `genres` (up to 3 of the 12 presets, `constants/seriesLookup.js`) and `tropes` (up to
8, 60 characters each, in the interface language), a trope only when a page it read names it.
Grounding is unchanged: `foundAs` and a searched source, else `unknown`. Fields are parsed
alone by the series lookup's `readGenres` and `readTropes` (a one-way import added to ADR
0002): a bad one is empty, never `unknown`. Genres are `DEFAULT_GENRES` keys, shown
translated; tropes take the reader's spelling (`inReaderSpelling`).

The series lookup lost: its standalone answers in the shared `series_lookup_books` have no
tags; adding them means `LOOKUP_ANSWER_VERSION` 5 (every cached series asked again, about
$1–2), five searches for a question not about series and a second call.

**Limit.** One click is one call under `ANNOTATION_DRAFT_DAILY_LIMIT`. `429` shows the draft
limit text with Hide; the button stays.

## Trade-offs accepted

- **No "continue an annotation".** A filled annotation is the reader's; the server's
  continue task goes.
- `annotations/draft` returns genres and tropes too; a second route would repeat its
  validation, counter and adapter.
- Tropes come rarely: few pages name them (2 of 9 series on 2026-12-04); their text is not
  checked against the pages.
- Each click pays about $0.023, rejected or not.

## Cost

Server: `fields`, prompt, two parsed fields, no continue, tests. Client: button and panel
in the book panel, the panel's texts as props, `annotation-ai.tsx` deleted, i18n ×3, tests;
docs, ADR 0002. About 450 lines, no dependency; live check about $0.15.

## Open questions

- Keep "continue an existing annotation" anywhere?
- For a series book, the button above the tags as for a standalone, or above the Annotation?
