"use client";

import { useCallback } from "react";
import useSWR, { useSWRConfig } from "swr";
import { apiFetch } from "./api";
import { useAuth } from "./auth-context";
import {
  LINK_KINDS,
  LINK_LANGUAGES,
  OWNERSHIP_LABELS,
  type AgeRating,
  type DesireLevel,
  type Format,
  type LinkKind,
  type LinkLanguage,
  type Ownership,
  type Recommend,
} from "./catalogue-constants";
import type { Domain } from "./i18n/domain";

export { LINK_KINDS, LINK_LANGUAGES, OWNERSHIP_LABELS };
export type { AgeRating, DesireLevel, Format, LinkKind, LinkLanguage, Ownership, Recommend };
export type BookStatus = "want" | "reading" | "dropped" | "read";

export const STATUS_LABELS: Record<BookStatus, string> = {
  want: "To read",
  reading: "Reading",
  read: "Read",
  dropped: "Dropped",
};

export const STATUSES = Object.keys(STATUS_LABELS) as BookStatus[];

export const LINK_KIND_OPTIONS = LINK_KINDS.map((kind) => ({
  value: kind.value,
  label: kind.label,
  short: kind.short,
}));

export const LINK_LANGUAGE_OPTIONS = LINK_LANGUAGES.map((language) => ({
  value: language.value,
  label: `${language.badge} · ${language.name}`,
  short: language.badge,
}));

export function linkKindOptions(domain: Domain) {
  return LINK_KINDS.map((kind) => ({
    value: kind.value,
    label: domain.linkKind(kind.value),
    short: domain.linkKindShort(kind.value),
  }));
}

export function linkLanguageOptions(domain: Domain) {
  return LINK_LANGUAGES.map((language) => ({
    value: language.value,
    label: `${language.badge} · ${domain.language(language.value)}`,
    short: language.badge,
  }));
}

export const DEFAULT_GENRES: readonly string[] = [
  "Fantasy",
  "Romantasy",
  "Romance",
  "Science fiction",
  "Mystery & thriller",
  "Horror",
  "Historical fiction",
  "Contemporary fiction",
  "Classics",
  "Young adult",
  "Non-fiction",
  "Poetry",
];

export type Genre = string;

export const MAX_GENRES = 12;
export const MAX_GENRE_LENGTH = 40;
export const YEAR_MIN = 1000;
export const YEAR_MAX = 2100;

export function parseYear(text: string): number | null | undefined {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  if (!/^\d{4}$/.test(trimmed)) return undefined;
  const year = Number(trimmed);
  return year >= YEAR_MIN && year <= YEAR_MAX ? year : undefined;
}

export type ShopLink = { kind: LinkKind; languages: LinkLanguage[]; url: string };

export type Quote = { text: string; page?: number };

export type Book = {
  id: string;
  userId: string;
  title: string;
  author: string;
  status: BookStatus;
  ownership: Ownership;
  format: Format;
  desire: DesireLevel;
  ageRating: AgeRating;
  genres: Genre[];
  tropes: string[];
  moods: string[];
  quotes: Quote[];
  links: ShopLink[];
  createdAt: string;
  updatedAt: string;
  seriesId?: string;
  seriesNumber?: number;
  coverUrl?: string;
  googleVolumeId?: string;
  year?: number;
  description?: string;
  notes?: string;
  annotation?: string;
  rating?: number;
  pages?: number;
  durationMinutes?: number;
  recommend?: Recommend;
  startedAt?: string;
  finishedAt?: string;
};

export type NewBook = {
  title: string;
  author: string;
  ownership?: Ownership;
  format?: Format;
  status?: BookStatus;
  coverUrl?: string;
  googleVolumeId?: string;
  year?: number;
  seriesId?: string;
  seriesNumber?: number;
  genres?: Genre[];
  tropes?: string[];
  links?: ShopLink[];
  notes?: string;
  annotation?: string;
};

export type BookChanges = Partial<{
  title: string;
  author: string;
  status: BookStatus;
  ownership: Ownership;
  format: Format;
  rating: number | null;
  pages: number | null;
  durationMinutes: number | null;
  recommend: Recommend | null;
  moods: string[];
  quotes: Quote[];
  desire: DesireLevel;
  ageRating: AgeRating;
  seriesId: string | null;
  seriesNumber: number | null;
  genres: Genre[];
  tropes: string[];
  links: ShopLink[];
  notes: string | null;
  annotation: string | null;
  coverUrl: string | null;
  year: number | null;
  startedAt: string | null;
  finishedAt: string | null;
}>;

type BooksResponse = {
  books: Book[];
  total: number;
  page: number;
  limit: number;
};

const LIST_LIMIT = 500;
export const BOOK_LIST_KEY = `/api/books?limit=${LIST_LIMIT}`;
const LIBRARY_KEY = /^\/api\/(books|series|wishlist|tropes)(\/|\?|$)/;

export function isLibraryKey(key: unknown) {
  return typeof key === "string" && LIBRARY_KEY.test(key);
}

export function bookKey(id: string) {
  return `/api/books/${id}`;
}

export const REVIEW_PARAM = "review";

export function reviewHref(id: string) {
  return `/books/${id}?${REVIEW_PARAM}`;
}

export function useBooks() {
  const { status: authStatus } = useAuth();

  const { data, error, isLoading, mutate } = useSWR<BooksResponse>(
    authStatus === "authenticated" ? BOOK_LIST_KEY : null,
    (path: string) => apiFetch<BooksResponse>(path),
  );

  return {
    books: data?.books ?? [],
    total: data?.total ?? 0,
    isLoading,
    error,
    reload: () => mutate(),
  };
}

type CacheReader = { get(key: string): { data?: unknown } | undefined };

export function cachedBook(cache: CacheReader, id: string): Book | undefined {
  return (
    (cache.get(bookKey(id))?.data as Book | undefined) ??
    (cache.get(BOOK_LIST_KEY)?.data as BooksResponse | undefined)?.books.find(
      (book) => book.id === id,
    )
  );
}

export function useCachedBooks(): Book[] | undefined {
  const { cache } = useSWRConfig();
  return (cache.get(BOOK_LIST_KEY)?.data as BooksResponse | undefined)?.books;
}

export function useBook(id: string) {
  const { status: authStatus } = useAuth();
  const listed = useCachedBooks()?.find((book) => book.id === id);

  const { data, error, isLoading, mutate } = useSWR<Book>(
    authStatus === "authenticated" ? bookKey(id) : null,
    (path: string) => apiFetch<Book>(path),
    { fallbackData: listed },
  );
  const reload = useCallback(() => mutate(), [mutate]);

  return { book: data, error, isLoading, reload };
}

export function useBookActions() {
  const { mutate } = useSWRConfig();

  const createBook = useCallback(
    async (book: NewBook) => {
      const created = await apiFetch<Book>("/api/books", {
        method: "POST",
        body: JSON.stringify(book),
      });
      await mutate(isLibraryKey);
      return created;
    },
    [mutate],
  );

  const updateBook = useCallback(
    async (id: string, changes: BookChanges) => {
      const updated = await apiFetch<Book>(bookKey(id), {
        method: "PATCH",
        body: JSON.stringify(changes),
      });
      await mutate(bookKey(id), updated, { revalidate: false });
      await mutate((key) => isLibraryKey(key) && key !== bookKey(id));
      return updated;
    },
    [mutate],
  );

  const deleteBook = useCallback(
    async (id: string) => {
      await apiFetch<void>(bookKey(id), { method: "DELETE" });
      await mutate((key) => isLibraryKey(key) && key !== bookKey(id));
    },
    [mutate],
  );

  return { createBook, updateBook, deleteBook };
}
