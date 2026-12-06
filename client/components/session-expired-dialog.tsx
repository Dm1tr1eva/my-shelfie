"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertCircleIcon, ClockIcon, EyeIcon, EyeOffIcon } from "@/components/icons";
import { ApiError, useAuth } from "@/lib/auth-context";
import { FOCUSABLE } from "@/lib/focusable";
import { useT } from "@/lib/i18n";
import { useExit } from "@/lib/use-exit";

function holdTheRestOfThePage(keep: HTMLElement) {
  const held = [...document.body.children].filter(
    (element): element is HTMLElement =>
      element instanceof HTMLElement && element !== keep && !element.inert,
  );
  held.forEach((element) => {
    element.inert = true;
  });
  return () =>
    held.forEach((element) => {
      element.inert = false;
    });
}

function swallowEscape(event: KeyboardEvent) {
  if (event.key !== "Escape") return;
  event.preventDefault();
  event.stopImmediatePropagation();
}

export function SessionExpiredDialog() {
  const { returning, signInAgain, switchAccount } = useAuth();
  const t = useT();
  const titleId = useId();
  const textId = useId();
  const passwordId = useId();
  const emailId = useId();
  const errorId = useId();
  const [askEmail] = useState(() => !returning);
  const [email, setEmail] = useState(returning?.email ?? "");
  const [password, setPassword] = useState("");
  const [shown, setShown] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failures, setFailures] = useState(0);
  const [pending, setPending] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const emailField = useRef<HTMLInputElement>(null);
  const passwordField = useRef<HTMLInputElement>(null);
  const { leaving, leaveThen, onAnimationEnd } = useExit(box, () => {});

  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const release = root.current ? holdTheRestOfThePage(root.current) : () => {};
    (askEmail ? emailField : passwordField).current?.focus();
    window.addEventListener("keydown", swallowEscape, true);

    return () => {
      window.removeEventListener("keydown", swallowEscape, true);
      release();
      opener?.focus();
    };
  }, [askEmail]);

  useEffect(() => {
    if (failures > 0) passwordField.current?.focus();
  }, [failures]);

  function trapTab(event: React.KeyboardEvent) {
    if (event.key !== "Tab" || !box.current) return;
    const items = [...box.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
      (item) => !item.hidden,
    );
    const first = items[0];
    const last = items[items.length - 1];
    if (!first || !last) {
      event.preventDefault();
      box.current.focus();
    } else if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (pending || leaving) return;

    const address = askEmail ? email.trim() : (returning?.email ?? "");
    if (address === "") {
      emailField.current?.focus();
      return;
    }
    if (password === "") {
      passwordField.current?.focus();
      return;
    }

    setError(null);
    setPending(true);
    box.current?.focus();
    try {
      leaveThen(await signInAgain(address, password));
    } catch (err) {
      setPending(false);
      setPassword("");
      setError(
        err instanceof ApiError && err.status === 401
          ? t(askEmail ? "auth.login.mismatch" : "auth.expired.wrongPassword")
          : t("auth.common.somethingWrong"),
      );
      setFailures((count) => count + 1);
    }
  }

  function another() {
    if (pending || leaving) return;
    setPending(true);
    leaveThen(switchAccount);
  }

  const busy = pending || leaving;

  return createPortal(
    <div
      ref={root}
      onKeyDown={trapTab}
      className="fixed inset-0 z-[80] flex items-end justify-center md:items-center md:px-4"
    >
      <div
        aria-hidden="true"
        className={`absolute inset-0 bg-scrim backdrop-blur-[5px] ${leaving ? "animate-fade-out" : "animate-fade-in"}`}
      />
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={textId}
        tabIndex={-1}
        onAnimationEnd={onAnimationEnd}
        className={`relative flex max-h-dvh w-full flex-col gap-[18px] overflow-y-auto rounded-t-[18px] bg-card px-5 pt-6 pb-[calc(26px+env(safe-area-inset-bottom))] text-ink shadow-modal md:w-[420px] md:rounded-modal md:px-7 md:pt-7 md:pb-[18px] ${leaving ? "animate-sheet-out md:animate-pop-out" : "animate-sheet-in md:animate-pop-in"}`}
      >
        <span className="flex h-[52px] w-[52px] items-center justify-center rounded-full bg-note text-burgundy">
          <ClockIcon size={24} />
        </span>
        <div className="flex flex-col gap-1.5">
          <h2 id={titleId} className="text-2xl font-semibold leading-tight md:text-[26px]">
            {t("auth.expired.title")}
          </h2>
          <p id={textId} className="text-[15px] leading-normal text-muted">
            {t("auth.expired.text")}
          </p>
        </div>

        <form onSubmit={submit} noValidate className="flex flex-col gap-[18px]">
          {askEmail ? (
            <div className="flex flex-col gap-1.5">
              <label htmlFor={emailId} className="text-sm font-semibold">
                {t("auth.common.email")}
              </label>
              <input
                ref={emailField}
                id={emailId}
                type="email"
                value={email}
                autoComplete="username"
                disabled={busy}
                onChange={(event) => {
                  setEmail(event.target.value);
                  setError(null);
                }}
                className="field min-h-12 rounded-[10px] bg-input-strong px-3.5 text-base"
              />
            </div>
          ) : (
            <>
              <input
                type="email"
                name="username"
                autoComplete="username"
                value={returning?.email ?? ""}
                readOnly
                hidden
              />
              <div className="flex items-center gap-3 rounded-card bg-page px-3 py-2.5">
                <span
                  aria-hidden="true"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate font-bold text-ink"
                >
                  {returning?.name.trim().charAt(0).toUpperCase()}
                </span>
                <span className="flex min-w-0 flex-col">
                  <b className="truncate text-sm font-semibold">{returning?.name}</b>
                  <span className="truncate text-[13px] text-muted">{returning?.email}</span>
                </span>
              </div>
            </>
          )}

          <div className="flex flex-col gap-1.5">
            <label htmlFor={passwordId} className="text-sm font-semibold">
              {t("auth.common.password")}
            </label>
            <div className="relative">
              <input
                ref={passwordField}
                id={passwordId}
                type={shown ? "text" : "password"}
                value={password}
                autoComplete="current-password"
                disabled={busy}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? errorId : undefined}
                onChange={(event) => {
                  setPassword(event.target.value);
                  setError(null);
                }}
                className={`min-h-12 w-full rounded-[10px] border-2 bg-input-strong py-2 pr-12 pl-3.5 text-base text-ink transition-colors disabled:opacity-50 ${error ? "border-burgundy" : "border-navy hover:border-ink"}`}
              />
              <button
                type="button"
                aria-label={shown ? t("auth.common.hidePassword") : t("auth.common.showPassword")}
                aria-pressed={shown}
                disabled={busy}
                onClick={() => setShown((current) => !current)}
                className="absolute top-1/2 right-0.5 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-control text-muted hover:bg-page hover:text-ink disabled:opacity-50"
              >
                {shown ? <EyeOffIcon size={20} /> : <EyeIcon size={20} />}
              </button>
            </div>
            {error && (
              <p
                id={errorId}
                role="alert"
                className="flex items-center gap-1.5 text-[13px] font-semibold text-burgundy"
              >
                <AlertCircleIcon size={16} />
                {error}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={busy}
            aria-busy={busy || undefined}
            className="btn-primary min-h-[50px] w-full text-[15px] disabled:cursor-progress disabled:opacity-85"
          >
            {busy && (
              <span
                aria-hidden="true"
                className="h-[18px] w-[18px] rounded-full border-[2.5px] border-card/35 border-t-card motion-safe:animate-spin"
              />
            )}
            {busy ? t("auth.expired.pending") : t("auth.expired.submit")}
          </button>
        </form>

        <div className="flex justify-center">
          <button
            type="button"
            disabled={busy}
            onClick={another}
            className="min-h-11 rounded-control px-2 text-sm font-semibold text-navy hover:text-burgundy hover:underline disabled:opacity-50 disabled:hover:text-navy disabled:hover:no-underline"
          >
            {t("auth.expired.another")}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
