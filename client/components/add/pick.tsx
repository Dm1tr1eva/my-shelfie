"use client";

import Link from "next/link";
import { createContext, useContext } from "react";
import { BookCover } from "@/components/book-cover";
import type { BookSearchResult } from "@/lib/book-search";
import type { PlannedBook } from "@/lib/add-books";
import type { Book, Ownership } from "@/lib/books";
import { useT } from "@/lib/i18n";

export type Pick = {
  title: string;
  subtitle?: string;
  authors: string[];
  ownership: Ownership;
  coverUrl?: string;
  googleVolumeId?: string;
  year?: number;
  typed?: boolean;
};

export function pickFromResult(result: BookSearchResult, ownership: Ownership): Pick {
  return {
    title: result.title,
    subtitle: result.subtitle,
    authors: result.authors,
    ownership,
    coverUrl: result.coverUrl,
    googleVolumeId: result.volumeId,
    year: result.year,
  };
}

export function authorOf(pick: Pick, unknownAuthor: string) {
  return pick.authors.join(", ") || unknownAuthor;
}

export function newBookFrom(pick: Pick, unknownAuthor: string, seriesNumber?: number): PlannedBook {
  return {
    title: pick.title,
    author: authorOf(pick, unknownAuthor),
    ownership: pick.ownership,
    ...(pick.coverUrl && { coverUrl: pick.coverUrl }),
    ...(pick.googleVolumeId && { googleVolumeId: pick.googleVolumeId }),
    ...(pick.year !== undefined && { year: pick.year }),
    ...(seriesNumber !== undefined && { seriesNumber }),
    ...(pick.subtitle && { subtitle: pick.subtitle }),
    ...(pick.typed && { typedTitle: true }),
  };
}

export const PILL =
  "inline-flex min-h-10 items-center rounded-pill border px-4 text-sm font-semibold disabled:opacity-50";

export function HaveWant({
  value,
  onChange,
  disabled = false,
  label,
}: {
  value: Ownership | null;
  onChange: (value: Ownership | null) => void;
  disabled?: boolean;
  label: string;
}) {
  const t = useT();

  function toggle(choice: Ownership) {
    onChange(value === choice ? null : choice);
  }

  return (
    <div role="group" aria-label={label} className="flex shrink-0 gap-2">
      <button
        type="button"
        aria-pressed={value === "owned"}
        disabled={disabled}
        onClick={() => toggle("owned")}
        className={`${PILL} ${
          value === "owned"
            ? "border-burgundy bg-burgundy text-card not-disabled:hover:opacity-90 not-disabled:active:opacity-80"
            : "border-burgundy bg-card text-burgundy not-disabled:hover:bg-note not-disabled:active:bg-beige"
        }`}
      >
        {t("add.have")}
      </button>
      <button
        type="button"
        aria-pressed={value === "wanted"}
        disabled={disabled}
        onClick={() => toggle("wanted")}
        className={`${PILL} ${
          value === "wanted"
            ? "border-mist bg-mist text-navy not-disabled:hover:border-slate not-disabled:active:bg-beige"
            : "border-slate bg-card text-navy not-disabled:hover:bg-beige not-disabled:active:bg-mist"
        }`}
      >
        {t("add.want")}
      </button>
    </div>
  );
}

export const OpenShelfBook = createContext<((href: string) => void) | null>(null);

function ShelfLink({
  book,
  busy,
  children,
}: {
  book: Book;
  busy: boolean;
  children: React.ReactNode;
}) {
  const open = useContext(OpenShelfBook);
  const href = `/books/${book.id}`;
  if (busy) return <span>{children}</span>;
  return (
    <Link
      href={href}
      className="link"
      onClick={(event) => {
        if (!open || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) {
          return;
        }
        event.preventDefault();
        open(href);
      }}
    >
      {children}
    </Link>
  );
}

export function ShelfNote({ book, busy }: { book: Book; busy: boolean }) {
  const t = useT();
  return (
    <>
      {book.ownership === "wanted" ? t("add.duplicate.wishlist") : t("add.duplicate.library")}{" "}
      <ShelfLink book={book} busy={busy}>
        {t("add.duplicate.title", { title: book.title })}
      </ShelfLink>
    </>
  );
}

export function ShelfMark({ book, busy }: { book: Book; busy: boolean }) {
  const t = useT();
  return (
    <span className="text-sm">
      <ShelfLink book={book} busy={busy}>
        {book.ownership === "wanted" ? t("add.search.inWishlist") : t("add.search.inLibrary")}
      </ShelfLink>
    </span>
  );
}

export function PickRow({
  pick,
  onOwnership,
}: {
  pick: Pick;
  onOwnership: (o: Ownership) => void;
}) {
  const meta = [pick.authors.join(", "), pick.year].filter(Boolean).join(" · ");

  return (
    <div className="grid grid-cols-[72px_minmax(0,1fr)] items-center gap-x-4 gap-y-2 sm:grid-cols-[88px_minmax(0,1fr)_auto]">
      <div className="row-span-2 sm:row-span-1">
        <BookCover url={pick.coverUrl} title={pick.title} />
      </div>
      <div className="min-w-0">
        <p className="font-semibold leading-snug">{pick.title}</p>
        {meta && <p className="text-sm text-muted">{meta}</p>}
      </div>
      <div className="col-start-2 sm:col-start-3">
        <HaveWant
          value={pick.ownership}
          onChange={(value) => onOwnership(value ?? pick.ownership)}
          label={pick.title}
        />
      </div>
    </div>
  );
}
