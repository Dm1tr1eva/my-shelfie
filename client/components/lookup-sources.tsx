"use client";

import { useT } from "@/lib/i18n";
import type { LookupSource } from "@/lib/series-lookup";

export function LookupSources({ sources }: { sources: LookupSource[] }) {
  const t = useT();
  if (sources.length === 0) return null;

  return (
    <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
      {t("add.place.according")}
      {sources.slice(0, 2).map((source) => (
        <a
          key={source.url}
          href={source.url}
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-pill border border-mist bg-card px-2 py-0.5 font-semibold text-navy hover:bg-beige active:bg-mist"
        >
          {source.domain}
        </a>
      ))}
    </p>
  );
}
