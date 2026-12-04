# Design: wishlist sections as tabs, and landing in the right one after adding

## Problem

`/wishlist` draws its three groups one under another (`client/components/wishlist.tsx`, the
`groups.map` at the end), so a long "Continue a series" pushes the other two out of reach. After
adding wanted books the window goes to `/series/<id>` or `/wishlist`
(`client/components/add/add-book-modal.tsx`, `commit`), not to the section the book is in.

## Out of scope

A shared tabs component (the cover picker's tabs are not on `main` yet); highlighting or
scrolling to the row just added; the server; the Add window's steps (`place-step.tsx`).

## Scale assumptions

Hundreds of rows at most, one reader, one request for the whole wishlist.

## Approach

**Tabs.** A tablist above the rows, styled and keyed like the cover picker's: a full-width
segmented pill, the selected tab navy with `page` text, ←/→ wrapping, Home/End, roving
`tabIndex`, `aria-controls` to one `tabpanel`. Each tab carries its count. Below a container
width of 40rem a tab shows its short label ("Continue", "New", "Standalone"), with the full
label kept for screen readers. The panel fades in with `animate-fade-in` when the tab changes.
The group heading becomes the tab; the group's empty line stays inside its panel.

**Address.** `?section=continue|new|standalone`. A tab click pushes a history entry, so Back and
Forward move between tabs; the tab is read from the address, not kept in state. Without a valid
`section` the first tab with rows is shown, `continue` when all are empty. Search and filter
changes keep replacing the entry as before, and now keep `section`: `useAddressParams` rewrites
only the parameters it owns. An empty wishlist keeps its single empty state, without tabs.

**Search and filters** stay one toolbar above the tabs and narrow all three sections at once:
the counts on the tabs become the matching counts, and the panel's "Show N results" counts all
sections. A section with no match while others have some says so ("Nothing here matches, look
in the other sections"); nothing anywhere keeps "No books match". The tab does not switch by
itself, so the counts on the tabs are the guide.

**After adding.** When every added book is Want, the window asks the server where the row
landed: it fetches `GET /api/wishlist` into the cache (`mutate` with the request, no second
revalidation) and finds the series or book by id. The group comes from the server's own rules
instead of a client copy of them (`docs/features/wishlist.md`, Invariants), and the page then
draws from that cache at once. It goes to `/wishlist?section=<found>`; if the row is in no group,
plain `/wishlist`, as after a failed read. With any Have, the destination stays `/series/<id>` or `/library`. Undo
returns from the wishlist as it does from the other destinations, comparing paths only.
Superseded 2026-12-04 by the author: a series always opens its page and a wanted standalone book
opens Standalone books, with no request; see "After adding" in
[../features/add-book.md](../features/add-book.md).

## Trade-offs accepted

- One more request after adding wanted books (~0.3 s on Render) before the window leaves.
  Recomputing the group on the client would save it and fork the rules.
- The default tab can change between visits as sections fill and empty; a link with `section`
  does not.
- Search does not jump to a chosen section's neighbour with matches.
- Back restores the tab, not an earlier search: search keeps replacing the entry.
- At 320 px the short labels with counts fill the row; no scrolling tablist.

## Cost

Client only: the wishlist page, `useAddressParams`, one helper in `lib/wishlist.ts`, the
window's destination, i18n in three languages, tests; ~300 lines. No dependency.

## Open questions

- Once `cover-picker` is on `main`, the two tablists become one component.
