# Design: sharper covers from Google Books

## Problem

Search keeps `imageLinks.thumbnail` (`server/services/googleBooksService.js:23`), a
`zoom=1` image 128 px wide; `BookCover` only drops `edge=curl`
(`client/components/book-cover.tsx:30`). Shelf tiles, series and the panel draw covers up to
about 180 CSS px, 360 device px on a phone, from 128.

Measured on 2026-12-04: 16 books (Тёмная империя, Темные руны, Жадан, Маас, Бардуго, Weir,
Yarros), then 130 search results:

| URL | Width | Right image |
|---|---|---|
| `zoom=1` (today) | 128 | the reference |
| `zoom=2` / `3` / `0` | 300 / 575 / up to 2480 | 14/16: Тёмная империя #1–2 give the title page |
| `volumes/{id}` `small`…`extraLarge` | same as zoom 2/3/… | the same title page |
| `zoom=1&fife=w400` | 400 for 88, 300 for 42 | 124/130 match `zoom=1`; six of the 42 are a scan's contents or title page |

`fife` scales to the asked width up to 2500 px high; the median image grows from 10 to 38 KB
and from 151 to 228 ms. Every wrong page came back at 300 px (library scans); none at 400.
Google's "image not available" is a 128×170 PNG of 1269 bytes, the same for every volume
without a cover and for a made-up id, and `fife` does not change it; no volume with a
thumbnail returned it.

## Out of scope

Covers pasted as links (only `books.google.*/books/content` URLs change); `sm` and `md` covers
(≤64 CSS px: 128 is already 2×); storing images; another source.

## Scale assumptions

A shelf of a few hundred books, covers lazy-loaded; one user at a time.

## Approach

**Client, in `BookCover`, for `fill` only.** A Google cover URL gets `fife=w400` and loses
`edge`. The image stays hidden, as `reveal` already does, until it loads; if its
`naturalWidth` is under 400 it is swapped for the plain `zoom=1` URL, and an error falls back
the same way.

The server lost: the check needs the loaded image, a fetch per cover there; saved books would
need a migration; stored URLs stay plain `zoom=1`, so the size can change without touching
data. `volumes/{id}` lost: a quota request per picked book, and the same wrong pages as `zoom`.

**Terms.** Covers stay links to Google's own URLs, never copies (Google APIs Terms 5(e): no
"permanent copies"). The Branding Guidelines say "You must not alter results or content made
available through the Google Books API Family", and the APIs Terms forbid content that is
modified or a derivative work. Neither mentions URL parameters or sizes. Our reading: the
pixels are Google's, served by Google at a size it renders itself, as `zoom` and the
`imageLinks` sizes do, and `edge=curl` is already dropped. `fife` is undocumented, so Google may
drop it; the fallback then shows today's thumbnail.

## Trade-offs accepted

- 36 correct 300-px scans stay at 128: telling them from a wrong page needs pixels, not size.
- About 30 KB more per `fill` cover, lazily loaded.
- A scan costs two requests.

## Cost

`client/components/book-cover.tsx` (about 30 lines) and its test; `docs/features/books.md`. No
server change, so no conflict with `add-strip-series-prefix` in `googleBooksService.js`. The
`cover-picker-*` branches do not touch `book-cover.tsx` (`git diff main...<branch>`); the
picker draws `md` covers, which do not change. The recent `reveal` fade becomes the default for
Google covers at `fill`.

## Open questions

- Does the author accept the reading of the terms above, or keep covers as Google returns them?
- Should Google's 128×170 "image not available" show our coloured placeholder instead (same
  load check)?
- `w400` for every `fill`, or `w600` for the panel on wide screens?
