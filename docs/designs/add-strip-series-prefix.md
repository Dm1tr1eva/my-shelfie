# Design: the series name off the front of a book's title

## Problem

Google Books often files a book of a series under "Series. Title": «Літопис Сірого Ордену. Пісня
дібров» (Павло Дерев'янко). Added to the series «Літопис Сірого Ордену» as #3, it keeps that
title on the series page, where the series name is already the heading. The window saves the
title exactly as picked (`client/lib/add-books.ts`, `save`; `client/components/add/pick.tsx`,
`newBookFrom`).

## Out of scope

- Books already on the shelf: no migration, no "clean up titles" action.
- A book saved without a series, or moved into one from the book panel.
- AI: the rule is deterministic.

## Scale assumptions

A handful of titles per sitting; a few string comparisons each.

## Approach

**Where.** In `save`, once the target series is known (new, the reader's, the AI's guess or a
slot), each title from Google or the lookup goes through `stripSeriesPrefix(title, seriesTitle)`
(`client/lib/series-title.ts`), one place for step 2 and the slot. A title typed by hand is the
reader's own and is saved as typed (`typedTitle` on the planned book).

**When the prefix goes.** Only when all hold:

1. The title starts with the series name, compared after `normalizeName` (case, `ё`/`е`,
   apostrophes, quotes, spaces), at a point where a **separator** follows: `. `, `: `, `, `,
   ` — `, ` – ` or ` - `. These are how publishers and Google join a series to a title
   («Ведьмак: Последнее желание», «… Ордену. Пісня дібров»). The en dash is added to the
   list because Google uses it ("Throne of Glass – Kriegerin im Schatten", seen live). A
   separator must be there, spaces included: «Harry Potter and the Chamber of Secrets» and
   «Spider-Man: Homecoming» in «Spider» stay whole.
2. After the separator, an optional **number marker** goes too: «Книга», «Книжка», «Book»,
   «Том», «Частина», «Часть», «Part» or «Volume», then an Arabic or a Roman number (Latin, or
   the Cyrillic «І», «Х», «И» catalogues type), then a separator or the end («Книжка 3. Пісня
   дібров», «Ірій. Книга І. Гряде Велике Полювання»). A bare space is not enough: «Том 3 из 5»
   and «Part 1 of 3: …» keep their marker.
3. What is left has at least one letter. «Ірій. Книга 1» keeps its title rather than becoming
   empty; a title equal to the series («Дюна», «Королевство шипов и роз») has no separator and
   stays.

Otherwise the title is saved as it came.

**Seeing it.** Step 2 shows the pick as found and a slot saves on the pick, so the shorter title
first appears on the series page; the book panel's "Rename" edits it.

## Trade-offs accepted

- **The reader does not see the shortened title before saving**; "Rename" in the book panel
  fixes a wrong cut.
- **The series' own name only.** A title prefixed with the original-language name («A Court of
  Thorns and Roses: …» in a series named «Королевство шипов и роз») stays whole.
- **Numbers in words** («Книга перша», «Book One») are not markers: the prefix goes, the marker
  stays. Number words in three languages are a list nobody maintains.
- **A marker with no punctuation after its number** («Книжка 3 Пісня дібров») stays.
- **A title shaped "Series, Title" with a comma** also loses its prefix; we found no title where
  a series name before a comma is part of the title.

## Cost

`client/lib/series-title.ts` and tests; one line in `add-books.ts`; window tests. No server change.

## Open questions

- Should step 2 show the shortened title next to the pick when a series is chosen?
