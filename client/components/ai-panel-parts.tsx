import type { ReactNode } from "react";
import { SparkleIcon } from "@/components/icons";

export function AIBadge() {
  return (
    <span
      aria-hidden="true"
      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-navy text-beige"
    >
      <SparkleIcon size={18} />
    </span>
  );
}

export function AIThinking({
  heading,
  cancel,
  stop,
  onCancel,
}: {
  heading: string;
  cancel: string;
  stop: string;
  onCancel: () => void;
}) {
  return (
    <div role="status" aria-busy="true" className="flex animate-fade-in flex-col gap-3 p-4">
      <span className="flex items-center gap-3">
        <AIBadge />
        <span className="font-semibold">{heading}</span>
      </span>
      <span aria-hidden="true" className="h-3 w-11/12 animate-pulse rounded-full bg-mist" />
      <span aria-hidden="true" className="h-3 w-3/4 animate-pulse rounded-full bg-mist" />
      <span aria-hidden="true" className="h-3 w-1/2 animate-pulse rounded-full bg-mist" />
      <button type="button" aria-label={stop} onClick={onCancel} className="btn-outline self-start">
        {cancel}
      </button>
    </div>
  );
}

export function AIUnsure({
  heading,
  hint,
  retry,
  onRetry,
  hide,
}: {
  heading: string;
  hint: string;
  retry: string;
  onRetry: () => void;
  hide: ReactNode;
}) {
  return (
    <div role="status" className="flex animate-fade-in flex-col gap-3 p-4">
      <span className="flex items-start gap-3">
        <AIBadge />
        <span className="flex flex-col">
          <span className="font-semibold">{heading}</span>
          <span className="text-sm text-muted">{hint}</span>
        </span>
      </span>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={onRetry} className="btn-outline">
          {retry}
        </button>
        {hide}
      </div>
    </div>
  );
}
