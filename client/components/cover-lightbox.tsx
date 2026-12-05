"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { LargeCover } from "@/components/book-cover";
import { XIcon } from "@/components/icons";
import { useT } from "@/lib/i18n";
import { useExit } from "@/lib/use-exit";

export function CoverLightbox({
  cover,
  title,
  onClose,
}: {
  cover: LargeCover;
  title: string;
  onClose: () => void;
}) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const { leaving, leave, onAnimationEnd } = useExit(box, onClose);
  const [enlarged, setEnlarged] = useState<"loading" | "loaded" | "failed">("loading");
  const leaveLater = useRef(leave);

  useEffect(() => {
    leaveLater.current = leave;
  });

  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    close.current?.focus();

    function onEscape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      leaveLater.current();
    }
    document.addEventListener("keydown", onEscape, true);

    return () => {
      document.removeEventListener("keydown", onEscape, true);
      opener?.focus();
    };
  }, []);

  function onKeyDown(event: React.KeyboardEvent) {
    event.stopPropagation();
    if (event.key !== "Tab") return;
    event.preventDefault();
    close.current?.focus();
  }

  return createPortal(
    <div
      ref={box}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onKeyDown={onKeyDown}
      onClick={(event) => {
        event.stopPropagation();
        if (event.detail > 1) return;
        leave();
      }}
      onAnimationEnd={onAnimationEnd}
      className={`fixed inset-0 z-[55] flex cursor-zoom-out items-center justify-center bg-scrim-strong p-4 ${
        leaving ? "animate-fade-out" : "animate-fade-in"
      }`}
    >
      <div
        className={`relative aspect-[2/3] h-[min(70dvh,calc((100vw_-_2rem)_*_1.5))] ${
          leaving ? "animate-pop-out" : "animate-pop-in"
        }`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- next/image would keep a copy of the cover in Vercel's optimizer, which Google's terms do not allow */}
        <img
          src={cover.src}
          alt={title}
          className="absolute inset-0 h-full w-full rounded-cover object-cover shadow-modal"
        />
        {enlarged !== "failed" && (
          // eslint-disable-next-line @next/next/no-img-element -- next/image would keep a copy of the cover in Vercel's optimizer, which Google's terms do not allow
          <img
            src={cover.enlarged}
            alt=""
            aria-hidden="true"
            onLoad={() => setEnlarged("loaded")}
            onError={() => setEnlarged("failed")}
            className={`absolute inset-0 h-full w-full rounded-cover object-cover transition-opacity ${
              enlarged === "loaded" ? "opacity-100" : "opacity-0"
            }`}
          />
        )}
      </div>
      <button
        ref={close}
        type="button"
        aria-label={t("shell.close")}
        className="btn-round absolute right-4 top-4 focus-visible:outline-page"
      >
        <XIcon size={18} />
      </button>
    </div>,
    document.body,
  );
}
