"use client";

import { useEffect, useRef, useState } from "react";
import { BookCover } from "@/components/book-cover";
import { ExternalLinkIcon, SearchIcon, XIcon } from "@/components/icons";
import type { BookSearchResult } from "@/lib/book-search";
import { findOnShelf } from "@/lib/book-match";
import type { Book, Ownership } from "@/lib/books";
import { useSeriesList, type Series } from "@/lib/series";
import { useT } from "@/lib/i18n";
import { HaveWant, PILL, ShelfNote, pickFromResult, type Pick } from "./pick";
import type { BookSearch } from "./use-book-search";

function ResultRow({
  result,
  existing,
  similar,
  busy,
  onPick,
  onMove,
}: {
  result: BookSearchResult;
  existing?: Book;
  similar?: Book;
  busy: boolean;
  onPick: (pick: Pick) => void;
  onMove: (book: Book) => void;
}) {
  const t = useT();
  const meta = [result.authors.join(", "), result.year].filter(Boolean).join(" · ");

  return (
    <li className="flex flex-col gap-3 border-b border-mist px-3 py-3 last:border-b-0 sm:flex-row sm:items-center sm:px-4">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <div className="w-14 shrink-0 sm:w-16">
          <BookCover url={result.coverUrl} title={result.title} small />
        </div>
        <div className="min-w-0">
          <p className="font-semibold leading-snug">{result.title}</p>
          {meta && <p className="text-sm text-muted">{meta}</p>}
          {existing && (
            <p className="text-sm font-semibold text-burgundy">
              {existing.ownership === "wanted"
                ? t("add.search.inWishlist")
                : t("add.search.inLibrary")}
            </p>
          )}
          {similar && (
            <p className="text-sm text-ink-soft">
              <ShelfNote book={similar} busy={busy} />
            </p>
          )}
        </div>
      </div>
      <div className="flex items-center gap-2 pl-[3.25rem] sm:pl-0">
        {result.link && (
          <a
            href={result.link}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={t("add.search.viewOnGoogle", { title: result.title })}
            className="btn-round h-10 w-10 shrink-0"
          >
            <ExternalLinkIcon size={16} />
          </a>
        )}
        {existing ? (
          existing.ownership === "wanted" && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onMove(existing)}
              className={`${PILL} border-burgundy bg-card text-burgundy not-disabled:hover:bg-note not-disabled:active:bg-beige`}
            >
              {t("add.search.haveIt")}
            </button>
          )
        ) : (
          <HaveWant
            value={null}
            disabled={busy}
            label={result.title}
            onChange={(ownership) => ownership && onPick(pickFromResult(result, ownership))}
          />
        )}
      </div>
    </li>
  );
}

function ManualForm({
  books,
  series,
  busy,
  onPick,
  onCancel,
}: {
  books: Book[];
  series: Series[];
  busy: boolean;
  onPick: (pick: Pick) => void;
  onCancel: () => void;
}) {
  const t = useT();
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const first = useRef<HTMLInputElement>(null);
  const ready = title.trim() !== "" && author.trim() !== "";
  const onShelf = ready
    ? findOnShelf(books, series, { title: title.trim(), authors: [author.trim()] })
    : undefined;

  function pick(ownership: Ownership | null) {
    if (!ownership || !ready) return;
    onPick({ title: title.trim(), authors: [author.trim()], ownership, typed: true });
  }

  useEffect(() => {
    first.current?.focus();
  }, []);

  return (
    <form
      aria-label={t("add.manual.label")}
      onSubmit={(event) => event.preventDefault()}
      className="flex flex-col gap-3 rounded-card border border-mist p-4"
    >
      <label className="flex flex-col gap-1">
        <span className="text-sm font-semibold">{t("add.manual.title")}</span>
        <input
          ref={first}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          maxLength={200}
          className="field"
        />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-sm font-semibold">{t("add.manual.author")}</span>
        <input
          value={author}
          onChange={(event) => setAuthor(event.target.value)}
          maxLength={200}
          className="field"
        />
      </label>
      <p role="status" className="text-sm text-ink-soft empty:-mt-3">
        {onShelf && <ShelfNote book={onShelf} busy={busy} />}
      </p>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button type="button" onClick={onCancel} className="btn-outline">
          {t("add.where.cancel")}
        </button>
        <HaveWant
          value={null}
          disabled={busy || !ready}
          label={t("add.manual.label")}
          onChange={pick}
        />
      </div>
    </form>
  );
}

export function SearchStep({
  search,
  books,
  busy,
  slotNote,
  slotChip,
  slotList,
  onPick,
  onMove,
}: {
  search: BookSearch;
  books: Book[];
  busy: boolean;
  slotNote?: boolean;
  slotChip?: { text: string; onLeave: () => void };
  slotList?: React.ReactNode;
  onPick: (pick: Pick) => void;
  onMove: (book: Book) => void;
}) {
  const t = useT();
  const [manual, setManual] = useState(false);
  const { series } = useSeriesList();
  const byVolume = new Map(
    books.filter((book) => book.googleVolumeId).map((book) => [book.googleVolumeId!, book]),
  );

  return (
    <div className="flex flex-col gap-4">
      <label className="relative block">
        <span className="sr-only">{t("add.search.label")}</span>
        <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted">
          <SearchIcon size={20} />
        </span>
        <input
          type="search"
          data-autofocus
          value={search.query}
          placeholder={slotChip ? t("add.search.slotPlaceholder") : t("add.search.placeholder")}
          onChange={(event) => search.change(event.target.value)}
          className="field min-h-12 rounded-card border-2 border-navy pl-12 text-base"
        />
      </label>

      {slotChip && (
        <span className="chip self-start bg-navy py-1.5 pr-1.5 text-page">
          {slotChip.text}
          <button
            type="button"
            aria-label={t("add.slot.leave")}
            onClick={slotChip.onLeave}
            className="inline-flex h-7 w-7 items-center justify-center rounded-full hover:bg-ink-soft active:bg-ink focus-visible:outline-page"
          >
            <XIcon size={14} />
          </button>
        </span>
      )}

      {search.phase === "loading" && search.results.length === 0 && (
        <p role="status" aria-busy="true" className="text-sm text-muted">
          {t("add.search.searching")}
        </p>
      )}

      {search.phase === "failed" && (
        <div role="alert" className="flex flex-wrap items-center gap-3">
          <p className="font-semibold text-burgundy">{t("add.search.failed")}</p>
          <button type="button" onClick={search.retry} className="btn-outline">
            {t("add.search.retry")}
          </button>
        </div>
      )}

      {(search.phase === "done" || (search.phase === "loading" && search.results.length > 0)) && (
        <section
          aria-label={t("add.search.found")}
          aria-busy={search.stale}
          className={`flex flex-col gap-2 ${search.stale ? "opacity-60" : ""}`}
        >
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-muted">
              {t("add.search.found")}
            </h3>
            {/* eslint-disable-next-line @next/next/no-img-element -- the Google mark must be shown unaltered, not re-encoded by the optimizer */}
            <img
              src="/powered-by-google.png"
              alt={t("add.search.poweredBy")}
              width={62}
              height={30}
              className="h-4 w-auto"
            />
          </div>
          {search.phase === "done" && search.results.length === 0 && (
            <p className="text-sm">{t("add.search.none")}</p>
          )}
          {search.results.length > 0 && (
            <ul className="overflow-hidden rounded-card bg-note">
              {search.results.map((result) => (
                <ResultRow
                  key={result.volumeId}
                  result={result}
                  existing={byVolume.get(result.volumeId)}
                  similar={
                    byVolume.has(result.volumeId) ? undefined : findOnShelf(books, series, result)
                  }
                  busy={busy}
                  onPick={onPick}
                  onMove={onMove}
                />
              ))}
            </ul>
          )}
          {search.moreFailed && (
            <p role="alert" className="text-sm font-semibold text-burgundy">
              {t("add.search.moreFailed")}
            </p>
          )}
          {search.hasMore && (
            <button
              type="button"
              disabled={search.loadingMore}
              onClick={() => void search.loadMore()}
              className="btn-outline self-center"
            >
              {search.loadingMore ? t("add.search.loadingMore") : t("add.search.showMore")}
            </button>
          )}
        </section>
      )}

      {slotList}

      {manual ? (
        <ManualForm
          books={books}
          series={series}
          busy={busy}
          onPick={onPick}
          onCancel={() => setManual(false)}
        />
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-dashed border-slate px-4 py-3">
          <p className="text-sm text-ink-soft">
            {slotNote ? t("add.manual.slotQuestion") : t("add.manual.question")}
          </p>
          <button
            type="button"
            onClick={() => setManual(true)}
            className={`${PILL} border-dashed border-slate text-navy hover:bg-beige active:bg-mist`}
          >
            {t("add.manual.open")}
          </button>
        </div>
      )}
    </div>
  );
}
