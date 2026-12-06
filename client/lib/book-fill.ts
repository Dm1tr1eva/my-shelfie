import type { AnnotationDraft, DraftField } from "./annotation-draft";
import { inReaderSpelling, type Suggestion } from "./series-fill";

export type FillTarget = { genres: string[]; tropes: string[]; annotation: string };

export type BookSuggestion = Extract<Suggestion, { kind: DraftField }>;

export type FoundDraft = Extract<AnnotationDraft, { result: "draft" }>;

export type FillChanges = Partial<FillTarget>;

const FIELD_ORDER: DraftField[] = ["genres", "tropes", "annotation"];

function isEmpty(target: FillTarget, field: DraftField) {
  return field === "annotation" ? target.annotation.trim() === "" : target[field].length === 0;
}

export function fillableFields(target: FillTarget, inSeries: boolean): DraftField[] {
  return FIELD_ORDER.filter(
    (field) => (!inSeries || field === "annotation") && isEmpty(target, field),
  );
}

export function bookSuggestionsFor(
  target: FillTarget,
  asked: DraftField[],
  draft: FoundDraft,
  knownTropes: string[],
): BookSuggestion[] {
  const open = (field: DraftField) => asked.includes(field) && isEmpty(target, field);
  const suggestions: BookSuggestion[] = [];

  if (open("genres") && draft.genres && draft.genres.length > 0) {
    suggestions.push({ kind: "genres", genres: draft.genres });
  }
  if (open("tropes") && draft.tropes && draft.tropes.length > 0) {
    suggestions.push({ kind: "tropes", tropes: inReaderSpelling(draft.tropes, knownTropes) });
  }
  if (open("annotation") && draft.text) {
    suggestions.push({ kind: "annotation", text: draft.text, sources: draft.sources });
  }

  return suggestions;
}

export function changesFor(target: FillTarget, suggestions: BookSuggestion[]): FillChanges {
  const changes: FillChanges = {};

  for (const suggestion of suggestions) {
    if (!isEmpty(target, suggestion.kind)) continue;
    if (suggestion.kind === "genres") changes.genres = suggestion.genres;
    else if (suggestion.kind === "tropes") changes.tropes = suggestion.tropes;
    else changes.annotation = suggestion.text;
  }

  return changes;
}
