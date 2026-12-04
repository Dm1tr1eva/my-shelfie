# Design: a series lookup answers only about a book it found

## Problem

The author typed «The Princess Knight» by Cait Jacobs (HarperCollins, 2025) in Russian, by hand.
The lookup answered "standalone", citing pages about another author's English book (G. A. Aiken
has a «The Princess Knight», book 2 of a series). Nothing in the answer says which book the model
found (`server/services/seriesLookup/prompt.js:1`), and the server keeps any answer whose
sources were searched, even none (`answer.js:116`). On `main` a made-up book, «Пепельная корона
Велиара» by «Алина Остроградская», also came back "standalone".

## Out of scope

The client ("Нашёл как: …", the next branch); checking that a source page names the book (the
server sees URLs, not pages); caching "unknown".

## Scale assumptions

As in [series-lookup.md](series-lookup.md): tens of lookups a day, a few dozen cached series.

## Approach

**Prompt.** Answer `series` or `standalone` only when a search result is about this very book by
this author: any edition, translated title or transliterated name. A page about another
author's book of the same title, or another book of this author, proves nothing. `sources` are only pages about this book or its series.

**Answer shape.** A new field `foundAs: { title, author } | null`: the book as the confirming page
names it. Null when there is no such page; the rest of the answer is then ignored.

**Server.** `foundAs` is parsed on its own: missing, null or malformed (empty, over 150
characters, wrong type) gives `unknown` with reason `not_found`, never an invalid answer or a
crash. An answer left with no verified source is `unknown` too (`no_source`): a URL the model
did not search is no page. Until now it was kept with low confidence.

**Cache.** `foundAs` is stored with the book entry and returned with a hit by book key. Book
entries gain the `version` series entries have, and it goes to 3: every cached answer predates
the rule, so each is asked once more (about $0.03). A hit through another book's series
(`findSeriesByTitle`) carries no `foundAs`: it was found for that other book.

**DTO.** `series` and `standalone` results carry `foundAs` when the entry has it.

**Not combined with the picked-book rule.** `foundAs` is named as the source names it, often in
the original language, while listed titles are in the input edition's language
(`pickedBook.js`). Matching them needs transliteration for no gain.

**Eval.** A reference may say `"unknown": true`, right when no answer comes back; the script
prints `foundAs` and sources. Cases: «Принцесса-рыцарь» by «Кейт Джейкобс» (no Russian edition
exists, so a transliteration), the made-up book, «Цирцея» by «Мадлин Миллер» (a standalone),
plus «Шестерка воронов» and «Ірій» as regressions.

## Trade-offs accepted

- The server cannot tell whether `foundAs` is honest; it makes the model say what it found, and
  the client will show it, so a wrong match becomes visible.
- A real book with no page on the web is now `unknown`, not a guessed "standalone"; the reader
  places it by hand.
- `unknown` is not cached: asking again costs a model call and a slot of the daily limit;
  caching would keep a miss after a page appears.
- Old entries stay, unread, until their TTL.

## Cost

Changes in the prompt, answer parsing, adapter, book model, repository, service, DTO, eval,
tests and docs; about 150 lines, no dependency. The eval costs about $0.25.

## Open questions

- Should the client show `foundAs` always, or only when it differs from the input?
- `no_source` is stricter than the brief; if the eval shows sound answers lost to it, it goes
  back to low confidence.
