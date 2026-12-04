import { apiFetch } from "./api";
import type { Book } from "./books";
import type { ExpectedBook, Series } from "./series";

export type LookupSeriesStatus = "ongoing" | "complete" | "unknown";
export type LookupConfidence = "high" | "medium" | "low";
export type LookupSource = { url: string; domain: string };

export type LookupEditions = { original: boolean; ru: boolean; uk: boolean };

export type LookupBook = {
  number: number;
  title: string;
  released: boolean;
  published?: LookupEditions;
  expectedYear?: number;
};

export type LookupFoundAs = { title: string; author: string };

export type LookupAge = "12" | "16" | "18";

export type LookupSeries = {
  name: string;
  originalName?: string;
  status: LookupSeriesStatus;
  books: LookupBook[];
  genres?: string[];
  tropes?: string[];
  age?: LookupAge;
};

export type LookupResult =
  | {
      result: "series";
      series: LookupSeries;
      number?: number;
      confidence: LookupConfidence;
      sources: LookupSource[];
      foundAs?: LookupFoundAs;
    }
  | {
      result: "standalone";
      confidence: LookupConfidence;
      sources: LookupSource[];
      foundAs?: LookupFoundAs;
    }
  | { result: "unknown" };

export type LookupQuery = {
  title: string;
  subtitle?: string;
  authors: string[];
  googleVolumeId?: string;
};

export function lookUpSeries(query: LookupQuery, signal?: AbortSignal) {
  return apiFetch<LookupResult>("/api/series/lookup", {
    method: "POST",
    body: JSON.stringify(query),
    signal,
  });
}

export type EditionNote =
  { kind: "announced"; year?: number } | { kind: "ruOnly" | "ukOnly" | "originalOnly" };

export function editionNote(book: LookupBook): EditionNote | null {
  const { original, ru, uk } = book.published ?? {
    original: book.released,
    ru: book.released,
    uk: book.released,
  };
  if (ru && uk) return null;
  if (ru) return { kind: "ruOnly" };
  if (uk) return { kind: "ukOnly" };
  if (original) return { kind: "originalOnly" };
  return {
    kind: "announced",
    ...(book.expectedYear !== undefined && { year: book.expectedYear }),
  };
}

export function normalizeName(value: string) {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[’ʼ`´]/g, "'")
    .replace(/[«»"“”„]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function sharesAuthor(seriesAuthor: string | undefined, authors: string[]) {
  if (!seriesAuthor) return true;
  const own = normalizeName(seriesAuthor);
  return authors.some((author) => {
    const other = normalizeName(author);
    return other !== "" && (own.includes(other) || other.includes(own));
  });
}

export function findOwnSeries(list: Series[], found: LookupSeries, authors: string[]) {
  const names = [found.name, found.originalName]
    .filter(Boolean)
    .map((name) => normalizeName(name!));
  return list.find(
    (series) => names.includes(normalizeName(series.title)) && sharesAuthor(series.author, authors),
  );
}

export function missingNumbers(series: Series, books: Book[]) {
  const present = new Set(books.map((book) => book.seriesNumber).filter((n) => n !== undefined));
  const whole = (n: number) => Number.isInteger(n) && n > 0;
  const top = Math.max(
    series.totalBooks ?? 0,
    ...[...present].filter((n): n is number => typeof n === "number" && whole(n)),
    ...series.expected.map((entry) => entry.number).filter(whole),
  );

  const missing: number[] = [];
  for (let number = 1; number <= top; number += 1) {
    if (!present.has(number)) missing.push(number);
  }
  return missing;
}

export function withExpected(current: ExpectedBook[], additions: ExpectedBook[]) {
  const known = new Set(current.map((entry) => entry.number));
  const fresh = additions.filter((entry) => !known.has(entry.number));
  return fresh.length === 0 ? null : [...current, ...fresh];
}
