export const SEARCH_DEBOUNCE_MS = 400;
export const SEARCH_MIN_LENGTH = 3;

export type BookSearchResult = {
  volumeId: string;
  title: string;
  subtitle?: string;
  authors: string[];
  year?: number;
  pageCount?: number;
  coverUrl?: string;
  link?: string;
};
