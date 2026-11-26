"use client";

import { useCallback } from "react";
import useSWR, { useSWRConfig } from "swr";
import { apiFetch } from "./api";
import { useAuth } from "./auth-context";
import { isLibraryKey, useCachedBooks, type Book, type Genre } from "./books";
import {
  SERIES_STATUS_LABELS,
  type AgeRating,
  type DesireLevel,
  type ExpectedSource,
  type SeriesStatus,
} from "./catalogue-constants";

export { SERIES_STATUS_LABELS };
export type { SeriesStatus };

export const SERIES_STATUSES = Object.keys(SERIES_STATUS_LABELS) as SeriesStatus[];

export const SERIES_STATUS_OPTIONS = SERIES_STATUSES.map((value) => ({
  value,
  label: SERIES_STATUS_LABELS[value],
}));

export const SERIES_STATE_CHOICES: { value: SeriesStatus; label: string }[] = [
  { value: "ongoing", label: "Still coming out" },
  { value: "readable", label: "Still coming out, but readable now" },
  { value: "complete", label: "Finished" },
  { value: "unknown", label: "Don't know" },
];

export type ExpectedBook = { number: number; expectedYear?: number; source: ExpectedSource };

export type Series = {
  id: string;
  title: string;
  status: SeriesStatus;
  ownedCount: number;
  wantedCount: number;
  createdAt: string;
  updatedAt: string;
  author?: string;
  note?: string;
  totalBooks?: number;
  genres: Genre[];
  tropes: string[];
  annotation?: string;
  ageRating: AgeRating;
  desire: DesireLevel;
  expected: ExpectedBook[];
};

export type NewSeries = {
  title: string;
  author?: string;
  status?: SeriesStatus;
  note?: string;
  totalBooks?: number;
  genres?: Genre[];
  tropes?: string[];
  annotation?: string;
  expected?: ExpectedBook[];
};

export type SeriesChanges = Partial<{
  title: string;
  author: string | null;
  status: SeriesStatus;
  note: string | null;
  totalBooks: number | null;
  genres: Genre[];
  tropes: string[];
  annotation: string | null;
  ageRating: AgeRating;
  desire: DesireLevel;
  expected: ExpectedBook[];
}>;

export function useSeriesList() {
  const { status: authStatus } = useAuth();

  const { data, error, isLoading, mutate } = useSWR<{ series: Series[] }>(
    authStatus === "authenticated" ? SERIES_LIST_KEY : null,
    (path: string) => apiFetch<{ series: Series[] }>(path),
  );

  return { series: data?.series ?? [], isLoading, error, reload: () => mutate() };
}

const SERIES_LIST_KEY = "/api/series";

function byNumberThenAge(a: Book, b: Book) {
  const aNumber = a.seriesNumber ?? Infinity;
  const bNumber = b.seriesNumber ?? Infinity;
  if (aNumber !== bNumber) return aNumber - bNumber;
  return Date.parse(a.createdAt) - Date.parse(b.createdAt);
}

export function useCachedSeriesList(): Series[] | undefined {
  const { cache } = useSWRConfig();
  return (cache.get(SERIES_LIST_KEY)?.data as { series: Series[] } | undefined)?.series;
}

function useCachedSeries(id: string) {
  const books = useCachedBooks();
  const series = useCachedSeriesList()?.find((item) => item.id === id);
  if (!series || !books) return undefined;
  return { series, books: books.filter((book) => book.seriesId === id).sort(byNumberThenAge) };
}

export function useSeries(id: string) {
  const { status: authStatus } = useAuth();
  const cached = useCachedSeries(id);

  const { data, error, isLoading, mutate } = useSWR<{ series: Series; books: Book[] }>(
    authStatus === "authenticated" ? `/api/series/${id}` : null,
    (path: string) => apiFetch<{ series: Series; books: Book[] }>(path),
    { fallbackData: cached },
  );

  return {
    series: data?.series,
    books: data?.books ?? [],
    isLoading,
    error,
    reload: () => mutate(),
  };
}

export function useSeriesActions() {
  const { mutate } = useSWRConfig();

  const createSeries = useCallback(
    async (series: NewSeries) => {
      const created = await apiFetch<Series>("/api/series", {
        method: "POST",
        body: JSON.stringify(series),
      });
      await mutate(isLibraryKey);
      return created;
    },
    [mutate],
  );

  const updateSeries = useCallback(
    async (id: string, changes: SeriesChanges) => {
      const updated = await apiFetch<Series>(`/api/series/${id}`, {
        method: "PATCH",
        body: JSON.stringify(changes),
      });
      await mutate(isLibraryKey);
      return updated;
    },
    [mutate],
  );

  const deleteSeries = useCallback(
    async (id: string) => {
      await apiFetch<void>(`/api/series/${id}`, { method: "DELETE" });
      await mutate((key) => isLibraryKey(key) && key !== `/api/series/${id}`);
    },
    [mutate],
  );

  return { createSeries, updateSeries, deleteSeries };
}
