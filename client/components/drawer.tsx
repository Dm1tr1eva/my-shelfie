"use client";

import {
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  useSyncExternalStore,
  type Ref,
} from "react";
import { createPortal } from "react-dom";
import { XIcon } from "@/components/icons";
import { FOCUSABLE } from "@/lib/focusable";
import { useT } from "@/lib/i18n";
import { OverlayClose, useExit, type ExitDone } from "@/lib/use-exit";

function subscribeToNothing() {
  return () => {};
}

function useOnClient() {
  return useSyncExternalStore(
    subscribeToNothing,
    () => true,
    () => false,
  );
}

export type LeaveThen = (next: ExitDone) => void;

export function Drawer({
  ref,
  label,
  header,
  footer,
  children,
  onClose,
  beforeClose,
  className = "md:w-[420px]",
  tall = false,
  lightScrim = false,
  centered = false,
  appear = true,
}: {
  ref?: Ref<LeaveThen>;
  label: string;
  header: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
  onClose: ExitDone;
  beforeClose?: () => boolean | Promise<boolean>;
  className?: string;
  tall?: boolean;
  lightScrim?: boolean;
  centered?: boolean;
  appear?: boolean;
}) {
  const t = useT();
  const panel = useRef<HTMLDivElement>(null);
  const [entering] = useState(appear);
  const { leaving, leave, leaveThen, onAnimationEnd } = useExit(panel, onClose);
  useImperativeHandle(ref, () => leaveThen);
  const onClient = useOnClient();

  async function requestLeave() {
    if (!beforeClose || (await beforeClose())) leave();
  }

  const requestLater = useRef(requestLeave);

  useEffect(() => {
    requestLater.current = requestLeave;
  });

  useEffect(() => {
    if (!onClient) return;

    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    (panel.current?.querySelector<HTMLElement>("[data-autofocus]") ?? panel.current)?.focus();

    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape" && !event.defaultPrevented) void requestLater.current();
    }
    document.addEventListener("keydown", onKey);

    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      if (opener?.isConnected) {
        opener.focus();
      } else {
        const heading = document.querySelector<HTMLElement>("main h1");
        if (heading) {
          heading.tabIndex = -1;
          heading.focus();
        }
      }
    };
  }, [onClient]);

  function trapTab(event: React.KeyboardEvent) {
    if (event.key !== "Tab" || !panel.current) return;

    const items = [...panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;

    if (!first || !last) {
      event.preventDefault();
    } else if (event.shiftKey && (active === first || active === panel.current)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  if (!onClient) return null;

  return createPortal(
    <div
      className={`fixed inset-0 z-50 flex ${
        centered
          ? "items-stretch md:items-start md:justify-center md:px-6 md:pt-[min(calc(var(--spacing-header)+1rem),8dvh)]"
          : "items-end md:items-stretch md:justify-end"
      }`}
    >
      <div
        aria-hidden="true"
        onClick={() => void requestLeave()}
        className={`absolute inset-0 ${lightScrim ? "bg-scrim-light" : "bg-scrim"} ${leaving ? "animate-fade-out" : entering ? "animate-fade-in" : "animate-still"}`}
      />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        onKeyDown={trapTab}
        onAnimationEnd={onAnimationEnd}
        className={`relative flex w-full flex-col bg-card shadow-modal outline-none ${
          centered
            ? `h-dvh md:h-auto md:max-h-[calc(100dvh-7rem)] md:rounded-modal ${leaving ? "animate-sheet-out md:animate-pop-out" : entering ? "animate-sheet-in md:animate-pop-in" : "animate-still"}`
            : `rounded-t-modal md:h-full md:max-h-none md:rounded-none ${tall ? "h-[calc(100dvh-2rem)]" : "max-h-[92dvh]"} ${leaving ? "animate-sheet-out md:animate-panel-out" : entering ? "animate-sheet-in md:animate-panel-in" : "animate-still"}`
        } ${className}`}
      >
        {!centered && (
          <span
            aria-hidden="true"
            className="mx-auto mt-2 h-1 w-10 rounded-full bg-mist md:hidden"
          />
        )}
        <div className="flex items-center justify-between gap-3 px-5 pt-3 md:px-6 md:pt-6">
          <div className="min-w-0">{header}</div>
          <button
            type="button"
            aria-label={t("shell.close")}
            onClick={() => void requestLeave()}
            className="btn-round shrink-0"
          >
            <XIcon size={18} />
          </button>
        </div>
        <OverlayClose.Provider value={leave}>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 md:px-6">{children}</div>
          {footer && (
            <div className="border-t border-mist px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] md:px-6">
              {footer}
            </div>
          )}
        </OverlayClose.Provider>
      </div>
    </div>,
    document.body,
  );
}
