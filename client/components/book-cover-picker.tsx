"use client";

import { useEffect, useId, useRef, useState } from "react";
import { BookCover } from "@/components/book-cover";
import { CheckIcon } from "@/components/icons";
import { apiFetch } from "@/lib/api";
import { SEARCH_MIN_LENGTH, type BookSearchResult } from "@/lib/book-search";
import type { Book } from "@/lib/books";
import { useT } from "@/lib/i18n";
import { isHttpUrl } from "@/lib/links";
import { useExit } from "@/lib/use-exit";

const QUERY_MAX = 200;
const TABS = ["google", "link", "none"] as const;

type Tab = (typeof TABS)[number];
type Found = { state: "searching" } | { state: "failed" } | { state: "done"; covers: string[] };
type Check =
  | { state: "idle" }
  | { state: "invalid" }
  | { state: "checking"; url: string }
  | { state: "loaded"; url: string }
  | { state: "failed"; url: string };

export type CoverChoice = string | null;

function queryOf(book: Book) {
  return `${book.title} ${book.author}`.trim().slice(0, QUERY_MAX);
}

function isGoogleCover(url: string) {
  try {
    return /^books\.google\./.test(new URL(url).hostname);
  } catch {
    return false;
  }
}

function tabOf(coverUrl?: string): Tab {
  if (!coverUrl) return "none";
  return isGoogleCover(coverUrl) ? "google" : "link";
}

function useGoogleCovers(book: Book) {
  const query = queryOf(book);
  const [found, setFound] = useState<Found>(
    query.length >= SEARCH_MIN_LENGTH ? { state: "searching" } : { state: "done", covers: [] },
  );

  useEffect(() => {
    if (query.length < SEARCH_MIN_LENGTH) return;
    let current = true;

    apiFetch<{ results: BookSearchResult[] }>(`/api/books/search?q=${encodeURIComponent(query)}`)
      .then((body) => {
        if (!current) return;
        const covers = [
          ...new Set(body.results.flatMap((result) => (result.coverUrl ? [result.coverUrl] : []))),
        ];
        setFound({ state: "done", covers });
      })
      .catch(() => {
        if (current) setFound({ state: "failed" });
      });

    return () => {
      current = false;
    };
  }, [query]);

  return found;
}

function GoogleCovers({
  book,
  found,
  picked,
  onPick,
}: {
  book: Book;
  found: Found;
  picked?: string;
  onPick: (cover: string) => void;
}) {
  const t = useT();
  const covers = found.state === "done" ? found.covers : [];

  return (
    <div className="flex flex-col gap-2.5">
      {found.state === "searching" && (
        <p role="status" className="text-sm text-muted">
          {t("book.panel.cover.searching")}
        </p>
      )}
      {found.state === "failed" && (
        <p className="text-sm text-muted">{t("book.panel.cover.failed")}</p>
      )}
      {found.state === "done" && covers.length === 0 && (
        <p className="text-sm text-muted">{t("book.panel.cover.none")}</p>
      )}
      {covers.length > 0 && (
        <>
          <p className="text-xs font-semibold uppercase tracking-[0.06em] text-muted">
            {t("book.panel.cover.found", { count: covers.length })}
          </p>
          <ul className="flex flex-wrap gap-4 p-2">
            {covers.map((cover, index) => {
              const chosen = cover === picked;
              return (
                <li key={cover}>
                  <button
                    type="button"
                    aria-label={t("book.panel.cover.thumb", { number: index + 1 })}
                    aria-pressed={chosen}
                    onClick={() => onPick(cover)}
                    className={`relative block rounded-cover hover:-translate-y-0.5 focus-visible:outline-offset-[6px] ${
                      chosen ? "ring-2 ring-navy ring-offset-2 ring-offset-input-strong" : ""
                    }`}
                  >
                    <BookCover url={cover} title={book.title} size="md" />
                    {chosen && (
                      <span
                        aria-hidden="true"
                        className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-navy text-page ring-2 ring-input-strong"
                      >
                        <CheckIcon size={12} />
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
      <div className="flex justify-end">
        {/* eslint-disable-next-line @next/next/no-img-element -- the Google mark must be shown unaltered, not re-encoded by the optimizer */}
        <img
          src="/powered-by-google.png"
          alt={t("book.panel.cover.poweredBy")}
          width={62}
          height={30}
          className="h-4 w-auto"
        />
      </div>
    </div>
  );
}

function LinkCover({
  text,
  check,
  onText,
  onCheck,
  onLoad,
  onError,
}: {
  text: string;
  check: Check;
  onText: (text: string) => void;
  onCheck: (text: string) => void;
  onLoad: (url: string) => void;
  onError: (url: string) => void;
}) {
  const t = useT();
  const fieldId = useId();
  const statusId = useId();
  const pasted = useRef(false);
  const image = "url" in check ? check.url : undefined;
  const problem = check.state === "invalid" || check.state === "failed";

  return (
    <div className="flex flex-col gap-2">
      <label
        htmlFor={fieldId}
        className="text-xs font-semibold uppercase tracking-[0.06em] text-muted"
      >
        {t("book.panel.cover.url")}
      </label>
      <input
        id={fieldId}
        type="url"
        inputMode="url"
        placeholder="https://"
        value={text}
        aria-invalid={problem}
        aria-describedby={statusId}
        onPaste={() => {
          pasted.current = true;
        }}
        onChange={(event) => {
          onText(event.target.value);
          if (pasted.current) {
            pasted.current = false;
            onCheck(event.target.value);
          }
        }}
        onBlur={(event) => onCheck(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            onCheck(event.currentTarget.value);
          }
        }}
        className={`field bg-input-strong text-sm ${problem ? "border-burgundy" : ""}`}
      />
      <div className="flex items-center gap-3 pt-1.5">
        {image && (
          // eslint-disable-next-line @next/next/no-img-element -- the address is checked by loading it as it is; next/image would fetch it through the optimizer instead
          <img
            key={image}
            src={image}
            alt=""
            width={48}
            height={72}
            hidden={check.state !== "loaded"}
            onLoad={() => onLoad(image)}
            onError={() => onError(image)}
            className="aspect-[2/3] w-12 shrink-0 rounded-cover object-cover shadow-cover"
          />
        )}
        <p id={statusId} role="status" className="text-sm text-muted">
          {check.state === "checking" && t("book.panel.cover.checking")}
          {check.state === "loaded" && t("book.panel.cover.loaded")}
          {check.state === "failed" && t("book.panel.cover.loadFailed")}
          {check.state === "invalid" && t("book.links.startWithHttps")}
        </p>
      </div>
    </div>
  );
}

export function CoverPicker({
  book,
  onPreview,
  onSave,
  onClosed,
}: {
  book: Book;
  onPreview: (choice: CoverChoice) => void;
  onSave: (coverUrl: CoverChoice) => Promise<boolean>;
  onClosed: () => void;
}) {
  const t = useT();
  const baseId = useId();
  const card = useRef<HTMLElement>(null);
  const tabs = useRef<Partial<Record<Tab, HTMLButtonElement | null>>>({});
  const current = book.coverUrl ?? null;
  const [startTab] = useState(() => tabOf(book.coverUrl));
  const [tab, setTab] = useState<Tab>(startTab);
  const [picked, setPicked] = useState(startTab === "google" ? book.coverUrl : undefined);
  const [text, setText] = useState(startTab === "link" ? (book.coverUrl ?? "") : "");
  const [check, setCheck] = useState<Check>(
    startTab === "link" && book.coverUrl
      ? { state: "checking", url: book.coverUrl }
      : { state: "idle" },
  );
  const [saving, setSaving] = useState(false);
  const [cancelled, setCancelled] = useState(false);
  const found = useGoogleCovers(book);
  const { leaving, leave, onAnimationEnd } = useExit(card, onClosed);

  const choice: CoverChoice = cancelled
    ? current
    : tab === "none"
      ? null
      : tab === "google"
        ? (picked ?? current)
        : check.state === "loaded"
          ? check.url
          : current;

  useEffect(() => {
    onPreview(choice);
  }, [choice, onPreview]);

  const cancelLater = useRef(cancel);
  useEffect(() => {
    cancelLater.current = cancel;
  });

  useEffect(() => {
    tabs.current[startTab]?.focus();

    function onEscape(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      const modals = document.querySelectorAll('[aria-modal="true"]');
      if ([...modals].some((modal) => !modal.contains(card.current))) return;
      const focus = document.activeElement;
      const inCard = card.current?.contains(focus) ?? false;
      const nowhere = !focus || focus === document.body || focus.getAttribute("role") === "dialog";
      if (!inCard && !nowhere) return;
      event.preventDefault();
      cancelLater.current();
    }
    document.addEventListener("keydown", onEscape, true);
    return () => document.removeEventListener("keydown", onEscape, true);
  }, [startTab]);

  function cancel() {
    if (saving) return;
    setCancelled(true);
    leave();
  }

  function select(next: Tab) {
    setTab(next);
    tabs.current[next]?.focus();
  }

  function onTabKey(event: React.KeyboardEvent) {
    const index = TABS.indexOf(tab);
    const next =
      event.key === "ArrowRight"
        ? TABS[(index + 1) % TABS.length]
        : event.key === "ArrowLeft"
          ? TABS[(index + TABS.length - 1) % TABS.length]
          : event.key === "Home"
            ? TABS[0]
            : event.key === "End"
              ? TABS[TABS.length - 1]
              : undefined;
    if (!next) return;
    event.preventDefault();
    select(next);
  }

  function checkLink(value: string) {
    const address = value.trim();
    if (address === "") setCheck({ state: "idle" });
    else if (!isHttpUrl(address)) setCheck({ state: "invalid" });
    else if (!("url" in check) || check.url !== address) {
      setCheck({ state: "checking", url: address });
    }
  }

  async function save() {
    if (tab === "link" && unchecked) {
      checkLink(text);
      return;
    }
    if (choice === current) {
      leave();
      return;
    }
    setSaving(true);
    const saved = await onSave(choice);
    setSaving(false);
    if (saved) leave();
  }

  const address = text.trim();
  const unchecked = address !== "" && !("url" in check && check.url === address);
  const linkBlocked =
    tab === "link" &&
    (check.state === "checking" || check.state === "invalid" || check.state === "failed");
  const reachable =
    tab === "link" || (tab === "google" && found.state === "done" && found.covers.length > 0);

  return (
    <section
      ref={card}
      aria-label={t("book.panel.cover.change")}
      onAnimationEnd={onAnimationEnd}
      className={`flex flex-col gap-3.5 rounded-card border border-mist bg-input-strong p-3.5 ${
        leaving ? "animate-fade-out" : "animate-fade-in"
      }`}
    >
      <div
        role="tablist"
        aria-label={t("book.panel.cover.change")}
        className="@container flex rounded-pill bg-page p-[3px]"
      >
        {TABS.map((name) => {
          const selected = name === tab;
          return (
            <button
              key={name}
              ref={(node) => {
                tabs.current[name] = node;
              }}
              type="button"
              role="tab"
              id={`${baseId}-tab-${name}`}
              aria-selected={selected}
              aria-controls={`${baseId}-panel`}
              tabIndex={selected ? 0 : -1}
              onClick={() => select(name)}
              onKeyDown={onTabKey}
              className={`min-h-[34px] min-w-0 flex-auto whitespace-nowrap rounded-pill px-2 text-[13px] @max-[17rem]:px-1.5 @max-[17rem]:text-xs ${
                selected
                  ? "bg-navy font-semibold text-page focus-visible:outline-offset-2"
                  : "font-medium text-ink hover:bg-beige active:bg-mist"
              }`}
            >
              <span className="sr-only @min-[22rem]:not-sr-only">
                {t(`book.panel.cover.tabs.${name}`)}
              </span>
              <span aria-hidden="true" className="@min-[22rem]:hidden">
                {t(`book.panel.cover.tabsShort.${name}`)}
              </span>
            </button>
          );
        })}
      </div>

      <div
        role="tabpanel"
        id={`${baseId}-panel`}
        aria-labelledby={`${baseId}-tab-${tab}`}
        tabIndex={reachable ? undefined : 0}
        className="rounded-control"
      >
        {tab === "google" && (
          <GoogleCovers book={book} found={found} picked={picked} onPick={setPicked} />
        )}
        {tab === "link" && (
          <LinkCover
            text={text}
            check={check}
            onText={setText}
            onCheck={checkLink}
            onLoad={(url) => setCheck({ state: "loaded", url })}
            onError={(url) => setCheck({ state: "failed", url })}
          />
        )}
        {tab === "none" && (
          <div className="flex items-center gap-3.5">
            <BookCover title={book.title} size="md" />
            <p className="text-sm text-muted">{t("book.panel.cover.plain")}</p>
          </div>
        )}
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-page pt-3">
        <button type="button" onClick={cancel} disabled={saving} className="btn-outline">
          {t("book.panel.cover.cancel")}
        </button>
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving || linkBlocked}
          className="btn-primary"
        >
          {t("book.panel.cover.save")}
        </button>
      </div>
    </section>
  );
}
