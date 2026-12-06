import { apiFetch } from "./api";
import type { Locale } from "./i18n";
import type { LookupSource } from "./series-lookup";

export type FoundBook = { title: string; author: string };

export type DraftField = "genres" | "tropes" | "annotation";

export type AnnotationDraft =
  | {
      result: "draft";
      foundAs: FoundBook;
      sources: LookupSource[];
      text?: string;
      genres?: string[];
      tropes?: string[];
    }
  | { result: "unknown" };

export type DraftQuery = {
  title: string;
  authors: string[];
  locale: Locale;
  subject?: "book" | "series";
  fields?: DraftField[];
};

export function draftAnnotation(query: DraftQuery, signal?: AbortSignal) {
  return apiFetch<AnnotationDraft>("/api/annotations/draft", {
    method: "POST",
    body: JSON.stringify(query),
    signal,
  });
}
