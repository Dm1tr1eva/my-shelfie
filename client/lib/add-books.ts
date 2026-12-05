"use client";

import { useCallback } from "react";
import { useSWRConfig } from "swr";
import { apiFetch } from "./api";
import { bookKey, isLibraryKey, type Book, type NewBook } from "./books";
import { withExpected } from "./series-lookup";
import { seriesTitles, type SeriesBookTitle } from "./series-title";
import type { ExpectedBook, NewSeries, Series } from "./series";

export type SeriesTarget =
  | { kind: "none" }
  | { kind: "existing"; series: Series; addExpected: ExpectedBook[] }
  | { kind: "new"; data: NewSeries };

export type PlannedBook = NewBook & SeriesBookTitle;

export type AddPlan = { target: SeriesTarget; books: PlannedBook[] };

export type Added = {
  bookIds: string[];
  seriesId?: string;
  seriesTitle?: string;
  createdSeriesId?: string;
  expectedBefore?: { seriesId: string; expected: ExpectedBook[] };
};

export class AddFailed extends Error {
  constructor(
    readonly reason: unknown,
    readonly leftover: Added | null,
  ) {
    super("Adding the books failed");
  }
}

function newBookOf(planned: PlannedBook): NewBook {
  const book: PlannedBook = { ...planned };
  delete book.typedTitle;
  delete book.subtitle;
  return book;
}

function seriesPath(id: string) {
  return `/api/series/${id}`;
}

async function removeAdded(added: Added) {
  while (added.bookIds.length > 0) {
    await apiFetch<void>(bookKey(added.bookIds[0]), { method: "DELETE" });
    added.bookIds.shift();
  }
  if (added.createdSeriesId) {
    await apiFetch<void>(seriesPath(added.createdSeriesId), { method: "DELETE" });
    added.createdSeriesId = undefined;
  }
  if (added.expectedBefore) {
    await apiFetch<Series>(seriesPath(added.expectedBefore.seriesId), {
      method: "PATCH",
      body: JSON.stringify({ expected: added.expectedBefore.expected }),
    });
    added.expectedBefore = undefined;
  }
}

export function useAddBooks() {
  const { mutate } = useSWRConfig();

  const save = useCallback(
    async ({ target, books }: AddPlan): Promise<Added> => {
      const added: Added = { bookIds: [] };

      try {
        if (target.kind === "new") {
          const created = await apiFetch<Series>("/api/series", {
            method: "POST",
            body: JSON.stringify(target.data),
          });
          added.createdSeriesId = created.id;
          added.seriesId = created.id;
          added.seriesTitle = created.title;
        }

        if (target.kind === "existing") {
          added.seriesId = target.series.id;
          added.seriesTitle = target.series.title;
          const expected = withExpected(target.series.expected, target.addExpected);
          if (expected) {
            await apiFetch<Series>(seriesPath(target.series.id), {
              method: "PATCH",
              body: JSON.stringify({ expected }),
            });
            added.expectedBefore = {
              seriesId: target.series.id,
              expected: target.series.expected,
            };
          }
        }

        const titles = added.seriesId ? seriesTitles(books, added.seriesTitle ?? "") : [];
        for (const [index, book] of books.map(newBookOf).entries()) {
          const created = await apiFetch<Book>("/api/books", {
            method: "POST",
            body: JSON.stringify(
              added.seriesId
                ? { ...book, title: titles[index], seriesId: added.seriesId }
                : { ...book, seriesNumber: undefined },
            ),
          });
          added.bookIds.push(created.id);
        }
      } catch (err) {
        let leftover: Added | null = null;
        try {
          await removeAdded(added);
        } catch {
          leftover = added;
        }
        await mutate(isLibraryKey);
        throw new AddFailed(err, leftover);
      }

      await mutate(isLibraryKey);
      return added;
    },
    [mutate],
  );

  const undo = useCallback(
    async (added: Added) => {
      const deleted = added.createdSeriesId && seriesPath(added.createdSeriesId);
      try {
        await removeAdded(added);
      } finally {
        await mutate((key) => isLibraryKey(key) && key !== deleted);
      }
    },
    [mutate],
  );

  return { save, undo };
}
