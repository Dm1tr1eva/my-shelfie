"use client";

import { useEffect, useId, useRef, useState } from "react";
import { AutoTextarea } from "@/components/auto-textarea";
import { CheckIcon, SparkleIcon, XIcon } from "@/components/icons";
import { LookupSources } from "@/components/lookup-sources";
import { ApiError } from "@/lib/api";
import {
  DRAFT_INPUT_MAX,
  draftAnnotation,
  withDraft,
  type FoundBook,
} from "@/lib/annotation-draft";
import { useLocale, useT } from "@/lib/i18n";
import { translateError } from "@/lib/i18n/server-errors";
import type { LookupSource } from "@/lib/series-lookup";
import { useExit } from "@/lib/use-exit";

type Review = {
  state: "review";
  found: FoundBook;
  sources: LookupSource[];
  text: string;
  extending: boolean;
};

type DraftState =
  | { state: "idle" }
  | { state: "thinking" }
  | { state: "failed"; reason: string; retry: boolean }
  | { state: "unsure" }
  | Review;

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

function Suggestion({
  review,
  onEdit,
  onAccept,
  onReject,
}: {
  review: Review;
  onEdit: (text: string) => void;
  onAccept: () => Promise<unknown>;
  onReject: () => void;
}) {
  const t = useT();
  const [saving, setSaving] = useState(false);
  const heading = t(review.extending ? "book.panel.ai.extended" : "book.panel.ai.written");

  function accept() {
    setSaving(true);
    void onAccept();
  }

  return (
    <section aria-label={heading} className="flex animate-fade-in flex-col">
      <div className="flex flex-col gap-3 p-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <p className="text-sm text-ink-soft">
            {t("book.panel.ai.found", { title: review.found.title, author: review.found.author })}
          </p>
          <LookupSources sources={review.sources} />
        </div>
        <div className="flex items-center gap-3">
          <Badge />
          <div>
            <p aria-live="polite" className="font-serif text-xl leading-tight font-semibold">
              {heading}
            </p>
            <p className="text-sm text-muted">{t("book.panel.ai.hint")}</p>
          </div>
        </div>
      </div>
      <div className="flex items-start gap-3 border-t border-page bg-note px-4 py-3 shadow-[inset_3px_0_0_var(--color-burgundy)]">
        <AutoTextarea
          aria-label={t("book.panel.ai.suggested")}
          value={review.text}
          maxLength={DRAFT_INPUT_MAX}
          onChange={(event) => onEdit(event.target.value)}
          className="min-w-0 flex-1 rounded-card border border-mist bg-card px-3 py-2.5 text-sm leading-relaxed"
        />
        <span className="flex shrink-0 flex-col gap-1.5 md:flex-row">
          <button
            type="button"
            aria-label={t("book.panel.ai.accept")}
            disabled={saving || review.text.trim() === ""}
            onClick={accept}
            className="inline-flex h-11 w-11 items-center justify-center rounded-control border border-navy bg-navy text-page hover:opacity-90 active:opacity-80 disabled:opacity-50 disabled:hover:opacity-50 md:h-9 md:w-9"
          >
            <CheckIcon size={18} />
          </button>
          <button
            type="button"
            aria-label={t("book.panel.ai.reject")}
            disabled={saving}
            onClick={onReject}
            className="inline-flex h-11 w-11 items-center justify-center rounded-control border border-mist bg-card text-ink hover:border-slate hover:bg-beige active:bg-mist disabled:opacity-50 md:h-9 md:w-9"
          >
            <XIcon size={18} />
          </button>
        </span>
      </div>
      <p className="border-t border-page bg-page px-4 py-3 text-sm text-muted">
        {t("book.panel.ai.wrong")}
      </p>
    </section>
  );
}

function DraftPanel({
  draft,
  onCancel,
  onRetry,
  onEdit,
  onAccept,
  onFinishing,
  onClosed,
}: {
  draft: Exclude<DraftState, { state: "idle" }>;
  onCancel: () => void;
  onRetry: () => void;
  onEdit: (text: string) => void;
  onAccept: () => Promise<unknown>;
  onFinishing: () => void;
  onClosed: () => void;
}) {
  const t = useT();
  const panel = useRef<HTMLDivElement>(null);
  const { leaving, leaveThen, onAnimationEnd } = useExit(panel, onClosed);

  function close(action?: () => void) {
    if (leaving) return;
    action?.();
    onFinishing();
    leaveThen();
  }

  const hide = (
    <button type="button" onClick={() => close()} className="btn-outline">
      {t("book.panel.ai.hide")}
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
      {draft.state === "thinking" && (
        <div role="status" aria-busy="true" className="flex animate-fade-in flex-col gap-3 p-4">
          <span className="flex items-center gap-3">
            <Badge />
            <span className="font-semibold">{t("book.panel.ai.writing")}</span>
          </span>
          <span aria-hidden="true" className="h-3 w-11/12 animate-pulse rounded-full bg-mist" />
          <span aria-hidden="true" className="h-3 w-3/4 animate-pulse rounded-full bg-mist" />
          <span aria-hidden="true" className="h-3 w-1/2 animate-pulse rounded-full bg-mist" />
          <button
            type="button"
            aria-label={t("book.panel.ai.stop")}
            onClick={() => close(onCancel)}
            className="btn-outline self-start"
          >
            {t("book.panel.ai.cancel")}
          </button>
        </div>
      )}

      {draft.state === "failed" && (
        <div className="flex animate-fade-in flex-col gap-3 p-4">
          <p role="alert" className="font-semibold text-ink">
            {draft.reason}
          </p>
          <div className="flex flex-wrap gap-2">
            {draft.retry && (
              <button type="button" onClick={onRetry} className="btn-outline">
                {t("book.panel.ai.retry")}
              </button>
            )}
            {hide}
          </div>
        </div>
      )}

      {draft.state === "unsure" && (
        <div role="status" className="flex animate-fade-in flex-col gap-3 p-4">
          <span className="flex items-start gap-3">
            <Badge />
            <span className="flex flex-col">
              <span className="font-semibold">{t("book.panel.ai.unsure")}</span>
              <span className="text-sm text-muted">{t("book.panel.ai.unsureHint")}</span>
            </span>
          </span>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={onRetry} className="btn-outline">
              {t("book.panel.ai.retry")}
            </button>
            {hide}
          </div>
        </div>
      )}

      {draft.state === "review" && (
        <Suggestion
          review={draft}
          onEdit={onEdit}
          onAccept={async () => {
            onFinishing();
            await onAccept();
            close();
          }}
          onReject={() => close()}
        />
      )}
    </div>
  );
}

export function AnnotationAI({
  title,
  author,
  annotation,
  onAccept,
}: {
  title: string;
  author: string;
  annotation: string;
  onAccept: (text: string) => Promise<unknown>;
}) {
  const t = useT();
  const locale = useLocale();
  const hintId = useId();
  const [draft, setDraft] = useState<DraftState>({ state: "idle" });
  const [finishing, setFinishing] = useState(false);
  const asked = useRef<AbortController | null>(null);
  const translate = useRef(t);
  const tooLong = annotation.trim().length > DRAFT_INPUT_MAX;

  useEffect(() => {
    translate.current = t;
  });

  useEffect(() => () => asked.current?.abort(), []);

  function stop() {
    asked.current?.abort();
    asked.current = null;
  }

  function ask() {
    stop();
    const request = new AbortController();
    asked.current = request;
    const own = annotation.trim();
    setDraft({ state: "thinking" });
    draftAnnotation(
      { title, authors: [author], locale, ...(own !== "" && { annotation: own }) },
      request.signal,
    )
      .then((result) => {
        if (request.signal.aborted) return;
        setDraft(
          result.result === "draft"
            ? {
                state: "review",
                found: result.foundAs,
                sources: result.sources,
                text: result.text,
                extending: own !== "",
              }
            : { state: "unsure" },
        );
      })
      .catch((err) => {
        if (request.signal.aborted) return;
        const limited = err instanceof ApiError && err.status === 429;
        setDraft({
          state: "failed",
          reason: limited
            ? translate.current("book.panel.ai.limit")
            : translateError(err, translate.current),
          retry: !limited,
        });
      });
  }

  return (
    <>
      <button
        type="button"
        disabled={draft.state === "thinking" || finishing || tooLong}
        aria-describedby={tooLong ? hintId : undefined}
        onClick={ask}
        className="inline-flex min-h-11 items-center gap-2 self-start rounded-pill border border-navy bg-navy px-4 text-sm font-semibold text-beige hover:opacity-90 active:opacity-80 disabled:opacity-50 disabled:hover:opacity-50 md:min-h-10"
      >
        <SparkleIcon size={16} />
        {t("book.panel.ai.write")}
      </button>
      {tooLong && (
        <p id={hintId} className="text-sm text-muted">
          {t("book.panel.ai.tooLong")}
        </p>
      )}
      {draft.state !== "idle" && (
        <DraftPanel
          draft={draft}
          onCancel={stop}
          onRetry={ask}
          onEdit={(text) =>
            setDraft((current) => (current.state === "review" ? { ...current, text } : current))
          }
          onAccept={() =>
            draft.state === "review"
              ? onAccept(withDraft(annotation, draft.text))
              : Promise.resolve()
          }
          onFinishing={() => setFinishing(true)}
          onClosed={() => {
            setFinishing(false);
            setDraft({ state: "idle" });
          }}
        />
      )}
    </>
  );
}
