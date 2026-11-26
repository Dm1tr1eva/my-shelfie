"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { SEARCH_DEBOUNCE_MS, SEARCH_MIN_LENGTH, type BookSearchResult } from "@/lib/book-search";

export type SearchPhase = "idle" | "loading" | "done" | "failed";
type SearchPage = { results: BookSearchResult[]; nextStartIndex?: number };

function searchPath(text: string, start?: number) {
  const query = `/api/books/search?q=${encodeURIComponent(text)}`;
  return start === undefined ? query : `${query}&startIndex=${start}`;
}

export function useBookSearch() {
  const [query, setQuery] = useState("");
  const [phase, setPhase] = useState<SearchPhase>("idle");
  const [results, setResults] = useState<BookSearchResult[]>([]);
  const [searched, setSearched] = useState("");
  const [nextStart, setNextStart] = useState<number | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);
  const active = useRef(0);
  const controller = useRef<AbortController | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const run = useCallback(async (text: string) => {
    controller.current?.abort();
    const request = new AbortController();
    controller.current = request;
    const id = (active.current += 1);
    setPhase("loading");
    setNextStart(null);
    setMoreFailed(false);

    try {
      const page = await apiFetch<SearchPage>(searchPath(text), { signal: request.signal });
      if (id !== active.current) return;
      setResults(page.results);
      setSearched(text);
      setNextStart(page.nextStartIndex ?? null);
      setPhase("done");
    } catch {
      if (id !== active.current) return;
      setResults([]);
      setSearched(text);
      setPhase("failed");
    }
  }, []);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      controller.current?.abort();
    },
    [],
  );

  function change(text: string) {
    setQuery(text);
    if (timer.current) clearTimeout(timer.current);
    active.current += 1;
    controller.current?.abort();
    setLoadingMore(false);
    setMoreFailed(false);

    const trimmed = text.trim();
    if (trimmed.length < SEARCH_MIN_LENGTH) {
      setPhase("idle");
      setResults([]);
      setNextStart(null);
      return;
    }
    timer.current = setTimeout(() => void run(trimmed), SEARCH_DEBOUNCE_MS);
  }

  function retry() {
    if (searched) void run(searched);
  }

  async function loadMore() {
    if (nextStart === null) return;
    const id = active.current;
    setLoadingMore(true);
    setMoreFailed(false);
    try {
      const page = await apiFetch<SearchPage>(searchPath(searched, nextStart));
      if (id !== active.current) return;
      setResults((current) => {
        const seen = new Set(current.map((result) => result.volumeId));
        return [...current, ...page.results.filter((result) => !seen.has(result.volumeId))];
      });
      setNextStart(page.nextStartIndex ?? null);
    } catch {
      if (id === active.current) setMoreFailed(true);
    } finally {
      setLoadingMore(false);
    }
  }

  const stale = phase === "loading" || query.trim() !== searched;

  return {
    query,
    change,
    phase,
    results,
    stale,
    hasMore: nextStart !== null,
    loadingMore,
    moreFailed,
    retry,
    loadMore,
  };
}

export type BookSearch = ReturnType<typeof useBookSearch>;
