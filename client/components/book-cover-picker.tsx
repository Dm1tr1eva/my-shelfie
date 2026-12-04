"use client";

import { useEffect, useId, useRef, useState } from "react";
import { BookCover } from "@/components/book-cover";
import { CheckIcon } from "@/components/icons";
import { apiFetch } from "@/lib/api";
import { SEARCH_MIN_LENGTH, type BookSearchResult } from "@/lib/book-search";
import type { Book } from "@/lib/books";
import { useT } from "@/lib/i18n";
import { isHttpUrl } from "@/lib/links";
import { coverChoices, coverQuery } from "@/lib/series-covers";
import { useExit } from "@/lib/use-exit";

const TABS = ["google", "link", "none"] as const;

type Tab = (typeof TABS)[number];
type Found =
  | { state: "searching" }
  | { state: "failed" }
  | { state: "done"; covers: string[]; exact: boolean };
type Check =
  | { state: "idle" }
  | { state: "invalid" }
  | { state: "checking"; url: string }
  | { state: "loaded"; url: string }
  | { state: "failed"; url: string };

export type CoverChoice = string | null;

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

function useGoogleCovers(book: Book): Found {
  const { title, author } = book;
  const query = coverQuery(title, author);
  const [answer, setAnswer] = useState<{ query: string; found: Found } | null>(null);

  useEffect(() => {
    if (query.length < SEARCH_MIN_LENGTH) return;
    let current = true;

    apiFetch<{ results: BookSearchResult[] }>(`/api/books/search?q=${encodeURIComponent(query)}`)
      .then((body) => {
        if (!current) return;
        setAnswer({
          query,
          found: { state: "done", ...coverChoices(body.results, title, author) },
        });
      })
      .catch(() => {
        if (current) setAnswer({ query, found: { state: "failed" } });
      });

    return () => {
      current = false;
    };
  }, [query, title, author]);

  if (query.length < SEARCH_MIN_LENGTH) return { state: "done", covers: [], exact: false };
  return answer?.query === query ? answer.found : { state: "searching" };
}

function GoogleCovers({
  book,
  found,
  chosen,
  busy,
  onPick,
}: {
  book: Book;
  found: Found;
  chosen: CoverChoice;
  busy: boolean;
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
          {found.state === "done" && !found.exact && (
            <p className="text-sm text-muted">{t("book.panel.cover.notExact")}</p>
          )}
          <ul className="flex flex-wrap gap-4 p-2">
            {covers.map((cover, index) => {
              const pressed = cover === chosen;
              return (
                <li key={cover}>
                  <button
                    type="button"
                    aria-label={t("book.panel.cover.thumb", { number: index + 1 })}
                    aria-pressed={pressed}
                    aria-disabled={busy}
                    onClick={() => onPick(cover)}
                    className={`relative block w-20 rounded-cover focus-visible:outline-offset-[6px] aria-disabled:cursor-progress aria-[disabled=false]:hover:-translate-y-0.5 ${
                      pressed ? "ring-2 ring-navy ring-offset-2 ring-offset-input-strong" : ""
                    }`}
                  >
                    <BookCover url={cover} title={book.title} />
                    {pressed && (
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
  busy,
  onText,
  onCheck,
  onLoad,
  onError,
}: {
  text: string;
  check: Check;
  busy: boolean;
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
        readOnly={busy}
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
            width={80}
            height={120}
            hidden={check.state !== "loaded"}
            onLoad={() => onLoad(image)}
            onError={() => onError(image)}
            className="aspect-[2/3] w-20 shrink-0 rounded-cover object-cover shadow-cover"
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
  onSave,
  onClosed,
}: {
  book: Book;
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
  const [text, setText] = useState(startTab === "link" ? (book.coverUrl ?? "") : "");
  const [check, setCheck] = useState<Check>(
    startTab === "link" && book.coverUrl
      ? { state: "checking", url: book.coverUrl }
      : { state: "idle" },
  );
  const [saving, setSaving] = useState<{ cover: CoverChoice } | null>(null);
  const found = useGoogleCovers(book);
  const { leaving, leave, onAnimationEnd } = useExit(card, onClosed);
  const chosen = saving ? saving.cover : current;
  const busy = saving !== null;

  const leaveLater = useRef(leave);
  useEffect(() => {
    leaveLater.current = leave;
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
      leaveLater.current();
    }
    document.addEventListener("keydown", onEscape, true);
    return () => document.removeEventListener("keydown", onEscape, true);
  }, [startTab]);

  async function choose(cover: CoverChoice) {
    if (busy || cover === current) return;
    setSaving({ cover });
    await onSave(cover);
    setSaving(null);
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
    else if (check.state === "loaded" && check.url === address) void choose(address);
    else if (!("url" in check) || check.url !== address) {
      setCheck({ state: "checking", url: address });
    }
  }

  function onLinkLoad(url: string) {
    setCheck({ state: "loaded", url });
    void choose(url);
  }

  const reachable =
    tab === "link" ||
    tab === "none" ||
    (tab === "google" && found.state === "done" && found.covers.length > 0);

  return (
    <section
      ref={card}
      aria-label={t("book.panel.cover.change")}
      aria-busy={busy}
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
          <GoogleCovers
            book={book}
            found={found}
            chosen={chosen}
            busy={busy}
            onPick={(cover) => void choose(cover)}
          />
        )}
        {tab === "link" && (
          <LinkCover
            text={text}
            check={check}
            busy={busy}
            onText={setText}
            onCheck={checkLink}
            onLoad={onLinkLoad}
            onError={(url) => setCheck({ state: "failed", url })}
          />
        )}
        {tab === "none" && (
          <div className="flex flex-col items-start gap-3">
            <div className="flex items-center gap-3.5">
              <div className="w-20 shrink-0">
                <BookCover title={book.title} />
              </div>
              <p className="text-sm text-muted">{t("book.panel.cover.plain")}</p>
            </div>
            <button
              type="button"
              aria-disabled={busy || chosen === null}
              onClick={() => void choose(null)}
              className="btn-outline min-h-9 px-4 text-sm aria-disabled:cursor-default aria-disabled:opacity-50 aria-disabled:hover:bg-card md:min-h-9"
            >
              {t("book.panel.cover.usePlain")}
            </button>
          </div>
        )}
      </div>

      <div className="flex justify-end border-t border-page pt-3">
        <button type="button" onClick={leave} className="btn-outline">
          {t("book.panel.cover.done")}
        </button>
      </div>
    </section>
  );
}
