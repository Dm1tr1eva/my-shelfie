# Design: changing the cover in the book panel

## Problem

"Change cover" mixes three ways in one card (`client/components/book-cover-picker.tsx`): a Google
cover saves on click, "Use" never checks that a link is an image, and the current cover is
hidden. The v3 addition (`design-v3/cover-picker.md`) asks for tabs, a live preview and Save.

**Revised 2026-12-04 by the author, over the handoff:** Cancel and Save were a step too many;
saving on click was better. The handoff's Cancel · Save and live preview are dropped.

## Out of scope

- Uploads; covers outside the book panel; the server's `coverUrl` rule (its own design,
  `cover-url-validation.md`).
- Changing `BookCover` (a parallel branch edits it).

## Scale assumptions

One card, one Google search per opening, a handful of covers. A save takes a few hundred ms.

## Approach

Undo instead of confirmation: a choice saves at once through the autosave, not optimistically,
with the Saved / Undo toast. The header shows the saved cover.

- **Tabs** Google Books · From a link · No cover (`tablist`), opened on the current cover's
  tab, a link filled in and checked.
- **Google Books:** "N covers found", 64 px thumbnails as toggle buttons (`aria-pressed`) of
  results that are this book, else of every result with a note (`coverChoices`). A click saves that cover; the ring and check
  sit on the cover being saved, then on the saved one.
- **From a link:** no button. Paste, leaving the field and Enter load the address as a 48 px
  `<img>`: `load` → "Image loaded" and the cover is saved; `error` → "Could not open an image at
  this link", nothing is saved. Enter on a loaded link that is not the cover (after Undo) saves
  it again.
- **No cover:** a 64 px plain cover, one line and "Use a plain cover", which saves `null`. It is
  `aria-disabled` while the cover is already plain.
- **A choice equal to the saved cover saves nothing.**
- **While a cover saves, nothing else can be chosen**: thumbnails and the plain button are
  `aria-disabled`, the link field is read-only; tabs still switch. Waiting lost: a queued save
  takes its Undo value before the first lands, so Undo would skip a cover.
- **A failed save** shows the error toast with Retry; the ring goes back to the saved cover.
- **The card stays open** after a choice, so another cover can be tried. **Done** closes it, as
  does Escape; neither undoes anything. Done, not ✕: the panel's own ✕ is just above, and a
  second one would read as closing the panel or discarding; Done sits where Save was. Escape
  keeps its current rules (focus in the card or nowhere, no dialog above), so the panel stays.
  The focus returns to "Change cover".
- **Motion:** `animate-fade-in` / `-out` through `useExit`; the card is not an overlay.
- **375:** unchanged: thumbnails wrap, short tab labels below a 22rem container.

## Trade-offs accepted

- **Trying covers costs a save each**, and each replaces the Undo toast; Undo goes back one step.
- **A link that finishes loading while another cover saves** (the tab switched within that
  moment) shows "Image loaded" without saving; Enter saves it.
- Unchanged: Escape with the focus on another field closes the panel; a link that loads as an
  image is trusted.

## Cost

`book-cover-picker.tsx` (smaller: no choice state, no Cancel), `book-panel.tsx` (no preview),
messages, tests. No dependency.

## Open questions

None. Answered by the author on 2026-12-04: no "Cover is changing" line; short labels in every
language; the placeholder as on the shelf; no confirmation step.
