# Design: larger covers and a cover lightbox

## Problem

Outside the library shelves covers are 40–96 px wide (`BookCover` `SIZES`,
`client/components/book-cover.tsx:8`), too small to recognise a book, and the panel cannot
enlarge its cover. The author chose both options of the 2026-12-04 mock-up.

## Out of scope

- Library shelves, Home "reading now", the month popover, the last-added grid.
- Image quality: `cover-quality` (`fife=w400-h600`, falling back to `zoom=1`). This branch
  rebases on it.

## Scale assumptions

Tens of rows a screen, one lightbox at a time.

## Approach

**Sizes**, CSS px wide, 2:3, at 1440 / 375:

| Where                    | Today       | New       | file:line                                                       |
| ------------------------ | ----------- | --------- | --------------------------------------------------------------- |
| Panel header             | 96 / 72     | 144 / 104 | `client/components/book-panel.tsx:146`                          |
| Series rows, gap rows    | 76 / 72     | 104 / 80  | `client/components/series-books.tsx:16`, `:48`                  |
| Wishlist                 | 64          | 88 / 72   | `client/components/wishlist-row.tsx:27`, `:29`                  |
| Add: search results      | 40          | 64 / 56   | `client/components/add/search-step.tsx:31`                      |
| Add: picked book         | 64          | 88 / 72   | `client/components/add/pick.tsx:105`, `:107`                    |
| Add: series books, slots | 40          | 56 / 48   | `add/place-step.tsx:429`, `:432`; `add/slot-list.tsx:53`, `:56` |
| Cover picker             | 64, link 48 | 80        | `client/components/book-cover-picker.tsx:120`, `:219`, `:429`   |
| Home "very much"         | 40          | 56        | `client/components/dashboard/lists.tsx:101`                     |

Widths live on the caller's grid column or wrapper, which `BookCover` fills; `SIZES` goes. Row
covers of 40–64 px take `small`: Google's 128 px image and no placeholder title.

**Lightbox.** The panel cover becomes a button only when `BookCover` reports through
`onLargeCover` that its large image passed and the cover picker is closed; a fallen-back cover
stays a plain image. The button has `aria-label` "Open the cover larger" and the four
interaction states.

`CoverLightbox` portals to `body` at `z-[55]`, between the drawer (`z-50`) and the toast
(`z-[60]`):

- `role="dialog"`, `aria-modal`, `aria-label` = the title; scrim `bg-scrim-strong` (85 %, new
  token: 50 % left the panel showing); the image `min(70dvh, (100vw − 32px) × 1.5)` high,
  `alt` = the title; a round ✕ labelled "Close".
- The `fife=w800-h1200` image lies over the loaded `w400` one; an error keeps the smaller.
- Motion through `useExit`: scrim `animate-fade-in`/`fade-out`, image
  `animate-pop-in`/`pop-out`. Reduced motion is the base rule's.
- Focus moves to ✕, and Tab stays there; closing returns it to the cover button.
- Closes on ✕, Esc and a click anywhere, the image included: on a phone the scrim is a thin
  strip. Esc is caught in the capture phase with
  `preventDefault` and `stopPropagation`, as in `confirm-dialog.tsx`, so the drawer sees
  `defaultPrevented` and the panel stays.
- It closes with its own `leave`, never `useOverlayClose`, which inside the drawer is the
  panel's close.

## Trade-offs accepted

- **Format badge at 80 px on 375.** A series cover carries `#N` left and the badge right; at
  80 they crowd. The series row hides the badge below `md`
  (`max-md:[&_[role=img]]:hidden`); the format is in the meta line. A container rule at 88 px
  would also hide it on Home "reading now" (84 px).
- **Series rows on 375** keep their 169 px text column by trading the 16 px gap for 12: titles
  wrap to two lines as today, and "Прочитано · Электронная" takes two lines as today. At 84 or
  88 px titles reach three lines.
- A 300 px library scan and a pasted link get no lightbox.

## Cost

One component and its test, layout classes on eight callers, about 150 lines;
`docs/features/books.md` and `interaction-states.md`. No server change.

## Open questions

None.
