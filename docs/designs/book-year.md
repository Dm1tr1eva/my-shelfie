# Design: a book's year

## Problem

The Add a book window shows the picked result's year ("Sarah J. Maas · 2023",
`client/components/add/pick.tsx:102`), but `newBookFrom` (`pick.tsx:32`) does not send it and
`Book` has no field for it (`server/models/book.js`), so the year is lost on adding. The author
wants it under the author in the book panel.

## Out of scope

- **Fetching a year for older books** by `googleVolumeId`: a new by-id endpoint and a quota call
  per press. Old books stay without a year; it can be typed in.
- **`expectedYear` as a year.** The series lookup's expected year is when a book may come out,
  not when an edition did; a wanted book without a Google result gets no year.
- The year anywhere but the panel: tiles, rows, sorting, filters.

## Scale assumptions

One optional number per book; hundreds of books per user. No migration: an absent `year` is
"unknown", which is what every stored book is.

## Approach

**Server.** `year` on `Book`: a whole number from `YEAR_MIN` 1000 to `YEAR_MAX` 2100
(`constants/library.js`), optional. The strict create and patch schemas take
`z.number().int().min(YEAR_MIN).max(YEAR_MAX)`; patch also takes `null`, which clears it
(`CLEARABLE_FIELDS`). The DTO returns it when set (`OPTIONAL_FIELDS`). The search already maps
`publishedDate` to a four-digit `year`; it now leaves out a year outside the range, so a "0000"
date cannot make adding a book fail with `400`.

Storing it is allowed by the terms in the same way as title and author: it is the user's own
entry, pre-filled from Google and editable (ROADMAP, stage 7).

**Add a book.** `newBookFrom` sends `year` with the picked result. Other books of the series
that the window adds take the year of the Google result whose cover they take
(`matchCover` returns it beside `coverUrl` and `volumeId`): the same book by the same rule, so
the same trust. A book with no matched result gets none.

**Panel.** Under the title: "Sarah J. Maas · 2023", the separator and form of the Add window;
the author alone when there is no year. The year is edited where it is shown: the pencil turns
title and author into fields today, and now also a narrow "Year" field beside the author
(`inputmode="numeric"`, four characters). It behaves like the other two: Enter or leaving
the fields saves, without the optimistic write, with Undo; an unchanged value sends nothing;
Escape restores. Unlike the title, an empty year is valid and sends `null`. Text that is not a
whole number from 1000 to 2100 is not saved: the old value comes back with "A year from 1000 to
2100" under the field, the title's pattern.

A property row beside Format and Pages lost: the year is read in the header, so it is edited
there.

## Trade-offs accepted

- **The year is the edition's, not the first publication's.** Google dates the volume found; a
  2023 translation of a 1997 novel shows 2023. The field is editable.
- **Books older than 1000** cannot hold a year. A personal shelf of editions does not need one.
- **A year typed beyond the current one is allowed** up to 2100, for a pre-order.

## Cost

Server: model, schema, DTO, constant, a range check in `googleBooksService.js`; integration
tests for create, patch, `null`, the bounds and an unknown field. Client: `Book` / `NewBook`
types, `newBookFrom`, `matchCover`, the place step, `TitleBlock`, three message files, tests.
Docs: `books.md`, `add-book.md`, ROADMAP. No dependency. Roughly 250 lines.

## Open questions

- Should the year show on tiles and rows too? Decided 2026-12-04: no, the panel only.
