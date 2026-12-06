"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { AIBadge, AIThinking } from "@/components/ai-panel-parts";
import { AlertCircleIcon, CheckIcon, SparkleIcon } from "@/components/icons";
import { LookupSources } from "@/components/lookup-sources";
import { AISuggestionRow } from "@/components/series-ai-fill";
import { ApiError } from "@/lib/api";
import { draftAnnotation, type DraftField, type FoundBook } from "@/lib/annotation-draft";
import {
  bookSuggestionsFor,
  fillableFields,
  type BookSuggestion,
  type FillTarget,
} from "@/lib/book-fill";
import { useLocale, useT } from "@/lib/i18n";
import { useDomain } from "@/lib/i18n/domain";
import { translateError } from "@/lib/i18n/server-errors";
import type { LookupSource } from "@/lib/series-lookup";
import { useExit } from "@/lib/use-exit";

type FillState =
  | { state: "idle" }
  | { state: "thinking"; fields: DraftField[] }
  | { state: "failed"; reason: string }
  | { state: "unsure" }
  | { state: "limit" }
  | { state: "nothing"; found: FoundBook; fields: DraftField[] }
  | {
      state: "review";
      found: FoundBook;
      sources: LookupSource[];
      pending: BookSuggestion[];
      decided: DraftField[];
    };

type Bar = "hidden" | "shown" | "leaving";

type Props = {
  title: string;
  author: string;
  target: FillTarget;
  inSeries: boolean;
  knownTropes: string[];
  onApply: (suggestions: BookSuggestion[]) => void;
  onFocusField: (field: DraftField) => void;
};

function useFieldList() {
  const t = useT();
  const locale = useLocale();
  return (fields: DraftField[]) =>
    new Intl.ListFormat(locale, { type: "conjunction" }).format(
      fields.map((field) => t(`book.panel.ai.fields.${field}`)),
    );
}

function AIAlert({
  line,
  hint,
  alert = false,
  children,
}: {
  line: string;
  hint?: string;
  alert?: boolean;
  children: ReactNode;
}) {
  return (
    <div role={alert ? "alert" : "status"} className="flex animate-fade-in flex-col gap-3 p-4">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 shrink-0 text-burgundy">
          <AlertCircleIcon size={20} />
        </span>
        <div className="flex flex-col gap-0.5">
          <p className="font-semibold text-ink">{line}</p>
          {hint && <p className="text-sm text-muted">{hint}</p>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 pl-8">{children}</div>
    </div>
  );
}

function useDescribe() {
  const t = useT();
  const domain = useDomain();

  return (suggestion: BookSuggestion) => {
    switch (suggestion.kind) {
      case "genres":
        return {
          label: t("book.genres.label"),
          value: suggestion.genres.map(domain.genre).join(", "),
          genres: suggestion.genres,
        };
      case "tropes":
        return {
          label: t("book.panel.tropes"),
          value: suggestion.tropes.join(", "),
          chips: suggestion.tropes,
        };
      case "annotation":
        return {
          label: t("book.panel.annotation"),
          value: suggestion.text,
          sources: [],
          named: true,
        };
    }
  };
}

function animates(node: HTMLElement | null) {
  if (!node) return false;
  const name = getComputedStyle(node).animationName;
  return Boolean(name) && name !== "none";
}

function useStickyBar(
  head: React.RefObject<HTMLElement | null>,
  bar: React.RefObject<HTMLElement | null>,
  watching: boolean,
) {
  const [state, setState] = useState<Bar>("hidden");

  useEffect(() => {
    const node = head.current;
    if (!watching || !node || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => {
      const away = !entry.isIntersecting && entry.boundingClientRect.top < window.innerHeight / 2;
      setState((current) => {
        if (away) return "shown";
        if (current === "shown" && animates(bar.current)) return "leaving";
        return "hidden";
      });
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [head, bar, watching]);

  function onAnimationEnd(event: React.AnimationEvent<HTMLElement>) {
    if (event.target === event.currentTarget) {
      setState((current) => (current === "leaving" ? "hidden" : current));
    }
  }

  return { bar: watching ? state : "hidden", onAnimationEnd };
}

export function BookAIFill({
  title,
  author,
  target,
  inSeries,
  knownTropes,
  onApply,
  onFocusField,
}: Props) {
  const t = useT();
  const locale = useLocale();
  const fieldList = useFieldList();
  const describe = useDescribe();
  const hintId = useId();
  const [fill, setFill] = useState<FillState>({ state: "idle" });
  const asked = useRef<AbortController | null>(null);
  const overLimit = useRef(false);
  const latest = useRef({ target, knownTropes });
  const card = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLParagraphElement>(null);
  const barNode = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const afterClose = useRef<DraftField | "button" | null>(null);
  const { leaving, leaveThen, onAnimationEnd } = useExit(card, () => setFill({ state: "idle" }));
  const sticky = useStickyBar(head, barNode, fill.state === "review");

  useEffect(() => {
    latest.current = { target, knownTropes };
  });

  useEffect(() => () => asked.current?.abort(), []);

  const fields = fillableFields(target, inSeries);

  useEffect(() => {
    if (fill.state !== "idle" || afterClose.current === null) return;
    const focus = afterClose.current;
    afterClose.current = null;
    if (focus === "button") button.current?.focus();
    else onFocusField(focus);
  }, [fill.state, onFocusField]);

  useEffect(() => {
    if (fill.state === "idle" || document.activeElement !== document.body) return;
    if (fill.state === "review") heading.current?.focus();
    else card.current?.querySelector<HTMLButtonElement>("button")?.focus();
  }, [fill.state]);

  function ask() {
    if (overLimit.current) {
      setFill({ state: "limit" });
      return;
    }
    const wanted = fillableFields(latest.current.target, inSeries);
    if (wanted.length === 0) {
      close();
      return;
    }
    asked.current?.abort();
    const request = new AbortController();
    asked.current = request;
    setFill({ state: "thinking", fields: wanted });
    draftAnnotation({ title, authors: [author], locale, fields: wanted }, request.signal).then(
      (draft) => {
        if (request.signal.aborted) return;
        if (draft.result !== "draft") {
          setFill({ state: "unsure" });
          return;
        }
        const pending = bookSuggestionsFor(
          latest.current.target,
          wanted,
          draft,
          latest.current.knownTropes,
        );
        if (pending.length > 0) {
          setFill({
            state: "review",
            found: draft.foundAs,
            sources: draft.sources,
            pending,
            decided: [],
          });
          return;
        }
        const stillEmpty = fillableFields(latest.current.target, inSeries).filter((field) =>
          wanted.includes(field),
        );
        if (stillEmpty.length === 0) close();
        else setFill({ state: "nothing", found: draft.foundAs, fields: stillEmpty });
      },
      (error: unknown) => {
        if (request.signal.aborted) return;
        if (error instanceof ApiError && error.status === 429) {
          overLimit.current = true;
          setFill({ state: "limit" });
          return;
        }
        setFill({ state: "failed", reason: translateError(error, t) });
      },
    );
  }

  function close(focus: DraftField | "button" = "button", action?: () => void) {
    if (leaving) return;
    action?.();
    afterClose.current = focus;
    leaveThen();
  }

  function cancel() {
    close("button", () => {
      asked.current?.abort();
      asked.current = null;
    });
  }

  function remove(suggestion: BookSuggestion) {
    setFill((current) =>
      current.state === "review"
        ? { ...current, pending: current.pending.filter((item) => item !== suggestion) }
        : current,
    );
  }

  function decide(suggestion: BookSuggestion) {
    if (fill.state !== "review") return;
    const decided = [...fill.decided, suggestion.kind];
    const open = (item: BookSuggestion) => !decided.includes(item.kind);
    const at = fill.pending.indexOf(suggestion);
    const next =
      fill.pending.slice(at + 1).find(open) ?? fill.pending.slice(0, at).reverse().find(open);
    if (next) {
      const accepts = card.current?.querySelectorAll<HTMLButtonElement>("[data-ai-accept]");
      accepts?.[fill.pending.indexOf(next)]?.focus();
    }
    setFill({ ...fill, decided });
  }

  if (fill.state === "idle") {
    if (fields.length === 0) return null;
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <button
          ref={button}
          type="button"
          onClick={ask}
          aria-describedby={hintId}
          className="btn-outline min-h-11 border-navy bg-transparent px-4 text-sm md:min-h-[38px]"
        >
          <SparkleIcon size={16} />
          {t("book.panel.ai.fill")}
        </button>
        <p id={hintId} className="text-sm text-muted">
          {t("book.panel.ai.willFill", { fields: fieldList(fields) })}
        </p>
      </div>
    );
  }

  const hide = (
    <button
      type="button"
      onClick={() => close()}
      className="inline-flex min-h-11 items-center rounded-pill px-3 font-semibold text-navy transition-colors hover:bg-beige active:bg-mist md:min-h-9"
    >
      {t("book.panel.ai.hide")}
    </button>
  );

  const retry = (
    <button type="button" onClick={ask} className="btn-outline md:min-h-9">
      {t("book.panel.ai.retry")}
    </button>
  );

  const undecided =
    fill.state === "review" ? fill.pending.filter((item) => !fill.decided.includes(item.kind)) : [];

  const acceptAll = () => {
    if (undecided.length === 0) return close();
    close(undecided[0].kind, () => onApply(undecided));
  };

  return (
    <div
      ref={card}
      onAnimationEnd={onAnimationEnd}
      className={`overflow-clip rounded-card border border-mist bg-input-strong ${
        leaving ? "animate-fade-out" : "animate-fade-in"
      }`}
    >
      {fill.state === "thinking" && (
        <AIThinking
          heading={t("book.panel.ai.looking", { fields: fieldList(fill.fields) })}
          cancel={t("book.panel.ai.cancel")}
          stop={t("book.panel.ai.stop")}
          onCancel={cancel}
        />
      )}

      {fill.state === "failed" && (
        <AIAlert line={fill.reason} alert>
          {retry}
          {hide}
        </AIAlert>
      )}

      {fill.state === "unsure" && (
        <AIAlert line={t("book.panel.ai.unsure")} hint={t("book.panel.ai.unsureHint")}>
          {retry}
          {hide}
        </AIAlert>
      )}

      {fill.state === "limit" && (
        <AIAlert line={t("book.panel.ai.limit")} hint={t("book.panel.ai.limitHint")} alert>
          {hide}
        </AIAlert>
      )}

      {fill.state === "nothing" && (
        <AIAlert
          line={t("book.panel.ai.nothing")}
          hint={t("book.panel.ai.nothingHint", {
            title: fill.found.title,
            author: fill.found.author,
            fields: fieldList(fill.fields),
          })}
        >
          {hide}
        </AIAlert>
      )}

      {fill.state === "review" && (
        <section
          aria-label={t("series.page.ai.heading", { count: undecided.length })}
          className="flex animate-fade-in flex-col"
        >
          <div className="sticky top-0 z-10 h-0">
            {sticky.bar !== "hidden" && (
              <div
                ref={barNode}
                onAnimationEnd={sticky.onAnimationEnd}
                className={`absolute inset-x-0 top-0 flex items-center gap-1.5 border-b border-mist bg-input-strong px-3 py-2 shadow-[0_8px_16px_-12px_rgb(46_24_25/0.45)] ${
                  sticky.bar === "leaving" ? "animate-fade-out" : "animate-fade-in"
                }`}
              >
                <span
                  aria-hidden="true"
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-control bg-navy text-beige"
                >
                  <SparkleIcon size={14} />
                </span>
                <span className="min-w-0 flex-1 truncate text-sm font-semibold whitespace-nowrap">
                  {t("book.panel.ai.bar", { count: undecided.length })}
                </span>
                <button
                  type="button"
                  aria-label={t("series.page.ai.rejectAll")}
                  onClick={() => close()}
                  className="btn-outline min-h-11 px-2.5 text-xs md:min-h-9 md:text-sm"
                >
                  <span className="md:hidden">{t("book.panel.ai.rejectShort")}</span>
                  <span className="hidden md:inline">{t("series.page.ai.rejectAll")}</span>
                </button>
                <button
                  type="button"
                  aria-label={t("series.page.ai.acceptAll")}
                  onClick={acceptAll}
                  className="btn-primary min-h-11 gap-1.5 px-2.5 text-xs md:min-h-9 md:text-sm"
                >
                  <CheckIcon size={16} />
                  <span className="md:hidden">{t("book.panel.ai.acceptShort")}</span>
                  <span className="hidden md:inline">{t("series.page.ai.acceptAll")}</span>
                </button>
              </div>
            )}
          </div>
          <div ref={head} className="flex flex-col gap-3 p-4">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <p className="text-sm text-ink-soft">
                {t("book.panel.ai.found", { title: fill.found.title, author: fill.found.author })}
              </p>
              <LookupSources sources={fill.sources} />
            </div>
            <div className="flex items-start gap-3">
              <AIBadge />
              <div>
                <p
                  ref={heading}
                  tabIndex={-1}
                  aria-live="polite"
                  className="font-serif text-xl leading-tight font-semibold"
                >
                  {t("series.page.ai.heading", { count: undecided.length })}
                </p>
                <p className="text-sm text-muted">{t("book.panel.ai.hint")}</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => close()} className="btn-outline px-4 text-sm">
                {t("series.page.ai.rejectAll")}
              </button>
              <button type="button" onClick={acceptAll} className="btn-primary px-4 text-sm">
                <CheckIcon size={18} />
                {t("series.page.ai.acceptAll")}
              </button>
            </div>
          </div>
          <ul>
            {fill.pending.map((suggestion) => {
              const last = undecided.length === 1 && undecided[0] === suggestion;
              return (
                <AISuggestionRow
                  key={suggestion.kind}
                  {...describe(suggestion)}
                  stacked
                  onAccept={() => {
                    onApply([suggestion]);
                    if (last) afterClose.current = suggestion.kind;
                    else decide(suggestion);
                  }}
                  onReject={() => {
                    if (!last) decide(suggestion);
                  }}
                  onDone={() => remove(suggestion)}
                  leaveAll={last ? () => close(afterClose.current ?? "button") : null}
                />
              );
            })}
          </ul>
          <p className="flex items-center gap-2 border-t border-page bg-page px-4 py-3 text-sm text-muted">
            <AlertCircleIcon size={14} />
            {t("book.panel.ai.wrong")}
          </p>
        </section>
      )}
    </div>
  );
}
