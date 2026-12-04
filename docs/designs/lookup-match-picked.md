# Design: the series lookup recognises the picked book

## Problem

The author added «Ірій» by Вікторія Задорська by hand (Google Books has no such volume: checked
on 2026-12-04 with `Ірій`, `Ірій Задорська`, `intitle:Ірій inauthor:Задорська`). The book is
«Ірій. Книга І. Гряде Велике Полювання» (READBERRY), the only book of the series out. The model
answered series «Ірій» with `number: null` (the prompt's rule for an input that names a whole
series, `server/services/seriesLookup/prompt.js:18` before this change) and listed #1 «Гряде Велике Полювання»;
the Add a book window showed it among the other books and offered "Add 2 books", one book twice.
The client sends only `title`, `authors` and `googleVolumeId`
(`client/components/add/place-step.tsx:195`), never a subtitle.

## Out of scope

The client (with a `number` it already leaves the picked book out of the other books); sending
the subtitle from the client; author names spelt differently.

## Scale assumptions

As in [series-lookup.md](series-lookup.md).

## Approach

**Prompt.** The input is one of the series' books when its title, subtitle or ISBN matches that
book's edition, "Series. Book I. Title" included: give its number and list it once. An input
that is the series name, in a series with one book out, is that book.

**Server.** `services/seriesLookup/pickedBook.js` runs in the service on a fresh model answer
with a series and no number, before it is stored (so `titleNumbers` keeps the number for later
cache hits):

1. a listed book whose title, compared without case and punctuation and on word boundaries, is
   inside the input title plus subtitle — when exactly one does;
2. otherwise, when the input title is the series name and exactly one listed book is out
   anywhere, that book.

Two candidates or none: no number. The eval script applies the same step.

## Trade-offs accepted

- Rule 2 guesses: a reader who types a series name with one book out gets that book. With one
  book out there is nothing else to own.
- Rule 1 uses the subtitle only when a caller sends one; today's client does not.
- A model that spells the series differently from the input (Russian «Ирій» for Ukrainian
  «Ірій», seen once in the eval) defeats rule 2; letters are not folded across alphabets.
- Answers already cached keep their missing number until they expire.

## Cost

One module of about 40 lines, two lines in the service and eval, one prompt rule, seven tests.

## Open questions

- Should the client send Google's subtitle, so rule 1 helps books picked from search?
