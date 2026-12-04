# Design: a sticky header and top-anchored windows

## Problem

The top bar scrolls away: `AppNav` (`client/components/app-nav.tsx:21`), `MobileHeader`
(`mobile-header.tsx:15`) and `PublicHeader` (`public-header.tsx:12`) are plain blocks. The
author also asked for windows whose height changes, above all Add a book, to stay at the top.

Measured on `main` (1440 × 900, 768 × 1024, 375 × 812, typing a search and clearing it): the Add
a book window already keeps its top (72px, 82px, 0) and only its bottom edge moves
(`drawer.tsx:116`). The jump does not reproduce; this work keeps the anchor and guards it.

## Out of scope

- Hiding the header on scroll down: the author asked for it to stay.
- The book panel, the filter panel and every bottom sheet on a phone: they keep their shape.
- What the Add a book window shows; only where it stands.

## Scale assumptions

Three headers, one page with anchors (privacy), no `scrollIntoView` or `scrollTo` in the client.
Page layers use z-10 to z-30; overlays z-50 to z-70.

## Approach

**One height token.** `--spacing-header` in `@theme` is 3.5rem (56px) and becomes 4.25rem
(68px) from 768px, the heights the headers already have; they take `h-header`.

**The headers stick.** Each takes `sticky top-0 z-40`: above the page's own popovers, lists and
the tab bar (z-30 and below), under overlays (z-50 and up), which dim it with their scrim.
`sticky`, not `fixed`: no spacer.

**Nothing ends under the header.** Focusable elements and anchor targets inside `main` and
`footer` get `scroll-margin-top: calc(var(--spacing-header) + 1rem)`, so a focused element, a
section title or the `main h1` a closing drawer focuses stops a rem below the bar. Not
`scroll-padding-top` on `html`: Next 16 reads it on every navigation
(`layout-router.js`, `getScrollTargetState`) and takes a target whose top is above it as out of
view, so an overlay at `top: 0` scrolled the page under it to the top. Not `scroll={false}` on the
links that open overlays either: tiles, gaps and two add buttons today, and the next one forgotten
brings the jump back. Overlays are outside `main` and keep no margin in their own scroll areas.
The privacy page's sticky contents move from `lg:top-6` to 1.5rem under the header.

**Windows stay at the top.** The centred `Drawer` (Add a book) keeps its top from 768px and
grows down to `100dvh - 7rem`, scrolling inside past that; its top becomes
`min(header + 1rem, 8dvh)` instead of a literal — 84px, as in `add-search-1440`, over the dimmed
header. On a phone it stays a full-height sheet with the search field at the top, clear of the
iOS keyboard. Animations do not change.

**Confirmations stay** 18dvh from the top (`confirm-dialog.tsx:89`). Material and Apple centre
alerts; ours never change height, so never jump.

## Trade-offs accepted

- **A popover open on the page slides under the header when the page scrolls.** It closes on
  the next click outside.
- **56px of a phone's height is always taken.** The back link and the account live there.
- **On a screen under 850px high the window overlaps the dimmed header** (8dvh < 68px). The
  header is unusable while a window is open anyway.
- **The iOS keyboard is not checked on a real iPhone.**
- **The scroll position under an opening overlay is checked only live.** jsdom has no layout, so
  the test keeps `scroll-padding-top` out of `globals.css` instead.

## Cost

Tests only as new files; about 30 lines across `globals.css`, three headers, `drawer.tsx` and
`privacy-content.tsx`. No dependencies.

## Open questions

- If the author still sees the window move: which screen and width? Only its bottom edge moves.
