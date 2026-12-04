# Design: sharper covers from Google Books

## Problem

Search keeps `imageLinks.thumbnail` (`server/services/googleBooksService.js:23`), a `zoom=1`
image 128 px wide; `BookCover` only drops `edge=curl` (`client/components/book-cover.tsx:30`).
The covers planned next are 88 (wishlist), 104 (series), 144 (panel) and up to about 180 CSS px
(shelf tiles), 176–360 px at 2×, plus a lightbox. All are drawn from 128.

Measured on 2026-12-04: 16 books (Тёмная империя, Темные руны, Жадан, Маас, Бардуго, Weir,
Yarros), then 130 search results:

| URL | Size | Right image |
|---|---|---|
| `zoom=1` (today) | 128 wide | the reference |
| `zoom=2` / `3` / `0` | 300 / 575 / up to 2480 wide | 14/16: Тёмная империя #1–2 give the title page |
| `volumes/{id}` `small`…`extraLarge` | as `zoom` | the same title page |
| `zoom=1&fife=w400` | 400 wide for 88, 300 for 42 | 124/130; six of the 42 are a scan's contents or title page |
| `fife=w400-h600`, `w800-h1200` | fill the box (422×600, 845×1200); scans 300 wide | as `w400` |

The median image grows from 10 to 38 KB, 151 to 228 ms. Every wrong page came back 300 px wide
(library scans), whatever was asked. Google's "image not available" is a 128×170 PNG of 1269
bytes at `zoom=1`, unchanged by `fife`; no volume with a thumbnail returned it.

## Out of scope

Other pasted links (only `books.google.*` `/books/content` and `/books/publisher/content`
change: 1229 search thumbnails all used the first, the second serves the same images); `sm`
(40 CSS px: 128 is over 3×); the lightbox and the new sizes (their own branch); storing images.

## Scale assumptions

Hundreds of covers a shelf, lazy-loaded.

## Approach

**Client, in `BookCover`, for every size but `sm`.** A Google cover URL loses `edge` and gets
`fife=w400-h600`, which covers 360 px at 2×. The image stays hidden, as `reveal` already does,
until it loads, fading in with the default duration token (instant under reduced motion); an
image loaded before hydration is settled on mount. If both `naturalWidth` < 400 and
`naturalHeight` < 600, it is a scan that may show another page: the plain `zoom=1` URL
replaces it. An error falls back the same way.

A cover that passed carries `data-large-cover`. The lightbox (its own branch) uses
`fife=w800-h1200` and is offered only for such a cover, so the wrong pages never reach it; a
cover that fell back to 128 is not a button.

The server lost: the check needs the loaded image, and saved books a migration. `volumes/{id}`
lost: a quota request per book, and the same wrong pages as `zoom`.

**Terms.** The Branding Guidelines say "You must not alter results or content made available
through the Google Books API Family", and the APIs Terms forbid modified or derivative content.
Neither mentions URL parameters, and Google documents the `imageLinks` sizes, not `fife`.
Our reading, not Google's word, accepted by the author: asking Google's own URL for a size
does not alter the content, and we keep no copies (APIs Terms 5(e)). If `fife` goes, the
fallback shows today's thumbnail.

## Trade-offs accepted

- 36 correct 300-px scans stay at 128: telling them from a wrong page needs pixels, not size.
- About 30 KB more per cover, lazily loaded; a scan costs two requests.
- Google's "image not available" is not detected: no volume with a thumbnail returned it.

## Cost

`client/components/book-cover.tsx` (about 30 lines), its test, `docs/features/books.md`. No
server change. The cover-sizes branch also edits `book-cover.tsx`, so one rebases on the other.

## Open questions

None left: the terms, Google's placeholder and the lightbox are answered above.
