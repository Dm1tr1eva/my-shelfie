"use client";

import { useState } from "react";
import { BookCover } from "@/components/book-cover";
import type { Book } from "@/lib/books";
import { useT } from "@/lib/i18n";
import { translateError } from "@/lib/i18n/server-errors";
import { missingNumbers } from "@/lib/series-lookup";
import { useSeriesActions, type Series } from "@/lib/series";

export function SlotList({ series, books }: { series: Series; books: Book[] }) {
  const t = useT();
  const { updateSeries } = useSeriesActions();
  const [expected, setExpected] = useState(series.expected);
  const [pending, setPending] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const numbers = missingNumbers({ ...series, expected }, books);

  if (numbers.length === 0) return null;

  async function wait(number: number) {
    setPending(number);
    setError(null);
    const next = [...expected, { number, source: "manual" as const }];
    try {
      await updateSeries(series.id, { expected: next });
      setExpected(next);
    } catch (err) {
      setError(translateError(err, t));
    } finally {
      setPending(null);
    }
  }

  return (
    <section aria-label={t("add.slot.missing")} className="flex flex-col gap-2">
      <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-muted">
        {t("add.slot.missing")}
      </h3>
      <ul className="overflow-hidden rounded-card bg-note">
        {numbers.map((number) => {
          const entry = expected.find((item) => item.number === number);
          const when = entry?.expectedYear
            ? t("add.slot.announced", { year: entry.expectedYear })
            : entry
              ? t("add.slot.waiting")
              : t("add.slot.noDate");

          return (
            <li
              key={number}
              className="grid grid-cols-[2rem_2.5rem_minmax(0,1fr)] items-center gap-x-3 gap-y-2 border-b border-mist px-3 py-3 last:border-b-0 sm:grid-cols-[2rem_2.5rem_minmax(0,1fr)_auto] sm:px-4"
            >
              <span className="num text-sm text-ink-soft">#{number}</span>
              <BookCover title={t("add.slot.unknownTitle")} size="sm" />
              <div className="min-w-0">
                <p className="font-semibold leading-snug">{t("add.slot.unknownTitle")}</p>
                <p className="text-sm text-muted">
                  {series.title} · {when}
                </p>
              </div>
              {!entry && (
                <button
                  type="button"
                  disabled={pending !== null}
                  onClick={() => void wait(number)}
                  className="col-start-3 sm:col-start-4 sm:row-start-1 inline-flex min-h-10 items-center justify-self-start rounded-pill border border-slate bg-card px-4 text-sm font-semibold text-navy hover:bg-beige disabled:opacity-50"
                >
                  {t("add.slot.wait")}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {error && (
        <p role="alert" className="text-sm font-semibold text-burgundy">
          {t("add.slot.waitFailed")} {error}
        </p>
      )}
    </section>
  );
}
