"use client";

import { useEffect } from "react";
import { apiFetch } from "@/lib/api";
import { SEARCH_MIN_LENGTH, type BookSearchResult } from "@/lib/book-search";
import { coverQuery, matchCover, type FoundCover } from "@/lib/series-covers";

export type CoverMemory = ReadonlyMap<string, FoundCover | null>;
type Wanted = { title: string; author: string; query: string };

const AT_ONCE = 3;

export class CoverRequests {
  private controller = new AbortController();
  private readonly answered = new Set<string>();
  private readonly running = new Set<string>();
  private queue: Wanted[] = [];

  constructor(private readonly onAnswer: (query: string, cover: FoundCover | null) => void) {}

  want(titles: string[], author: string) {
    const queued = new Set<string>();
    this.queue = titles
      .map((title) => ({ title, author, query: coverQuery(title, author) }))
      .filter(({ query }) => {
        const fresh =
          query.length >= SEARCH_MIN_LENGTH &&
          !this.answered.has(query) &&
          !this.running.has(query) &&
          !queued.has(query);
        queued.add(query);
        return fresh;
      });
    this.pump();
  }

  close() {
    this.controller.abort();
    this.controller = new AbortController();
    this.running.clear();
    this.queue = [];
  }

  private pump() {
    while (this.running.size < AT_ONCE && this.queue.length > 0) {
      this.ask(this.queue.shift()!);
    }
  }

  private ask({ title, author, query }: Wanted) {
    const signal = this.controller.signal;
    this.running.add(query);
    apiFetch<{ results: BookSearchResult[] }>(`/api/books/search?q=${encodeURIComponent(query)}`, {
      signal,
    })
      .then((page) => {
        this.answered.add(query);
        this.onAnswer(query, matchCover(page.results, title, author));
      })
      .catch(() => undefined)
      .finally(() => {
        if (signal.aborted) return;
        this.running.delete(query);
        this.pump();
      });
  }
}

export function useSeriesCovers(
  titles: string[],
  author: string,
  memory: CoverMemory,
  requests: CoverRequests,
) {
  const wanted = JSON.stringify(titles);

  useEffect(() => {
    requests.want(JSON.parse(wanted) as string[], author);
  }, [wanted, author, requests]);

  return (title: string) => memory.get(coverQuery(title, author)) ?? undefined;
}
