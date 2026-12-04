"use client";

import { useEffect, useRef } from "react";
import { apiFetch } from "@/lib/api";
import { SEARCH_MIN_LENGTH, type BookSearchResult } from "@/lib/book-search";
import { coverQuery, matchCover, type FoundCover } from "@/lib/series-covers";

export type CoverMemory = ReadonlyMap<string, FoundCover | null>;
export type RememberCover = (query: string, cover: FoundCover | null) => void;

const AT_ONCE = 3;

export function useSeriesCovers(
  titles: string[],
  author: string,
  memory: CoverMemory,
  remember: RememberCover,
) {
  const known = useRef(memory);
  const wanted = JSON.stringify(titles);

  useEffect(() => {
    known.current = memory;
  }, [memory]);

  useEffect(() => {
    const queue = (JSON.parse(wanted) as string[])
      .map((title) => ({ title, query: coverQuery(title, author) }))
      .filter(({ query }) => query.length >= SEARCH_MIN_LENGTH && !known.current.has(query));
    const request = new AbortController();

    async function work() {
      for (let next = queue.shift(); next && !request.signal.aborted; next = queue.shift()) {
        try {
          const page = await apiFetch<{ results: BookSearchResult[] }>(
            `/api/books/search?q=${encodeURIComponent(next.query)}`,
            { signal: request.signal },
          );
          remember(next.query, matchCover(page.results, next.title, author));
        } catch {
          continue;
        }
      }
    }

    for (let worker = 0; worker < AT_ONCE; worker += 1) void work();
    return () => request.abort();
  }, [wanted, author, remember]);

  return (title: string) => memory.get(coverQuery(title, author)) ?? undefined;
}
