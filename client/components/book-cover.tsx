"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BookIcon, HeadphonesIcon, TabletIcon } from "@/components/icons";
import type { Format } from "@/lib/catalogue-constants";
import { useDomain } from "@/lib/i18n/domain";

const PAIRS = [
  "bg-burgundy text-page",
  "bg-ink text-page",
  "bg-navy text-page",
  "bg-slate text-ink",
  "bg-mist text-navy",
  "bg-beige text-burgundy",
];

const FORMAT_ICONS: Record<Format, typeof BookIcon> = {
  paper: BookIcon,
  ebook: TabletIcon,
  audio: HeadphonesIcon,
};

export type LargeCover = { src: string; enlarged: string };

const LARGE_COVER_BOX = { width: 400, height: 600 };
const ENLARGED_COVER_BOX = { width: 800, height: 1200 };
const GOOGLE_COVER_PATHS = ["/books/content", "/books/publisher/content"];

function googleCoverOf(url: string) {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (!/^books\.google\./.test(parsed.hostname) || !GOOGLE_COVER_PATHS.includes(parsed.pathname)) {
    return null;
  }
  parsed.searchParams.delete("edge");
  return parsed;
}

function coverSources(url: string, rowSized: boolean) {
  const google = googleCoverOf(url);
  if (!google) return { small: url, large: null };

  const small = google.href;
  if (rowSized) return { small, large: null };

  google.searchParams.set("fife", `w${LARGE_COVER_BOX.width}-h${LARGE_COVER_BOX.height}`);
  return { small, large: google.href };
}

function enlargedOf(large: string) {
  const enlarged = new URL(large);
  enlarged.searchParams.set("fife", `w${ENLARGED_COVER_BOX.width}-h${ENLARGED_COVER_BOX.height}`);
  return enlarged.href;
}

function isSmallerThanLargeBox(image: HTMLImageElement) {
  return image.naturalWidth < LARGE_COVER_BOX.width && image.naturalHeight < LARGE_COVER_BOX.height;
}

function pairFor(title: string) {
  let hash = 0;
  for (const char of title) {
    hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  }
  return PAIRS[hash % PAIRS.length];
}

export function BookCover({
  url,
  title,
  small: rowSized = false,
  number,
  format,
  reveal = false,
  onLargeCover,
}: {
  url?: string;
  title: string;
  small?: boolean;
  number?: number;
  format?: Format;
  reveal?: boolean;
  onLargeCover?: (cover: LargeCover | null) => void;
}) {
  const domain = useDomain();
  const Icon = format ? FORMAT_ICONS[format] : undefined;
  const badgeLabel = format ? domain.formatBook(format) : undefined;
  const { small, large } = url ? coverSources(url, rowSized) : { small: undefined, large: null };
  const [failedLarge, setFailedLarge] = useState<string | null>(null);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const src = large && failedLarge !== large ? large : small;
  const shownLarge = large !== null && loadedSrc === large ? large : null;
  const reportLarge = useRef(onLargeCover);
  const waitsForLoad = reveal || large !== null;

  const fail = useCallback(() => {
    if (large !== null) setFailedLarge(large);
  }, [large]);

  const settle = useCallback(
    (image: HTMLImageElement) => {
      if (src === large && isSmallerThanLargeBox(image)) {
        fail();
        return;
      }
      setLoadedSrc(src ?? null);
    },
    [src, large, fail],
  );

  useEffect(() => {
    const image = imageRef.current;
    if (!waitsForLoad || !image?.complete) return;
    if (image.naturalWidth > 0) settle(image);
    else fail();
  }, [waitsForLoad, settle, fail]);

  useEffect(() => {
    reportLarge.current = onLargeCover;
  }, [onLargeCover]);

  useEffect(() => {
    reportLarge.current?.(
      shownLarge ? { src: shownLarge, enlarged: enlargedOf(shownLarge) } : null,
    );
  }, [shownLarge]);

  const image = src && (
    // eslint-disable-next-line @next/next/no-img-element -- next/image would keep a copy of the cover in Vercel's optimizer, which Google's terms do not allow
    <img
      ref={imageRef}
      src={src}
      alt=""
      width={128}
      height={192}
      loading="lazy"
      data-large-cover={shownLarge ? "" : undefined}
      onLoad={waitsForLoad ? (event) => settle(event.currentTarget) : undefined}
      onError={fail}
      className={`h-full w-full rounded-cover object-cover shadow-cover ${
        waitsForLoad
          ? `absolute inset-0 transition-opacity ${loadedSrc === src ? "opacity-100" : "opacity-0"}`
          : ""
      }`}
    />
  );
  const placeholder = (
    <div
      aria-hidden="true"
      className={`relative flex h-full w-full flex-col justify-end overflow-hidden rounded-cover p-[11%] font-serif italic leading-[1.1] shadow-cover ${pairFor(title)}`}
    >
      <span className="absolute inset-y-0 left-0 w-1 bg-page/15" />
      {!rowSized && (
        <span className="line-clamp-6 break-words [font-size:max(9px,11cqw)]">{title}</span>
      )}
    </div>
  );

  return (
    <div className="relative @container aspect-[2/3] w-full shrink-0">
      {image && !waitsForLoad ? image : placeholder}
      {waitsForLoad && image}

      {number !== undefined && (
        <span
          className={`num absolute inline-flex items-center justify-center rounded-full bg-card leading-none text-ink ${rowSized ? "left-1 top-1 h-5 min-w-6 px-1.5 text-[10px]" : "left-1.5 top-1.5 h-[22px] min-w-[26px] px-[7px] text-[11px]"}`}
        >
          #{number}
        </span>
      )}

      {Icon && badgeLabel && (
        <span
          role="img"
          aria-label={badgeLabel}
          title={badgeLabel}
          className={`absolute right-1 top-1 flex items-center justify-center rounded-full bg-card text-ink shadow ${rowSized ? "h-5 w-5" : "h-7 w-7 @max-[80px]:hidden"}`}
        >
          <Icon size={rowSized ? 12 : 16} />
        </span>
      )}
    </div>
  );
}
