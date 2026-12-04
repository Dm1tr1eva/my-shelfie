# Design: a sticky header and top-anchored windows

## Problem

The top bar scrolls away: `AppNav` (`client/components/app-nav.tsx:21`), `MobileHeader`
(`mobile-header.tsx:15`) and `PublicHeader` (`public-header.tsx:12`) are plain blocks, so on a
long library Wishlist, Add a book and the account are a scroll back up. The author also asked
for windows whose height changes, above all Add a book, to stay anchored to the top.

Measured on `main` (1440 × 900, 768 × 1024, 375 × 812, typing a search and clearing it): the Add
a book window already keeps its top (72px, 82px, 0) and only its bottom edge moves
(`drawer.tsx:116`). The jump does not reproduce; this work keeps the anchor and guards it.

## Out of scope

- Hiding the header on scroll down: the author asked for it to stay.
- The book panel, the filter panel and every bottom sheet on a phone: they keep their shape.
- What the Add a book window shows; only where it stands.

## Scale assumptions

Three headers, one privacy page with in-page anchors, no `scrollIntoView` or `scrollTo` in the
client (`grep`). Page-level layers use z-10 to z-30; overlays z-50 to z-70.

## Approach

**One height token.** `--spacing-header` in `@theme` is 3.5rem (56px) and becomes 4.25rem
(68px) from 768px, the heights all three headers already have. The headers take `h-header`, so
their height and everything that clears them come from one value.

**The headers stick.** Each takes `sticky top-0 z-40`: above the page's own popovers, lists and
the tab bar (z-30 and below), under overlays (z-50 and up), which dim it with their scrim.
`sticky` rather than `fixed`: no spacer, and the page keeps its flow.

**Nothing ends under the header.** `html` gets `scroll-padding-top: calc(var(--spacing-header)
+ 1rem)`. Focus scrolling, `#anchor` links, Next's scroll on navigation and the focus that
returns to `main h1` after a drawer closes all honour it, so a focused element or a section title
stops a rem below the bar. The privacy page's sticky contents move from `lg:top-6` to the same
offset under the header.

**Windows stay at the top.** The centred `Drawer` (Add a book) keeps its top from 768px and
grows down to `100dvh - 7rem`, scrolling inside past that; its top becomes
`min(header + 1rem, 8dvh)` instead of a literal — 84px, as in `add-search-1440`, over the dimmed
header. On a phone it stays a full-height sheet with the search field at the top, which the iOS
keyboard (it covers the bottom) leaves visible. Animations and tokens do not change.

**Confirmations stay where they are** (`confirm-dialog.tsx:89`, 18dvh from the top). Material
and Apple centre alerts; ours are already near the top, never change height, so never jump, and
moving them would be taste.

## Trade-offs accepted

- **A popover open on the page slides under the header when the page scrolls.** It closes on
  the next click outside; following its anchor needs positioning code for a rare case.
- **56px of a phone's height is always taken.** The back link and the account live there.
- **On a screen under 850px high the window overlaps the dimmed header** (8dvh < 68px). The
  header is unusable while a window is open anyway.
- **The iOS keyboard is not checked on a real iPhone.**

## Cost

Tests only as new files; about 30 lines across `globals.css`, three headers, `drawer.tsx` and
`privacy-content.tsx`. No dependencies.

## Open questions

- If the author still sees the window move, which screen and which width: the top edge stays
  put on `main`, only the bottom edge follows the results.
