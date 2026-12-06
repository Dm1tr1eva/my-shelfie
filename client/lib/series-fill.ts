import type { Book } from "./books";
import type { AgeRating, ExpectedSource } from "./catalogue-constants";
import type { ExpectedBook, SeriesStatus } from "./series";
import type { AnnotationDraft } from "./annotation-draft";
import type { LookupAge, LookupConfidence, LookupSeries, LookupSource } from "./series-lookup";

export const EXPECTED_MAX = 50;
export const TOTAL_MAX = 200;
export const YEAR_MIN = 1900;
export const YEAR_MAX = 2200;

export type ExpectedDraft = { number: number; year: string; source: ExpectedSource };

export type FillForm = {
  status: SeriesStatus;
  total: string;
  expected: ExpectedDraft[];
  age: AgeRating;
  genres: string[];
  tropes: string[];
  annotation: string;
};

export type Suggestion =
  | { kind: "status"; status: "ongoing" | "complete" }
  | { kind: "total"; total: number }
  | { kind: "addExpected"; number: number; year?: number }
  | { kind: "expectedYear"; number: number; year: number }
  | { kind: "removeExpected"; number: number; reason: "out" | "book" }
  | { kind: "age"; age: LookupAge }
  | { kind: "genres"; genres: string[] }
  | { kind: "tropes"; tropes: string[] }
  | { kind: "annotation"; text: string; sources: LookupSource[] };

export function draftsOf(expected: ExpectedBook[]): ExpectedDraft[] {
  return [...expected]
    .sort((a, b) => a.number - b.number)
    .map((entry) => ({
      number: entry.number,
      year: entry.expectedYear === undefined ? "" : String(entry.expectedYear),
      source: entry.source,
    }));
}

export function yearValid(year: string) {
  const text = year.trim();
  if (text === "") return true;
  const value = Number(text);
  return Number.isInteger(value) && value >= YEAR_MIN && value <= YEAR_MAX;
}

export function expectedOf(drafts: ExpectedDraft[]): ExpectedBook[] {
  return drafts.map((draft) => {
    const year = draft.year.trim();
    return year === ""
      ? { number: draft.number, source: draft.source }
      : { number: draft.number, expectedYear: Number(year), source: draft.source };
  });
}

function bookNumbers(books: Book[]) {
  return new Set(
    books.map((book) => book.seriesNumber).filter((n): n is number => n !== undefined),
  );
}

function wholeTotal(total: string) {
  const text = total.trim();
  if (text === "") return 0;
  const value = Number(text);
  return Number.isInteger(value) && value > 0 ? value : null;
}

function isWhole(n: number) {
  return Number.isInteger(n) && n > 0;
}

function tropeKey(trope: string) {
  return trope.toLowerCase().replace(/ё/g, "е");
}

export function inReaderSpelling(tropes: string[], known: string[]) {
  const spelling = new Map(known.map((trope) => [tropeKey(trope), trope]));
  const result = new Map<string, string>();
  for (const trope of tropes) {
    const key = tropeKey(trope);
    if (!result.has(key)) result.set(key, spelling.get(key) ?? trope);
  }
  return [...result.values()];
}

export function suggestionsFor(
  form: FillForm,
  books: Book[],
  answer: LookupSeries,
  confidence: LookupConfidence,
  knownTropes: string[] = [],
): Suggestion[] {
  const suggestions: Suggestion[] = [];

  if (form.status === "unknown" && answer.status !== "unknown") {
    suggestions.push({ kind: "status", status: answer.status });
  }

  const own = bookNumbers(books);
  const largest = Math.max(
    0,
    ...answer.books.map((book) => book.number).filter(isWhole),
    ...[...own].filter(isWhole),
  );
  const current = wholeTotal(form.total);
  if (largest > 0 && largest <= TOTAL_MAX && current !== null && largest > current) {
    suggestions.push({ kind: "total", total: largest });
  }

  if (confidence === "low") return suggestions;

  const entries = new Map(form.expected.map((entry) => [entry.number, entry]));
  const listed = new Map(answer.books.map((book) => [book.number, book]));
  let room = EXPECTED_MAX - form.expected.length;

  for (const book of [...answer.books].sort((a, b) => a.number - b.number)) {
    if (book.released || !(book.number > 0) || own.has(book.number)) continue;
    const entry = entries.get(book.number);
    if (!entry) {
      if (room <= 0) continue;
      room -= 1;
      suggestions.push({ kind: "addExpected", number: book.number, year: book.expectedYear });
    } else if (
      entry.source === "ai" &&
      book.expectedYear !== undefined &&
      entry.year.trim() !== String(book.expectedYear)
    ) {
      suggestions.push({ kind: "expectedYear", number: book.number, year: book.expectedYear });
    }
  }

  for (const entry of form.expected) {
    if (entry.source !== "ai") continue;
    if (own.has(entry.number)) {
      suggestions.push({ kind: "removeExpected", number: entry.number, reason: "book" });
    } else if (listed.get(entry.number)?.released) {
      suggestions.push({ kind: "removeExpected", number: entry.number, reason: "out" });
    }
  }

  if (form.age === "none" && answer.age) {
    suggestions.push({ kind: "age", age: answer.age });
  }
  if (form.genres.length === 0 && answer.genres && answer.genres.length > 0) {
    suggestions.push({ kind: "genres", genres: answer.genres });
  }
  if (form.tropes.length === 0 && answer.tropes && answer.tropes.length > 0) {
    suggestions.push({ kind: "tropes", tropes: inReaderSpelling(answer.tropes, knownTropes) });
  }

  return suggestions;
}

export function annotationSuggestion(form: FillForm, draft: AnnotationDraft): Suggestion | null {
  if (form.annotation.trim() !== "" || draft.result !== "draft" || !draft.text) return null;
  return { kind: "annotation", text: draft.text, sources: draft.sources };
}

function aiEntry(form: FillForm, number: number) {
  return form.expected.find((entry) => entry.number === number && entry.source === "ai");
}

export function applySuggestion(
  form: FillForm,
  books: Book[],
  suggestion: Suggestion,
): FillForm | null {
  switch (suggestion.kind) {
    case "status":
      return form.status === "unknown" ? { ...form, status: suggestion.status } : null;
    case "total": {
      const current = wholeTotal(form.total);
      return current !== null && suggestion.total > current
        ? { ...form, total: String(suggestion.total) }
        : null;
    }
    case "addExpected": {
      const taken =
        form.expected.some((entry) => entry.number === suggestion.number) ||
        bookNumbers(books).has(suggestion.number);
      if (taken || form.expected.length >= EXPECTED_MAX) return null;
      const added: ExpectedDraft = {
        number: suggestion.number,
        year: suggestion.year === undefined ? "" : String(suggestion.year),
        source: "ai",
      };
      return {
        ...form,
        expected: [...form.expected, added].sort((a, b) => a.number - b.number),
      };
    }
    case "expectedYear":
      return aiEntry(form, suggestion.number)
        ? {
            ...form,
            expected: form.expected.map((entry) =>
              entry.number === suggestion.number
                ? { ...entry, year: String(suggestion.year) }
                : entry,
            ),
          }
        : null;
    case "removeExpected":
      return aiEntry(form, suggestion.number)
        ? {
            ...form,
            expected: form.expected.filter((entry) => entry.number !== suggestion.number),
          }
        : null;
    case "age":
      return form.age === "none" ? { ...form, age: suggestion.age } : null;
    case "genres":
      return form.genres.length === 0 ? { ...form, genres: suggestion.genres } : null;
    case "tropes":
      return form.tropes.length === 0 ? { ...form, tropes: suggestion.tropes } : null;
    case "annotation":
      return form.annotation.trim() === "" ? { ...form, annotation: suggestion.text } : null;
  }
}

export function suggestionKey(suggestion: Suggestion) {
  return "number" in suggestion ? `${suggestion.kind}-${suggestion.number}` : suggestion.kind;
}
