"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { BookCover } from "@/components/book-cover";
import { LookupSources } from "@/components/lookup-sources";
import { Select } from "@/components/select";
import type { AddPlan, PlannedBook } from "@/lib/add-books";
import { shelfMatcher, type ShelfMatch } from "@/lib/book-match";
import type { Book, NewBook, Ownership } from "@/lib/books";
import { useT } from "@/lib/i18n";
import { useDomain } from "@/lib/i18n/domain";
import { translateError } from "@/lib/i18n/server-errors";
import {
  editionNote,
  findOwnSeries,
  lookUpSeries,
  type LookupBook,
  type LookupFoundAs,
  type LookupResult,
} from "@/lib/series-lookup";
import type { ExpectedBook, Series } from "@/lib/series";
import { HaveWant, PickRow, ShelfMark, ShelfNote, authorOf, newBookFrom, type Pick } from "./pick";
import { useSeriesCovers, type CoverMemory, type CoverRequests } from "./use-series-covers";

type Lookup =
  | { state: "loading" }
  | { state: "done"; result: LookupResult }
  | { state: "failed"; reason: string | null };

type Choice = "this" | "other" | "standalone";

type Where =
  | { kind: "guess" }
  | { kind: "new"; title: string; number: string }
  | { kind: "standalone" }
  | { kind: "library"; seriesId: string; number: string };

type FoundSeries = Extract<LookupResult, { result: "series" }>;

function parseNumber(text: string) {
  if (text.trim() === "") return undefined;
  const value = Number(text.replace(",", "."));
  return Number.isFinite(value) && value > 0 ? value : null;
}

function whereAfter(result: LookupResult, title: string): Where {
  if (result.result === "series" && result.confidence === "low") {
    return { kind: "new", title, number: result.number ? String(result.number) : "1" };
  }
  return { kind: "standalone" };
}

function ChoiceButton({
  pressed,
  onClick,
  children,
}: {
  pressed: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={`inline-flex min-h-11 items-center rounded-pill border px-4 text-sm font-semibold md:text-base ${
        pressed
          ? "border-navy bg-navy text-page hover:opacity-90 active:opacity-80"
          : "border-slate bg-card text-navy hover:bg-beige active:bg-mist"
      }`}
    >
      {children}
    </button>
  );
}

function RadioCard({
  checked,
  onSelect,
  label,
  hint,
  children,
}: {
  checked: boolean;
  onSelect: () => void;
  label: string;
  hint: string;
  children?: React.ReactNode;
}) {
  return (
    <div
      className={`rounded-card border-2 p-4 transition-colors ${
        checked
          ? "border-navy bg-card"
          : "border-transparent bg-note hover:border-mist active:bg-beige"
      }`}
    >
      <label className="flex cursor-pointer items-start gap-3">
        <input
          type="radio"
          name="add-where"
          checked={checked}
          onChange={onSelect}
          className="mt-1 h-5 w-5 shrink-0 accent-navy"
        />
        <span className="flex flex-col">
          <span className="font-semibold">{label}</span>
          <span className="text-sm text-ink-soft">{hint}</span>
        </span>
      </label>
      {checked && children && <div className="mt-3 pl-8">{children}</div>}
    </div>
  );
}

function TakenNote({ number }: { number: number | undefined }) {
  const t = useT();
  if (number === undefined) return null;
  return <p className="text-sm text-muted">{t("add.place.numberTaken", { number })}</p>;
}

function FoundAs({ book }: { book: LookupFoundAs | undefined }) {
  const t = useT();
  if (!book) return null;
  return (
    <p className="text-xs text-muted">
      {t("add.place.foundAs", { title: book.title, author: book.author })}
    </p>
  );
}

function EditionNote({ book }: { book: LookupBook }) {
  const t = useT();
  const note = editionNote(book);
  if (!note) return null;
  const text =
    note.kind !== "announced"
      ? t(`add.place.${note.kind}`)
      : note.year !== undefined
        ? t("add.place.announced", { year: note.year })
        : t("add.place.announcedPlain");
  return <p className="text-sm text-muted">{text}</p>;
}

function NumberField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const t = useT();
  return (
    <label className="flex w-28 shrink-0 flex-col gap-1">
      <span className="text-xs text-ink-soft">{t("add.where.number")}</span>
      <input
        inputMode="decimal"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="field"
      />
    </label>
  );
}

export function PlaceStep({
  pick,
  series,
  books,
  saving,
  error,
  covers,
  coverRequests,
  onOwnership,
  onBack,
  onSave,
}: {
  pick: Pick;
  series: Series[];
  books: Book[];
  saving: boolean;
  error: React.ReactNode;
  covers: CoverMemory;
  coverRequests: CoverRequests;
  onOwnership: (ownership: Ownership) => void;
  onBack: () => void;
  onSave: (plan: AddPlan) => void;
}) {
  const t = useT();
  const d = useDomain();
  const canLookUp = pick.authors.length > 0;
  const [lookup, setLookup] = useState<Lookup>(
    canLookUp ? { state: "loading" } : { state: "done", result: { result: "unknown" } },
  );
  const [choice, setChoice] = useState<Choice>("this");
  const [where, setWhere] = useState<Where>({ kind: "standalone" });
  const [extras, setExtras] = useState<Map<number, Ownership | null>>(new Map());
  const controller = useRef<AbortController | null>(null);
  const translate = useRef(t);

  useEffect(() => {
    translate.current = t;
  }, [t]);

  useEffect(() => {
    if (!canLookUp) return;
    const request = new AbortController();
    controller.current = request;

    lookUpSeries(
      {
        title: pick.title,
        subtitle: pick.subtitle,
        authors: pick.authors,
        googleVolumeId: pick.googleVolumeId,
      },
      request.signal,
    )
      .then((result) => {
        if (request.signal.aborted) return;
        setLookup({ state: "done", result });
        setWhere(whereAfter(result, pick.title));
      })
      .catch((err) => {
        if (request.signal.aborted) return;
        setLookup({ state: "failed", reason: translateError(err, translate.current) });
      });

    return () => request.abort();
  }, [canLookUp, pick.title, pick.subtitle, pick.authors, pick.googleVolumeId]);

  function cancelLookup() {
    controller.current?.abort();
    setLookup({ state: "failed", reason: null });
  }

  const result = lookup.state === "done" ? lookup.result : null;
  const found: FoundSeries | null = result?.result === "series" ? result : null;
  const confident = found !== null && found.confidence !== "low";
  const own = found ? findOwnSeries(series, found.series, pick.authors) : undefined;
  const ownNumbers = new Set(
    books
      .filter((book) => own && book.seriesId === own.id)
      .map((book) => book.seriesNumber)
      .filter((n): n is number => n !== undefined),
  );
  function taken(seriesId: string | undefined, number: number | null | undefined) {
    if (!seriesId || number === null || number === undefined) return undefined;
    return books.some((book) => book.seriesId === seriesId && book.seriesNumber === number)
      ? number
      : undefined;
  }
  const unknownAuthor = t("add.search.unknownAuthor");
  const author = authorOf(pick, unknownAuthor);
  const showCard = confident && lookup.state === "done";
  const showWhere = lookup.state !== "loading" && (!showCard || choice === "other");
  const others = found ? found.series.books.filter((book) => book.number !== found.number) : [];
  const match = useMemo(() => shelfMatcher(books, series), [books, series]);
  const matched = new Map(
    others.flatMap((book): [number, ShelfMatch][] => {
      if (!found || ownNumbers.has(book.number)) return [];
      const shelfMatch = match(
        { title: book.title, authors: pick.authors },
        found.series.name,
        own?.id,
      );
      return shelfMatch ? [[book.number, shelfMatch]] : [];
    }),
  );
  const onShelf = (number: number) =>
    ownNumbers.has(number) || Boolean(matched.get(number)?.strong);
  const coverTitles =
    showCard && choice === "this"
      ? others.filter((book) => !onShelf(book.number)).map((book) => book.title)
      : [];
  const coverOf = useSeriesCovers(coverTitles, author, covers, coverRequests);
  const anyCover = others.some((book) => coverOf(book.title) !== undefined);

  function markOf(book: LookupBook): Ownership | null {
    if (extras.has(book.number)) return extras.get(book.number) ?? null;
    return book.released ? null : "wanted";
  }

  function seriesTargetFrom(
    lookupFound: FoundSeries,
    adding: Set<number | undefined>,
  ): AddPlan["target"] {
    const expected: ExpectedBook[] = lookupFound.series.books
      .filter((book) => !book.released && !onShelf(book.number) && !adding.has(book.number))
      .map((book) => ({
        number: book.number,
        ...(book.expectedYear !== undefined && { expectedYear: book.expectedYear }),
        source: "ai" as const,
      }));
    if (own) return { kind: "existing", series: own, addExpected: expected };
    return {
      kind: "new",
      data: {
        title: lookupFound.series.name,
        author,
        status: lookupFound.series.status,
        ...(expected.length > 0 && { expected }),
      },
    };
  }

  function plan(): AddPlan | null {
    const main = (number?: number): PlannedBook => newBookFrom(pick, unknownAuthor, number);

    if (showCard && found && choice === "this") {
      const extraBooks: NewBook[] = others.flatMap((book) => {
        const ownership = markOf(book);
        if (!ownership || onShelf(book.number)) return [];
        const cover = coverOf(book.title);
        return [
          {
            title: book.title,
            author,
            ownership,
            seriesNumber: book.number,
            ...(cover && { coverUrl: cover.coverUrl, googleVolumeId: cover.volumeId }),
            ...(cover?.year !== undefined && { year: cover.year }),
          },
        ];
      });
      const books = [main(found.number), ...extraBooks];
      const adding = new Set(books.map((book) => book.seriesNumber));
      return { target: seriesTargetFrom(found, adding), books };
    }
    if (showCard && choice === "standalone") return { target: { kind: "none" }, books: [main()] };

    if (where.kind === "standalone") return { target: { kind: "none" }, books: [main()] };
    if (where.kind === "guess" && found) {
      const target: AddPlan["target"] = own
        ? { kind: "existing", series: own, addExpected: [] }
        : { kind: "new", data: { title: found.series.name, author } };
      return { target, books: [main(found.number)] };
    }
    if (where.kind === "new") {
      const number = parseNumber(where.number);
      if (where.title.trim() === "" || number === null) return null;
      return {
        target: { kind: "new", data: { title: where.title.trim(), author } },
        books: [main(number)],
      };
    }
    if (where.kind === "library") {
      const target = series.find((item) => item.id === where.seriesId);
      const number = parseNumber(where.number);
      if (!target || number === null) return null;
      return {
        target: { kind: "existing", series: target, addExpected: [] },
        books: [main(number)],
      };
    }
    return null;
  }

  const ready = plan();
  const count = ready?.books.length ?? 1;
  const offerGuess = showWhere && found !== null && found.confidence === "low";

  return (
    <div className="flex min-h-full flex-col gap-5">
      <PickRow pick={pick} onOwnership={onOwnership} />

      {lookup.state === "loading" && (
        <div
          role="status"
          aria-busy="true"
          className="flex items-center justify-between gap-3 rounded-card border border-mist p-4"
        >
          <span className="flex flex-col gap-2">
            <span className="font-semibold">{t("add.place.looking")}</span>
            <span aria-hidden="true" className="h-3 w-48 animate-pulse rounded-full bg-mist" />
          </span>
          <button
            type="button"
            aria-label={t("add.place.stopLooking")}
            onClick={cancelLookup}
            className="btn-outline"
          >
            {t("add.place.cancel")}
          </button>
        </div>
      )}

      {showCard && found && (
        <section
          aria-label={found.series.name}
          className="flex flex-col gap-3 rounded-card border border-mist bg-input-strong p-4 md:p-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <p className="text-sm text-ink-soft">
              {found.number !== undefined
                ? t("add.place.numberInSeries", { number: found.number })
                : t("add.place.inSeries")}
            </p>
            <LookupSources sources={found.sources} />
          </div>
          <FoundAs book={found.foundAs} />
          <h3 className="font-serif text-[26px] font-semibold leading-tight md:text-[28px]">
            {found.series.name}
          </h3>
          {choice === "this" && <TakenNote number={taken(own?.id, found.number)} />}
          <p className="text-sm text-ink-soft">
            {[
              author,
              t("add.place.books", { count: found.series.books.length }),
              d.seriesStatus(found.series.status).toLowerCase(),
            ].join(" · ")}
          </p>
          {own && (
            <p className="chip self-start border border-navy text-navy">
              {t("add.place.alreadyYours")}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <ChoiceButton pressed={choice === "this"} onClick={() => setChoice("this")}>
              {t("add.place.yes")}
            </ChoiceButton>
            <ChoiceButton
              pressed={choice === "other"}
              onClick={() => {
                setChoice("other");
                setWhere({ kind: "new", title: "", number: "" });
              }}
            >
              {t("add.place.another")}
            </ChoiceButton>
            <ChoiceButton pressed={choice === "standalone"} onClick={() => setChoice("standalone")}>
              {t("add.place.standalone")}
            </ChoiceButton>
          </div>
        </section>
      )}

      {showCard && found && choice === "this" && others.length > 0 && (
        <section aria-label={t("add.place.othersHeading")} className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-muted">
              {t("add.place.othersHeading")}
            </h3>
            {anyCover && (
              // eslint-disable-next-line @next/next/no-img-element -- the Google mark must be shown unaltered, not re-encoded by the optimizer
              <img
                src="/powered-by-google.png"
                alt={t("add.search.poweredBy")}
                width={62}
                height={30}
                className="h-4 w-auto"
              />
            )}
          </div>
          <ul className="overflow-hidden rounded-card bg-note">
            {others.map((book) => (
              <li
                key={book.number}
                className="grid grid-cols-[2rem_48px_minmax(0,1fr)] items-center gap-x-3 gap-y-2 border-b border-mist px-3 py-3 last:border-b-0 sm:grid-cols-[2rem_56px_minmax(0,1fr)_auto] sm:px-4"
              >
                <span className="num text-sm text-ink-soft">#{book.number}</span>
                <BookCover title={book.title} url={coverOf(book.title)?.coverUrl} small reveal />
                <div className="min-w-0">
                  <p className="font-semibold leading-snug">{book.title}</p>
                  <EditionNote book={book} />
                  {matched.get(book.number)?.strong === false && (
                    <p className="text-sm text-ink-soft">
                      <ShelfNote book={matched.get(book.number)!.book} busy={saving} />
                    </p>
                  )}
                </div>
                <div className="col-start-3 sm:col-start-4 sm:row-start-1">
                  {ownNumbers.has(book.number) ? (
                    <span className="text-sm text-muted">{t("add.place.onShelf")}</span>
                  ) : matched.get(book.number)?.strong ? (
                    <ShelfMark book={matched.get(book.number)!.book} busy={saving} />
                  ) : (
                    <HaveWant
                      value={markOf(book)}
                      label={book.title}
                      onChange={(value) =>
                        setExtras((current) => {
                          const next = new Map(current);
                          next.set(book.number, value);
                          return next;
                        })
                      }
                    />
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {showWhere && (
        <fieldset className="flex flex-col gap-3">
          <legend className="sr-only">{t("add.where.heading")}</legend>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p aria-hidden="true" className="font-semibold">
              {t("add.where.heading")}
            </p>
            {offerGuess && (
              <span className="chip border border-burgundy text-xs font-semibold text-burgundy">
                {t("add.where.notSure")}
              </span>
            )}
          </div>
          {lookup.state === "failed" && lookup.reason && (
            <p role="alert" className="text-sm text-ink-soft">
              {t("add.where.lookupFailed", { reason: lookup.reason })}
            </p>
          )}
          {result?.result === "unknown" && canLookUp && (
            <p className="text-sm text-ink-soft">{t("add.where.notFound")}</p>
          )}
          {result?.result === "standalone" && <LookupSources sources={result.sources} />}
          {!showCard && result && result.result !== "unknown" && <FoundAs book={result.foundAs} />}

          {offerGuess && found && (
            <RadioCard
              checked={where.kind === "guess"}
              onSelect={() => setWhere({ kind: "guess" })}
              label={
                found.number !== undefined
                  ? t("add.where.guess", { title: found.series.name, number: found.number })
                  : t("add.where.guessPlain", { title: found.series.name })
              }
              hint={t("add.where.guessHint")}
            >
              {taken(own?.id, found.number) !== undefined && (
                <TakenNote number={taken(own?.id, found.number)} />
              )}
            </RadioCard>
          )}
          <RadioCard
            checked={where.kind === "new"}
            onSelect={() => setWhere({ kind: "new", title: pick.title, number: "1" })}
            label={t("add.where.newSeries")}
            hint={t("add.where.newSeriesHint")}
          >
            {where.kind === "new" && (
              <div className="flex gap-3">
                <label className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="text-xs text-ink-soft">{t("add.where.seriesName")}</span>
                  <input
                    value={where.title}
                    maxLength={200}
                    onChange={(event) => setWhere({ ...where, title: event.target.value })}
                    className="field"
                  />
                </label>
                <NumberField
                  value={where.number}
                  onChange={(number) => setWhere({ ...where, number })}
                />
              </div>
            )}
          </RadioCard>
          <RadioCard
            checked={where.kind === "standalone"}
            onSelect={() => setWhere({ kind: "standalone" })}
            label={t("add.where.standalone")}
            hint={t("add.where.standaloneHint")}
          />
          {series.length > 0 && (
            <RadioCard
              checked={where.kind === "library"}
              onSelect={() =>
                setWhere({ kind: "library", seriesId: own?.id ?? series[0].id, number: "" })
              }
              label={t("add.where.library")}
              hint={t("add.where.libraryHint")}
            >
              {where.kind === "library" && (
                <div className="flex gap-3">
                  <div className="min-w-0 flex-1">
                    <Select
                      label={t("add.where.pickSeries")}
                      className="text-sm"
                      value={where.seriesId}
                      onChange={(seriesId) => setWhere({ ...where, seriesId })}
                      options={series.map((item) => ({ value: item.id, label: item.title }))}
                    />
                  </div>
                  <NumberField
                    value={where.number}
                    onChange={(number) => setWhere({ ...where, number })}
                  />
                </div>
              )}
              {where.kind === "library" && (
                <TakenNote number={taken(where.seriesId, parseNumber(where.number))} />
              )}
            </RadioCard>
          )}
        </fieldset>
      )}

      {error}

      <div className="sticky bottom-0 -mx-5 -mb-4 mt-auto flex items-center justify-between gap-3 border-t border-mist bg-card px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] md:-mx-6 md:px-6">
        <button type="button" disabled={saving} onClick={onBack} className="btn-outline">
          {t("add.where.cancel")}
        </button>
        <button
          type="button"
          disabled={!ready || saving || lookup.state === "loading"}
          onClick={() => ready && onSave(ready)}
          className="btn-primary"
        >
          {saving
            ? t("add.place.adding")
            : count > 1
              ? t("add.place.addMany", { count })
              : t("add.place.addOne")}
        </button>
      </div>
    </div>
  );
}
