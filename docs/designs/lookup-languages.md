# Design: series lookup knows which languages a book is out in

## Problem

Each book of a lookup answer has one `released` flag (`server/services/seriesLookup/answer.js:17`)
and the prompt never says in which language (`prompt.js:17`). A Russian lookup of «Королевство
шипов и роз» showed #6, out in English and Ukrainian, as "announced, 2026": the model read
Russian sources and took "no Russian edition" for "not out". The author decided: "announced" only when a book is out nowhere, "Russian only" /
"Ukrainian only" when it is out in just one of the two. The prompt names no Ukrainian source.

## Out of scope

The client labels (they follow once `v3-add-unreleased` is merged); languages other than
Russian and Ukrainian; the expected year of a translation; the client sending `language`.

## Scale assumptions

Tens of lookups a day; the cache holds a few dozen series.

## Approach

**Answer shape.** A book carries `published: { original, ru, uk }` instead of `released`, and
`expectedYear` only when all three are false (`answer.js` drops it otherwise). Three booleans map
one to one onto the four labels; a list of language codes would also need the original
language and lets the model add languages nobody shows. A Russian or Ukrainian original sets `ru` or `uk` together with `original`.

**Prompt.** Find the Russian and the Ukrainian editions separately, one search each for a page
that lists the series in that language: FantLab, LiveLib and the publishers (АСТ, Эксмо,
Азбука) for Russian; Yakaboo, the Ukrainian Wikipedia and the publishers (Vivat, КСД, BookChef,
Жорж, Readberry, Видавництво Старого Лева) for Ukrainian. "Out" means a print or e-book
edition; a fan translation or a reading site's text is not an edition. Titles: the input
edition's language (`language`, otherwise the input title's language) when that edition
exists, otherwise the other of Russian and Ukrainian, otherwise the original.

**Cache.** Series entries get `version: 2`. A series of another version counts as expired,
so the next lookup replaces it. Reading the old format cautiously
was the alternative: an old `released: true` says nothing about languages, and an old
`released: false` is exactly the wrong data this fixes, kept up to 30 days. A series counts as
settled (180 days) only when every book is out in the original, Russian and Ukrainian.

**DTO.** A book is `{ number, title, released, published, expectedYear? }`, `released` being
"out in any of the three". The client on `main` reads only `released` and `expectedYear`, so it
keeps working, and now shows #6 as out.

**Eval.** A reference may name `editions` per book; the script scores each flag.

## Trade-offs accepted

- The model can still miss an edition; the label is a suggestion with sources, as before.
- Old entries stay in the collection until their TTL (at most 180 days), unread.
- Every cached series is asked again once, about $0.03 each.
- A series never translated into Russian or Ukrainian is never "settled" and is asked again
  every 30 days.
- An audiobook alone is not "out".
- One or two more searches a lookup, within the existing five (about $0.01 each).

## Cost

No new files; changes in the answer schema, prompt, model, repository, service, DTO, eval
script, tests and docs. About 300 lines. No dependency.

## Open questions

- A book out, but in neither Russian nor Ukrainian: "original only" («пока только в
  оригинале», «поки лише в оригіналі») is the default chosen without the author.
- Should an announced translation with a date (Ukrainian edition in 2027) show its year?
- Does an audiobook count as out (the Russian «Ониксовый шторм» came out as audio first)?
