# Design: "Fill empty fields with AI" in the book panel

## Problem

The book panel offers AI only under the annotation ("Write with AI",
`client/components/book-panel.tsx:380`). A standalone book's genres and tropes
(`book-panel.tsx:424-440`) are typed by hand; the series page fills its own with one ✓/✕
panel (`series-ai-fill.tsx`).

## Out of scope

A series book's tags (the series page fills them); age, year, status; editing inside a row;
the Add a book window; collapsing the drawer header; the shared Anthropic module.

## Scale assumptions

A few fills a week; a draft is about $0.023, 6–12 s.

## Approach

Visuals: `design-v3/book-ai-fill.md`, mockups `book-ai-fill-*`.

**Button.** «Заполнить пустое с ИИ», an outline pill, right before the first field it fills:
above the genres of a standalone book, above the Annotation of a series book. A muted line names
the empty fields. Shown whenever such a
field is empty and no panel is open, so a field left empty after ✕ brings it back.

**A series book's tags** get a line "From the series «X», edited on the series page", the name a
link.

**Panel.** A card in the button's place: thinking with Cancel, then the series review with
stacked rows. When its head scrolls away, a compact bar ("AI · 3 fields", Reject all, Accept
all) sticks to the top of the drawer's scroll area inside the card, so it leaves with it. Not
sure, limit, nothing found and failure are one alert card with Hide.

**Saving.** There is no Done, so ✓ saves its field at once through `useBookAutosave` with the
usual "Saved · Undo" toast; Accept all saves the remaining rows in one `PATCH`, and one Undo
empties them again. A field filled meanwhile, the annotation being typed included, is skipped.
✕ saves nothing. After ✓ the field briefly gets the new-link ring and the focus
moves to the next row's ✓, or to the field after the last row.

**Data: one annotation draft call.** `POST /api/annotations/draft` gains optional `fields`, a
non-empty unique subset of `annotation`, `genres`, `tropes` (default `["annotation"]`; a series
allows only that). The client asks for the empty ones. The call that finds the book also
returns `genres` (up to 3 of the 12 presets, `constants/seriesLookup.js`) and `tropes` (up to
8, 60 characters each, in the interface language), a trope only when a page it read names it.
Grounding is unchanged: `foundAs` and a searched source, else `unknown`. A found book with
nothing for the asked fields is a `draft` without them, shown as "nothing to fill". Fields are
parsed alone by the series lookup's `readGenres` and `readTropes` (a one-way import added to
ADR 0002); a field not asked for is dropped. Tropes take the reader's spelling
(`inReaderSpelling`).

The series lookup lost: tags on its shared standalone answers mean `LOOKUP_ANSWER_VERSION` 5
(every cached series asked again, about $1–2), five searches and a second call.

**Limit.** One click is one call under `ANNOTATION_DRAFT_DAILY_LIMIT`. After a `429` the
button shows the limit card again without a request while the panel stays open.

## Trade-offs accepted

- **No "continue an annotation"** (agreed 2026-12-06): a filled annotation is the
  reader's; the server's continue task and `annotation` field go.
- `annotations/draft` also returns tags; a second route would repeat its counter and adapter.
- Tropes come rarely and their text is not checked against the pages.
- Each click pays about $0.023, rejected or not.

## Cost

Server: `fields`, prompt, two fields, no continue, tests. Client: `lib/book-fill.ts`,
`book-ai-fill.tsx`, the row shared with the series panel, `annotation-ai.tsx` deleted, i18n
×3, tests; docs, ADR 0002. About 600 lines, no dependency; live check about $0.15.
