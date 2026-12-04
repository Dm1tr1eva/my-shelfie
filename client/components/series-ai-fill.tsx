"use client";

import { useRef } from "react";
import { TropeChip } from "@/components/chips";
import { CheckIcon, SparkleIcon, XIcon } from "@/components/icons";
import { LookupSources } from "@/components/lookup-sources";
import { useT } from "@/lib/i18n";
import { useDomain } from "@/lib/i18n/domain";
import type { FillForm, Suggestion } from "@/lib/series-fill";
import { suggestionKey } from "@/lib/series-fill";
import type { LookupSource } from "@/lib/series-lookup";
import { useExit } from "@/lib/use-exit";

export type Found = { name: string; originalName?: string; sources: LookupSource[] };

export type FillState =
  | { state: "idle" }
  | { state: "thinking" }
  | { state: "failed"; reason: string; retry: boolean }
  | { state: "unsure" }
  | { state: "nothing"; found: Found }
  | { state: "review"; found: Found; pending: Suggestion[] };

export function AIFillButton({ disabled, onClick }: { disabled: boolean; onClick: () => void }) {
  const t = useT();
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="inline-flex min-h-10 items-center gap-2 rounded-pill border border-mist/60 px-3.5 text-sm font-semibold text-page hover:bg-page/15 focus-visible:outline-page active:bg-page/25 disabled:opacity-50 disabled:hover:bg-transparent"
    >
      <SparkleIcon size={16} />
      {t("series.page.ai.fill")}
    </button>
  );
}

function useDescribe(form: FillForm) {
  const t = useT();
  const domain = useDomain();

  return (suggestion: Suggestion) => {
    switch (suggestion.kind) {
      case "status":
        return {
          label: t("series.page.form.status"),
          value: domain.seriesStatus(suggestion.status),
        };
      case "total":
        return { label: t("series.page.form.total"), value: String(suggestion.total) };
      case "addExpected":
        return {
          label: t("series.page.form.expected.label"),
          value:
            suggestion.year === undefined
              ? t("series.page.ai.expectedAdd", { number: suggestion.number })
              : t("series.page.ai.expectedAddYear", {
                  number: suggestion.number,
                  year: suggestion.year,
                }),
        };
      case "expectedYear": {
        const old = form.expected.find((entry) => entry.number === suggestion.number)?.year ?? "";
        return {
          label: t("series.page.form.expected.label"),
          value:
            old.trim() === ""
              ? t("series.page.ai.expectedAddYear", {
                  number: suggestion.number,
                  year: suggestion.year,
                })
              : t("series.page.ai.expectedYear", {
                  number: suggestion.number,
                  year: suggestion.year,
                  old: old.trim(),
                }),
        };
      }
      case "removeExpected":
        return {
          label: t("series.page.form.expected.label"),
          value: t(
            suggestion.reason === "book"
              ? "series.page.ai.expectedBook"
              : "series.page.ai.expectedOut",
            { number: suggestion.number },
          ),
        };
      case "age":
        return { label: t("series.page.form.age"), value: `${suggestion.age}+` };
      case "genres":
        return {
          label: t("book.genres.label"),
          value: suggestion.genres.map(domain.genre).join(", "),
        };
      case "tropes":
        return {
          label: t("series.page.form.tropes"),
          value: suggestion.tropes.join(", "),
          chips: suggestion.tropes,
        };
    }
  };
}

function AISuggestionRow({
  label,
  value,
  chips,
  onAccept,
  onDone,
  leaveAll,
}: {
  label: string;
  value: string;
  chips?: string[];
  onAccept: () => void;
  onDone: () => void;
  leaveAll: (() => void) | null;
}) {
  const t = useT();
  const row = useRef<HTMLLIElement>(null);
  const { leaving, leave, onAnimationEnd } = useExit(row, onDone);
  const what = `${label}, ${value}`;

  function resolve(accepted: boolean) {
    if (leaving) return;
    if (accepted) onAccept();
    if (leaveAll) leaveAll();
    else leave();
  }

  return (
    <li
      ref={row}
      onAnimationEnd={onAnimationEnd}
      className={`flex items-center gap-3 border-t border-page bg-note px-4 py-2.5 shadow-[inset_3px_0_0_var(--color-burgundy)] ${
        leaving ? "animate-fade-out" : "animate-fade-in"
      }`}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-0.5 md:grid md:grid-cols-[136px_minmax(0,1fr)] md:items-center md:gap-4">
        <span className="text-sm font-medium text-muted">{label}</span>
        {chips ? (
          <ul className="flex flex-wrap gap-1.5">
            {chips.map((chip) => (
              <li key={chip}>
                <TropeChip trope={chip} />
              </li>
            ))}
          </ul>
        ) : (
          <span className="font-semibold text-ink">{value}</span>
        )}
      </div>
      <span className="flex shrink-0 gap-1.5">
        <button
          type="button"
          aria-label={t("series.page.ai.accept", { what })}
          onClick={() => resolve(true)}
          className="inline-flex h-11 w-11 items-center justify-center rounded-control border border-navy bg-navy text-page hover:opacity-90 active:opacity-80 md:h-9 md:w-9"
        >
          <CheckIcon size={18} />
        </button>
        <button
          type="button"
          aria-label={t("series.page.ai.reject", { what })}
          onClick={() => resolve(false)}
          className="inline-flex h-11 w-11 items-center justify-center rounded-control border border-mist bg-card text-ink hover:border-slate hover:bg-beige active:bg-mist md:h-9 md:w-9"
        >
          <XIcon size={18} />
        </button>
      </span>
    </li>
  );
}

function FoundLine({ found }: { found: Found }) {
  const t = useT();
  const name =
    found.originalName && found.originalName !== found.name
      ? `${found.name} (${found.originalName})`
      : found.name;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <p className="text-sm text-ink-soft">{t("series.page.ai.found", { name })}</p>
      <LookupSources sources={found.sources} />
    </div>
  );
}

function Badge() {
  return (
    <span
      aria-hidden="true"
      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-navy text-beige"
    >
      <SparkleIcon size={18} />
    </span>
  );
}

export function AIFillPanel({
  fill,
  form,
  onCancel,
  onRetry,
  onDismiss,
  onAccept,
  onResolved,
  onAcceptAll,
}: {
  fill: Exclude<FillState, { state: "idle" }>;
  form: FillForm;
  onCancel: () => void;
  onRetry: () => void;
  onDismiss: () => void;
  onAccept: (suggestion: Suggestion) => void;
  onResolved: (suggestion: Suggestion) => void;
  onAcceptAll: () => void;
}) {
  const t = useT();
  const describe = useDescribe(form);
  const panel = useRef<HTMLDivElement>(null);
  const { leaving, leaveThen, onAnimationEnd } = useExit(panel, onDismiss);

  function close(action?: () => void) {
    if (leaving) return;
    action?.();
    leaveThen();
  }

  const hide = (
    <button type="button" onClick={() => close()} className="btn-outline">
      {t("series.page.ai.hide")}
    </button>
  );

  return (
    <div
      ref={panel}
      onAnimationEnd={onAnimationEnd}
      className={`overflow-hidden rounded-card border border-mist bg-input-strong ${
        leaving ? "animate-fade-out" : "animate-fade-in"
      }`}
    >
      {fill.state === "thinking" && (
        <div role="status" aria-busy="true" className="flex animate-fade-in flex-col gap-3 p-4">
          <span className="flex items-center gap-3">
            <Badge />
            <span className="font-semibold">{t("series.page.ai.looking")}</span>
          </span>
          <span aria-hidden="true" className="h-3 w-3/4 animate-pulse rounded-full bg-mist" />
          <span aria-hidden="true" className="h-3 w-11/12 animate-pulse rounded-full bg-mist" />
          <span aria-hidden="true" className="h-3 w-1/2 animate-pulse rounded-full bg-mist" />
          <button
            type="button"
            aria-label={t("series.page.ai.stop")}
            onClick={() => close(onCancel)}
            className="btn-outline self-start"
          >
            {t("series.page.ai.cancel")}
          </button>
        </div>
      )}

      {fill.state === "failed" && (
        <div className="flex animate-fade-in flex-col gap-3 p-4">
          <p role="alert" className="font-semibold text-ink">
            {fill.reason}
          </p>
          <div className="flex flex-wrap gap-2">
            {fill.retry && (
              <button type="button" onClick={onRetry} className="btn-outline">
                {t("series.page.ai.retry")}
              </button>
            )}
            {hide}
          </div>
        </div>
      )}

      {fill.state === "unsure" && (
        <div role="status" className="flex animate-fade-in flex-col gap-3 p-4">
          <span className="flex items-start gap-3">
            <Badge />
            <span className="flex flex-col">
              <span className="font-semibold">{t("series.page.ai.unsure")}</span>
              <span className="text-sm text-muted">{t("series.page.ai.unsureHint")}</span>
            </span>
          </span>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={onRetry} className="btn-outline">
              {t("series.page.ai.retry")}
            </button>
            {hide}
          </div>
        </div>
      )}

      {fill.state === "nothing" && (
        <div role="status" className="flex animate-fade-in flex-col gap-3 p-4">
          <FoundLine found={fill.found} />
          <span className="flex items-center gap-3">
            <Badge />
            <span className="font-semibold">{t("series.page.ai.nothing")}</span>
          </span>
          <div>{hide}</div>
        </div>
      )}

      {fill.state === "review" && (
        <section
          aria-label={t("series.page.ai.heading", { count: fill.pending.length })}
          className="flex animate-fade-in flex-col"
        >
          <div className="flex flex-col gap-3 p-4">
            <FoundLine found={fill.found} />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <Badge />
                <div>
                  <p aria-live="polite" className="font-serif text-xl leading-tight font-semibold">
                    {t("series.page.ai.heading", { count: fill.pending.length })}
                  </p>
                  <p className="text-sm text-muted">{t("series.page.ai.hint")}</p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => close()} className="btn-outline">
                  {t("series.page.ai.rejectAll")}
                </button>
                <button type="button" onClick={() => close(onAcceptAll)} className="btn-primary">
                  <CheckIcon size={18} />
                  {t("series.page.ai.acceptAll")}
                </button>
              </div>
            </div>
          </div>
          <ul>
            {fill.pending.map((suggestion) => {
              const { label, value, chips } = describe(suggestion);
              const last = fill.pending.length === 1;
              return (
                <AISuggestionRow
                  key={suggestionKey(suggestion)}
                  label={label}
                  value={value}
                  chips={chips}
                  onAccept={() => onAccept(suggestion)}
                  onDone={() => onResolved(suggestion)}
                  leaveAll={last ? () => close() : null}
                />
              );
            })}
          </ul>
          <p className="border-t border-page bg-page px-4 py-3 text-sm text-muted">
            {t("series.page.ai.wrong")}
          </p>
        </section>
      )}
    </div>
  );
}
