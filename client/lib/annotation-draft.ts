import { apiFetch } from "./api";
import type { Locale } from "./i18n";
import type { LookupSource } from "./series-lookup";

export const DRAFT_INPUT_MAX = 4000;

export type FoundBook = { title: string; author: string };

export type AnnotationDraft =
  | { result: "draft"; text: string; foundAs: FoundBook; sources: LookupSource[] }
  | { result: "unknown" };

export type DraftQuery = {
  title: string;
  authors: string[];
  locale: Locale;
  subject?: "book" | "series";
  annotation?: string;
};

export function draftAnnotation(query: DraftQuery, signal?: AbortSignal) {
  return apiFetch<AnnotationDraft>("/api/annotations/draft", {
    method: "POST",
    body: JSON.stringify(query),
    signal,
  });
}

export function withDraft(current: string, draft: string) {
  const addition = draft.trim();
  if (current.trim() === "") return addition;
  return `${current.trimEnd()}\n\n${addition}`;
}
