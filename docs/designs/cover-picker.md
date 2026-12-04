# Design: changing the cover in the book panel

## Problem

"Change cover" mixes three ways in one card (`client/components/book-cover-picker.tsx`): a Google
cover saves on click, "Use" never checks that a link is an image, and the current cover is
hidden. The v3 addition (`design-v3/cover-picker.md`) asks for tabs, a live preview and Save.

## Out of scope

- Uploads; covers outside the book panel; the server, which takes any string for `coverUrl`:
  only the client checks `isHttpUrl`, a server check is its own task.
- Changing `BookCover` (a parallel branch edits it).

## Scale assumptions

One card, one Google search per opening, a handful of covers.

## Approach

`CoverPicker` keeps a local choice; nothing is sent until Save.

- **Tabs** Google Books · From a link · No cover, a real `tablist` (arrows, Home, End). It opens
  on the current cover's tab: none → No cover, a `books.google.*` host → Google Books, else From
  a link, filled in and checked.
- **The header shows what Save writes**: the open tab's choice, or the current cover until that
  tab has one. `TitleBlock` owns the preview and hands it to `BookCover` as `url`.
- **Google Books:** "N covers found", 64 px thumbnails as toggle buttons (`aria-pressed`), the
  chosen one ringed in navy with a check badge; the current cover is in the row, chosen.
  "Powered by Google" and the searching, failed and none texts stay.
- **From a link:** no "Use". Paste, leaving the field and Enter check the address with a 48 px
  `<img>`: `load` → "Image loaded" and the header follows; `error` → "Could not open an image at
  this link", the previous cover stays. Non-`http(s)` text says "Start the link with https://".
  Save is disabled while the image loads, failed or the text is not an address.
- **No cover:** a 64 px plain cover and "A plain cover with the book title".
- **Save** sends `{ coverUrl }` (`null` for No cover) through the panel's autosave, not
  optimistically, and awaits it; only on success the card fades out and the Saved / Undo toast
  shows. A failure keeps the card, with the error toast and Retry. A choice equal to the current
  cover closes without a request.
- **Cancel and Escape** drop the choice and fade the card out; the focus returns to "Change
  cover". Escape is taken on `document` in the capture phase, as the genre list does, when the
  focus is in the card or nowhere (Safari does not focus a clicked button) and no dialog is open
  over the panel, so the panel stays.
- **Motion:** `animate-fade-in` / `-out` through `useExit`; the card is not an overlay, so no
  `useOverlayClose`.
- **375:** the same card in the sheet; thumbnails wrap; tabs stay one row. Below a 22rem
  container the tabs show short labels («Google · Ссылка · Без обложки»); the accessible name
  stays full.

Saving on every click, as today, lost: it spends an Undo toast on every look at a cover.

## Trade-offs accepted

- **Closing the panel with the card open drops the choice**; the rest of the panel is still saved
  by its `beforeClose`.
- **Escape with the focus on another field closes the panel**, as with rename.
- **A link that loads as an image is trusted**: no size or type check.

## Cost

`book-cover-picker.tsx` rewritten (~400 lines), `book-panel.tsx`, messages, tests. No
dependency.

## Open questions

None. Answered by the author on 2026-12-04: no "Cover is changing" line; short labels in every
language; the placeholder as on the shelf; an unsaved choice is dropped.
