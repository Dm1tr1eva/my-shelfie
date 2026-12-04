# Design: the series name off the front of a book's title

## Problem

Google Books often files a book of a series under "Series. Title": «Літопис Сірого Ордену. Пісня
дібров». Added to that series as #3, it keeps the title on the series page, under a heading that
already names the series (`client/lib/add-books.ts`, `save`). Some volumes are the series name
alone with the book in `subtitle` («Тёмная империя» / «Книга вторая»), which the search did not
ask for, so books of one series look alike.

## Out of scope

- Books already on the shelf: no migration.
- A book saved without a series, or moved into one from the book panel.
- AI: the rule is deterministic.

## Scale assumptions

A handful of titles per sitting; a few string comparisons each.

## Approach

**Where.** The search returns Google's `subtitle` (server DTO). In `save`, once the series is
known, `seriesTitles(books, seriesTitle)` (`client/lib/series-title.ts`) settles every title of
the save at once, for step 2 and the slot. A title typed by hand is the reader's own and stays
as typed (`typedTitle`); `subtitle` and `typedTitle` are never sent.

**Subtitle.** The series lookup is sent the subtitle too, so «Тёмная империя» / «Книга вторая»
gets its number. A title equal to the series name (after `normalizeName`) with a subtitle
becomes "{title}. {subtitle}" before the cut.

**When the prefix goes.** Only when all hold:

1. The title starts with the series name, after `normalizeName` (case, `ё`/`е`, apostrophes,
   quotes, spaces), followed by a **separator**: `. `, `: `, `, `, ` — `, ` – ` or ` - `, as
   publishers and Google join them (the en dash seen live). Spaces are part of it: «Harry Potter and the
   Chamber of Secrets» and «Spider-Man: Homecoming» in «Spider» stay whole.
2. An optional **number marker** after it goes too: «Книга», «Книжка», «Book», «Том»,
   «Частина», «Часть», «Part» or «Volume», then a number — Arabic, Roman (Latin, or the Cyrillic
   «І», «Х», «И» catalogues type), or an ordinal up to ten («вторая», «третій», «п’ята»,
   «second», «Two»; «друг-» only in Ukrainian forms, not «другая») — then a separator or the end. A bare space is not enough: «Том 3 из 5»
   keeps its marker.
3. What is left has a letter. «Ірій. Книга 1» and «Тёмная империя. Книга вторая» stay whole.

**Guard.** A cut title equal to the series name, or to another final title of the same save
(typed ones included), goes back to its whole title, repeated until nothing changes: the rule
never gives two books one title.

## Trade-offs accepted

- **The reader does not see the shortened title before saving**; "Rename" fixes a wrong cut.
- **The series' own name only.** An original-language prefix («A Court of Thorns and Roses: …»
  in «Королевство шипов и роз») stays.
- **Ordinals beyond ten**, and marker-free number words, are not markers.
- **A marker with no punctuation after its number** («Книжка 3 Пісня дібров») stays.
- **"Series, Title" with a comma** also loses its prefix; we found no title where it should not.
- **The guard sees only the save**, not books already in the series, and cannot tell apart books
  whose whole titles are alike already.
- **«Книга друга»** is cut as the Ukrainian "book two", though in Russian it reads "a friend's
  book".

## Cost

`client/lib/series-title.ts` and tests; `save`, `Pick`; window tests; `subtitle` in the server
search DTO with a test.

## Open questions

- Should step 2 show the shortened title next to the pick?
