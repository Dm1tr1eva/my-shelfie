# Design: the Add window shows where a book is out and what the lookup found

## Problem

The series lookup answers `published: { original, ru, uk }` for every book of a series and
`foundAs: { title, author }` for the book its sources describe (`server/dto/seriesLookupDto.js`),
but the Add window reads neither. A book's row says "announced" only when `released` is false
(`client/components/add/place-step.tsx:418`), so a book out in English and Ukrainian but not in
Russian looks the same as one out in both, and a book out only in the original looks fully out.
Nothing on the screen shows which book the answer is about, so a wrong match (another author's
series, a book of the same title) stays hidden behind a confident card.

## Out of scope

Sending the Google subtitle (the `add-strip-series-prefix` branch does it); the series form's AI
fill (`lib/series-fill.ts`), which reads only `released`; the expected year of a translation;
languages other than Russian and Ukrainian; whether Have / Want is preset differently for a book
out only in another language.

## Scale assumptions

One lookup per Add window; a series lists up to about thirty books.

## Approach

**One label per row, decided by a pure function.** `editionNote(book)` in
`lib/series-lookup.ts` returns:

| Out in | Label |
|---|---|
| nowhere | "announced" (with the year when given) |
| Russian, not Ukrainian | "Russian only" / «только на русском» / «лише російською» |
| Ukrainian, not Russian | "Ukrainian only" / «только на украинском» / «лише українською» |
| the original only | "original only" / «пока только в оригинале» / «поки лише в оригіналі» |
| Russian and Ukrainian | none |

A Russian or Ukrainian original already sets its own language on the server, so «Ірій» out in
Ukrainian only reads "Ukrainian only". The labels describe editions, not the interface
language, so they do not change with it. The function is unit-tested; the row shows its message
where "announced" is today.

**"Found as: title — author"** in the series card under the sources, and in "Where to add?" for
a standalone answer and an unsure guess. It is a text node, never a link or markup: the title
and author are the model's text (the server strips control and invisible characters), and
React escapes them. Shown always, not only when it differs from the input: comparing a Russian
input with an English `foundAs` needs transliteration, and the line is short.

The Russian copy speaks as "we", like the rest of the window («Ищем серию…»): «Нашли как: …»,
«Знайшли як: …» in Ukrainian.

## Trade-offs accepted

- A book out in both Russian and Ukrainian shows no label, even if the original is not out
  (a translation first): it is readable, which is what the reader asks.
- "Found as" repeats the input when they match.
- The model can still miss an edition; the label sits beside the sources, as a suggestion.
- `published` is optional in the client: Vercel can ship the client before Render ships the
  server, so a book without it is read from `released` (no label, or "announced").

## Cost

`lib/series-lookup.ts` (types and `editionNote`) and its test, `place-step.tsx` (about 20
lines), the three `add.ts` message files, `add-book-modal.test.tsx`, `docs/features/series-lookup.md`
and the roadmap. The `lookUpSeries` call is not touched, so the subtitle branch rebases cleanly.

## Open questions

- Should "Russian only" also preset Want for a Ukrainian reader? Not asked; Have / Want keeps
  following `released`.
