"use client";

import Link from "next/link";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useContext, useEffect, useId, useRef, useState } from "react";
import { AutoTextarea } from "@/components/auto-textarea";
import { BookAIFill } from "@/components/book-ai-fill";
import { BookCover, type LargeCover } from "@/components/book-cover";
import { CoverPicker } from "@/components/book-cover-picker";
import { BookImpressions } from "@/components/book-impressions";
import { BookLinks } from "@/components/book-links";
import { BookProperties } from "@/components/book-properties";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { CoverLightbox } from "@/components/cover-lightbox";
import { Drawer } from "@/components/drawer";
import { ErrorState } from "@/components/error-state";
import { GenreChip, TropeChip } from "@/components/chips";
import { GenreMultiSelect } from "@/components/genre-multi-select";
import { EditIcon, TrashIcon } from "@/components/icons";
import { TagInput } from "@/components/tag-input";
import { Toast } from "@/components/toast";
import { ApiError } from "@/lib/api";
import {
  useBook,
  useBookActions,
  useBooks,
  useCachedBooks,
  parseYear,
  REVIEW_PARAM,
  YEAR_MAX,
  YEAR_MIN,
  type Book,
  type BookChanges,
} from "@/lib/books";
import type { DraftField } from "@/lib/annotation-draft";
import { changesFor, type BookSuggestion } from "@/lib/book-fill";
import { tropeSuggestions } from "@/lib/genres";
import { useT } from "@/lib/i18n";
import { useCachedSeriesList, useSeriesList, type Series } from "@/lib/series";
import {
  FlushContext,
  useBookAutosave,
  useDraft,
  useFlushRegistry,
  type SaveBook,
} from "@/lib/use-book-autosave";
import { useRequireAuth } from "@/lib/use-require-auth";
import { OverlayClose } from "@/lib/use-exit";

type CloseBy = "back" | "library";

function PanelHeader({ book, series }: { book?: Book; series?: Series }) {
  const t = useT();
  if (!book) return null;

  if (series) {
    return (
      <Link
        href={`/series/${series.id}`}
        className="inline-flex min-h-11 items-center text-[13px] font-semibold text-burgundy hover:text-navy"
      >
        {book.seriesNumber === undefined
          ? series.title
          : t("book.panel.seriesNumber", { series: series.title, number: book.seriesNumber })}
      </Link>
    );
  }

  return <p className="text-[13px] font-semibold text-muted">{t("book.panel.standalone")}</p>;
}

function PanelSkeleton() {
  const t = useT();

  return (
    <div role="status" className="flex flex-col gap-6">
      <span className="sr-only">{t("book.loading")}</span>
      <div aria-hidden="true" className="flex gap-4">
        <div className="aspect-[2/3] w-20 shrink-0 rounded-cover bg-beige md:w-24" />
        <div className="flex flex-1 flex-col gap-3 pt-2">
          <div className="h-6 w-4/5 rounded-control bg-beige" />
          <div className="h-4 w-1/2 rounded-control bg-beige" />
          <div className="h-9 w-36 rounded-pill bg-beige" />
        </div>
      </div>
      <div aria-hidden="true" className="flex flex-col gap-4 border-t border-mist pt-5">
        {Array.from({ length: 5 }, (_, index) => (
          <div key={index} className="flex items-center gap-6">
            <div className="h-4 w-20 rounded-control bg-beige" />
            <div className="h-9 w-32 rounded-control bg-beige" />
          </div>
        ))}
      </div>
    </div>
  );
}

function Refusal({ id, children }: { id: string; children: string }) {
  return (
    <p id={id} role="alert" className="text-sm font-semibold text-burgundy">
      {children}
    </p>
  );
}

function yearText(book: Book) {
  return book.year === undefined ? "" : String(book.year);
}

function TitleBlock({ book, save }: { book: Book; save: SaveBook }) {
  const t = useT();
  const titleId = useId();
  const authorId = useId();
  const yearId = useId();
  const titleErrorId = useId();
  const yearErrorId = useId();
  const [renaming, setRenaming] = useState(false);
  const [titleRefused, setTitleRefused] = useState(false);
  const [yearRefused, setYearRefused] = useState(false);
  const [choosingCover, setChoosingCover] = useState(false);
  const [largeCover, setLargeCover] = useState<LargeCover | null>(null);
  const [opened, setOpened] = useState<LargeCover | null>(null);
  const pencil = useRef<HTMLButtonElement>(null);
  const coverButton = useRef<HTMLButtonElement>(null);
  const refocusCover = useRef(false);

  useEffect(() => {
    if (choosingCover || !refocusCover.current) return;
    refocusCover.current = false;
    coverButton.current?.focus();
  }, [choosingCover]);

  const renameSave = useRef<{ changes: string; done: Promise<boolean> } | null>(null);

  useEffect(() => {
    renameSave.current = null;
  }, [book.title, book.author, book.year]);

  const title = useDraft("title", book.title, saveRename);
  const author = useDraft("author", book.author, saveRename);
  const year = useDraft("year", yearText(book), saveRename);
  const titleError = t("book.panel.titleRequired");
  const yearError = t("book.panel.yearInvalid", { min: YEAR_MIN, max: YEAR_MAX });

  function refuseEmptyTitle() {
    if (title.value.trim() !== "") return false;
    title.setValue(book.title);
    setTitleRefused(true);
    return true;
  }

  function refuseWrongYear() {
    if (parseYear(year.value) !== undefined) return false;
    year.setValue(yearText(book));
    setYearRefused(true);
    return true;
  }

  function saveRename(): Promise<boolean> {
    const nextTitle = title.value.trim();
    const nextAuthor = author.value.trim();
    const nextYear = parseYear(year.value);
    const changes: BookChanges = {
      ...(nextTitle !== "" && nextTitle !== book.title && { title: nextTitle }),
      ...(nextAuthor !== "" && nextAuthor !== book.author && { author: nextAuthor }),
      ...(nextYear !== undefined && nextYear !== (book.year ?? null) && { year: nextYear }),
    };
    if (Object.keys(changes).length === 0) return Promise.resolve(true);
    const key = JSON.stringify(changes);
    if (renameSave.current?.changes === key) return renameSave.current.done;
    const done = save(changes, { optimistic: false });
    const attempt = { changes: key, done };
    renameSave.current = attempt;
    void done.then((ok) => {
      if (!ok && renameSave.current === attempt) renameSave.current = null;
    });
    return done;
  }

  async function finishRenaming(refocus: boolean) {
    const titleWrong = refuseEmptyTitle();
    const yearWrong = refuseWrongYear();
    if ((titleWrong || yearWrong) && refocus) return;
    if (!(await saveRename())) return;
    if (!titleWrong) setTitleRefused(false);
    if (!yearWrong) setYearRefused(false);
    title.setEditing(false);
    author.setEditing(false);
    year.setEditing(false);
    setRenaming(false);
    if (refocus) window.setTimeout(() => pencil.current?.focus());
  }

  function cancelRenaming() {
    title.reset();
    author.reset();
    year.reset();
    setTitleRefused(false);
    setYearRefused(false);
    setRenaming(false);
    window.setTimeout(() => pencil.current?.focus());
  }

  function onRenameKey(event: React.KeyboardEvent) {
    if (event.key === "Enter") {
      event.preventDefault();
      void finishRenaming(true);
    } else if (event.key === "Escape") {
      event.preventDefault();
      cancelRenaming();
    }
  }

  return (
    <div className="flex flex-col gap-4 border-b border-mist pb-5">
      <div className="flex gap-4">
        <div className="relative w-[104px] shrink-0 md:w-36">
          <BookCover
            url={book.coverUrl}
            title={book.title}
            format={book.format}
            onLargeCover={setLargeCover}
          />
          {(largeCover || opened) && !choosingCover && (
            <button
              type="button"
              aria-label={t("book.panel.cover.enlarge")}
              onClick={() => setOpened(largeCover)}
              className="absolute inset-0 cursor-zoom-in rounded-cover transition-colors hover:bg-ink/10 active:bg-ink/20"
            />
          )}
          {opened && (
            <CoverLightbox cover={opened} title={book.title} onClose={() => setOpened(null)} />
          )}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-2 md:pt-4">
          {renaming ? (
            <div
              className="flex flex-col gap-2"
              onKeyDown={onRenameKey}
              onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                  void finishRenaming(false);
                }
              }}
            >
              <label htmlFor={titleId} className="sr-only">
                {t("book.panel.title")}
              </label>
              <input
                id={titleId}
                autoFocus
                value={title.value}
                aria-invalid={titleRefused}
                aria-describedby={titleRefused ? titleErrorId : undefined}
                onChange={(event) => {
                  title.setValue(event.target.value);
                  setTitleRefused(false);
                }}
                onFocus={() => title.setEditing(true)}
                className="field min-h-10 bg-input-strong font-serif text-lg font-semibold"
              />
              {titleRefused && <Refusal id={titleErrorId}>{titleError}</Refusal>}
              <div className="flex gap-2">
                <label htmlFor={authorId} className="sr-only">
                  {t("book.panel.author")}
                </label>
                <input
                  id={authorId}
                  value={author.value}
                  onChange={(event) => author.setValue(event.target.value)}
                  onFocus={() => author.setEditing(true)}
                  className="field min-h-10 min-w-0 flex-1 bg-input-strong text-sm"
                />
                <label htmlFor={yearId} className="sr-only">
                  {t("book.panel.year")}
                </label>
                <input
                  id={yearId}
                  inputMode="numeric"
                  maxLength={4}
                  placeholder={t("book.panel.year")}
                  value={year.value}
                  aria-invalid={yearRefused}
                  aria-describedby={yearRefused ? yearErrorId : undefined}
                  onChange={(event) => {
                    year.setValue(event.target.value);
                    setYearRefused(false);
                  }}
                  onFocus={() => year.setEditing(true)}
                  className="field min-h-10 w-20 shrink-0 bg-input-strong text-sm tabular-nums"
                />
              </div>
              {yearRefused && <Refusal id={yearErrorId}>{yearError}</Refusal>}
            </div>
          ) : (
            <>
              <div className="flex items-start gap-2">
                <h2 className="min-w-0 flex-1 text-xl font-semibold leading-tight md:text-[22px]">
                  {book.title}
                </h2>
                <button
                  ref={pencil}
                  type="button"
                  aria-label={t("book.panel.rename")}
                  onClick={() => {
                    title.reset();
                    author.reset();
                    year.reset();
                    setTitleRefused(false);
                    setYearRefused(false);
                    setRenaming(true);
                  }}
                  className="btn-round h-9 w-9"
                >
                  <EditIcon size={16} />
                </button>
              </div>
              <p className="text-sm text-muted">
                {book.year === undefined ? book.author : `${book.author} · ${book.year}`}
              </p>
              {titleRefused && <Refusal id={titleErrorId}>{titleError}</Refusal>}
              {yearRefused && <Refusal id={yearErrorId}>{yearError}</Refusal>}
            </>
          )}
          {!choosingCover && (
            <button
              ref={coverButton}
              type="button"
              onClick={() => setChoosingCover(true)}
              className="btn-outline min-h-9 self-start px-4 text-sm md:min-h-9"
            >
              {t("book.panel.cover.change")}
            </button>
          )}
        </div>
      </div>
      {choosingCover && (
        <CoverPicker
          book={book}
          onSave={(coverUrl) => save({ coverUrl }, { optimistic: false })}
          onClosed={() => {
            refocusCover.current = true;
            setChoosingCover(false);
          }}
        />
      )}
    </div>
  );
}

type AnnotationDraft = ReturnType<typeof useDraft>;

const FRESH_FIELD_MS = 1500;

function freshRing(fresh: boolean) {
  return `rounded-control transition-shadow ${fresh ? "ring-2 ring-navy ring-offset-4 ring-offset-card" : ""}`;
}

function Annotation({ draft }: { draft: AnnotationDraft }) {
  const t = useT();
  const areaId = useId();

  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-xl font-semibold">
        <label htmlFor={areaId}>{t("book.panel.annotation")}</label>
      </h2>
      <AutoTextarea
        id={areaId}
        maxLength={5000}
        value={draft.value}
        placeholder={t("book.panel.annotationPlaceholder")}
        onChange={(event) => draft.setValue(event.target.value)}
        onFocus={() => draft.setEditing(true)}
        onBlur={() => {
          draft.setEditing(false);
          void draft.flush();
        }}
        className="rounded-card border border-mist bg-card px-3 py-2.5 text-sm leading-relaxed placeholder:text-muted"
      />
    </section>
  );
}

function SeriesTags({ book, series }: { book: Book; series: Series }) {
  const t = useT();
  if (book.genres.length + book.tropes.length === 0) return null;

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted">
        {t("book.panel.seriesTagsBefore")}
        <Link href={`/series/${series.id}`} className="link">
          {series.title}
        </Link>
        {t("book.panel.seriesTagsAfter")}
      </p>
      <dl className="flex flex-col gap-2">
        {book.genres.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <dt className="w-full text-xs font-semibold uppercase tracking-[0.06em] text-muted">
              {t("book.genres.label")}
            </dt>
            {book.genres.map((genre) => (
              <dd key={genre}>
                <GenreChip genre={genre} />
              </dd>
            ))}
          </div>
        )}
        {book.tropes.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <dt className="w-full text-xs font-semibold uppercase tracking-[0.06em] text-muted">
              {t("book.panel.tropes")}
            </dt>
            {book.tropes.map((trope) => (
              <dd key={trope}>
                <TropeChip trope={trope} />
              </dd>
            ))}
          </div>
        )}
      </dl>
    </div>
  );
}

function OwnTags({
  book,
  save,
  fresh,
  genresRef,
  tropesRef,
}: {
  book: Book;
  save: SaveBook;
  fresh: DraftField[];
  genresRef: React.RefObject<HTMLDivElement | null>;
  tropesRef: React.RefObject<HTMLDivElement | null>;
}) {
  const t = useT();
  const { books } = useBooks();
  const suggestions = tropeSuggestions(books);

  return (
    <div className="flex flex-col gap-4">
      <div
        ref={genresRef}
        data-ai-filled={fresh.includes("genres") || undefined}
        className={freshRing(fresh.includes("genres"))}
      >
        <GenreMultiSelect value={book.genres} onChange={(genres) => void save({ genres })} />
      </div>
      <div
        ref={tropesRef}
        data-ai-filled={fresh.includes("tropes") || undefined}
        className={freshRing(fresh.includes("tropes"))}
      >
        <TagInput
          label={t("book.panel.tropes")}
          value={book.tropes}
          onChange={(tropes) => void save({ tropes })}
          suggestions={suggestions}
        />
      </div>
    </div>
  );
}

function DeleteBook({
  book,
  series,
  onFailed,
}: {
  book: Book;
  series?: Series;
  onFailed: () => void;
}) {
  const t = useT();
  const { deleteBook } = useBookActions();
  const closePanel = useContext(OverlayClose);
  const [asking, setAsking] = useState(false);

  async function confirm() {
    try {
      await deleteBook(book.id);
      closePanel?.();
      return true;
    } catch {
      onFailed();
      return false;
    }
  }

  return (
    <div className="flex justify-end border-t border-mist pt-5">
      <button type="button" onClick={() => setAsking(true)} className="btn-primary">
        <TrashIcon size={18} />
        {t("book.panel.delete.button")}
      </button>
      {asking && (
        <ConfirmDialog
          title={t("book.panel.delete.title", { title: book.title })}
          text={
            series
              ? t("book.panel.delete.textSeries", { series: series.title })
              : t("book.panel.delete.text")
          }
          cancelLabel={t("book.panel.delete.cancel")}
          confirmLabel={t("book.panel.delete.confirm")}
          onCancel={() => setAsking(false)}
          onConfirm={confirm}
          onConfirmed={() => true}
        />
      )}
    </div>
  );
}

function PanelContent({
  book,
  series,
  onReview,
}: {
  book: Book;
  series?: Series;
  onReview?: () => void;
}) {
  const t = useT();
  const { save, toast, show, dismiss } = useBookAutosave(book.id);
  const { books } = useBooks();
  const { series: seriesList } = useSeriesList();
  const commitAnnotation = useCallback(
    (text: string) => save({ annotation: text.trim() === "" ? null : text }, { optimistic: false }),
    [save],
  );
  const annotation = useDraft("annotation", book.annotation ?? "", commitAnnotation);
  const [fresh, setFresh] = useState<DraftField[]>([]);
  const genresField = useRef<HTMLDivElement>(null);
  const tropesField = useRef<HTMLDivElement>(null);
  const annotationField = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (fresh.length === 0) return;
    const timer = window.setTimeout(() => setFresh([]), FRESH_FIELD_MS);
    return () => window.clearTimeout(timer);
  }, [fresh]);

  const target = { genres: book.genres, tropes: book.tropes, annotation: annotation.value };
  const knownTropes = [
    ...books.flatMap((item) => item.tropes),
    ...seriesList.flatMap((item) => item.tropes),
  ];

  function applyFill(suggestions: BookSuggestion[]) {
    const changes = changesFor(target, suggestions);
    const applied = Object.keys(changes) as DraftField[];
    if (applied.length === 0) return;
    void save(changes);
    setFresh(applied);
  }

  const focusField = useCallback((field: DraftField) => {
    const fieldRefs = { genres: genresField, tropes: tropesField, annotation: annotationField };
    fieldRefs[field].current?.querySelector<HTMLElement>("textarea, input, button")?.focus();
  }, []);

  const inSeries = Boolean(book.seriesId);
  const aiFill = (
    <BookAIFill
      title={book.title}
      author={book.author}
      target={target}
      inSeries={inSeries}
      knownTropes={knownTropes}
      onApply={applyFill}
      onFocusField={focusField}
    />
  );

  return (
    <div className="flex flex-col gap-6 pb-6">
      <TitleBlock book={book} save={save} />
      <BookProperties book={book} save={save} />
      {series ? (
        <SeriesTags book={book} series={series} />
      ) : (
        <div className="flex flex-col gap-5 border-t border-mist pt-5">
          {!inSeries && aiFill}
          <OwnTags
            book={book}
            save={save}
            fresh={fresh}
            genresRef={genresField}
            tropesRef={tropesField}
          />
        </div>
      )}
      <div className="flex flex-col gap-5 border-t border-mist pt-5">
        {inSeries && aiFill}
        <div
          ref={annotationField}
          data-ai-filled={fresh.includes("annotation") || undefined}
          className={freshRing(fresh.includes("annotation"))}
        >
          <Annotation draft={annotation} />
        </div>
      </div>
      <div className="border-t border-mist pt-5">
        <BookLinks links={book.links} onChange={(links) => void save({ links })} />
      </div>
      <div className="border-t border-mist pt-5">
        <BookImpressions book={book} save={save} onReview={onReview} />
      </div>
      <DeleteBook
        book={book}
        series={series}
        onFailed={() => show({ tone: "error", text: t("book.panel.deleteFailed") })}
      />
      <Toast toast={toast} onDismiss={dismiss} />
    </div>
  );
}

let placeholderShowing = false;

export function BookPanelLoading() {
  const t = useT();
  const router = useRouter();
  const { id } = useParams<{ id: string }>();
  const book = useCachedBooks()?.find((item) => item.id === id);
  const series = useCachedSeriesList()?.find((item) => item.id === book?.seriesId);

  useEffect(() => {
    placeholderShowing = true;
    return () => {
      placeholderShowing = false;
    };
  }, []);

  return (
    <Drawer
      label={book?.title ?? t("shell.titles.book")}
      header={<PanelHeader book={book} series={series} />}
      onClose={() => router.back()}
      tall
      lightScrim
      className="md:w-[460px] lg:w-[500px]"
    >
      <PanelSkeleton />
    </Drawer>
  );
}

export function BookPanel({ id, closeBy }: { id: string; closeBy: CloseBy }) {
  const t = useT();
  const router = useRouter();
  const pathname = usePathname();
  const { user, status } = useRequireAuth();
  const { book, error, isLoading, reload } = useBook(id);
  const { series: seriesList } = useSeriesList();
  const { register, flushAll } = useFlushRegistry();
  const review = useSearchParams().has(REVIEW_PARAM);
  const [reviewReady, setReviewReady] = useState(false);
  const shown = useRef(false);

  const close = useCallback(() => {
    if (closeBy === "back") router.back();
    else router.replace("/library");
  }, [closeBy, router]);

  const here = pathname === `/books/${id}`;

  useEffect(() => {
    if (!review || !here || status !== "authenticated") return;
    let live = true;
    void reload().then(() => {
      if (live) setReviewReady(true);
    });
    return () => {
      live = false;
    };
  }, [review, here, status, reload]);

  const reviewed = useCallback(() => {
    window.history.replaceState(null, "", pathname);
  }, [pathname]);

  useEffect(() => {
    if (!here) return;
    if (shown.current) void reload();
    shown.current = true;
  }, [here, reload]);

  if (status !== "authenticated" || !user || !here) return null;

  const notFound = error instanceof ApiError && error.status === 404;
  const series = book?.seriesId ? seriesList.find((item) => item.id === book.seriesId) : undefined;

  return (
    <Drawer
      label={book?.title ?? t("shell.titles.book")}
      header={<PanelHeader book={book} series={series} />}
      beforeClose={flushAll}
      appear={!placeholderShowing}
      onClose={() => {
        close();
        return true;
      }}
      tall
      lightScrim
      className="md:w-[460px] lg:w-[500px]"
    >
      <FlushContext.Provider value={register}>
        {isLoading && !book && <PanelSkeleton />}
        {notFound && (
          <div className="flex flex-col items-start gap-3 py-6">
            <h2 className="text-2xl font-semibold">{t("book.notFound.title")}</h2>
            <p className="text-muted">{t("book.panel.notFoundText")}</p>
            <button type="button" onClick={close} className="btn-primary">
              {t("shell.close")}
            </button>
          </div>
        )}
        {error && !notFound && !book && (
          <ErrorState
            title={t("book.loadFailed.title")}
            text={t("book.loadFailed.text")}
            onRetry={reload}
          />
        )}
        {book && !notFound && (
          <PanelContent
            key={book.id}
            book={book}
            series={series}
            onReview={review && reviewReady && !error ? reviewed : undefined}
          />
        )}
      </FlushContext.Provider>
    </Drawer>
  );
}
