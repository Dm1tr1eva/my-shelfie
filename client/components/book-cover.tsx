"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BookIcon, HeadphonesIcon, TabletIcon } from "@/components/icons";
import type { Format } from "@/lib/catalogue-constants";
import { useDomain } from "@/lib/i18n/domain";

const SIZES = {
  sm: "w-10",
  md: "w-16",
  lg: "w-24",
  fill: "w-full",
};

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

const LARGE_COVER_BOX = { width: 400, height: 600 };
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

function coverSources(url: string, size: keyof typeof SIZES) {
  const google = googleCoverOf(url);
  if (!google) return { small: url, large: null };

  const small = google.href;
  if (size === "sm") return { small, large: null };

  google.searchParams.set("fife", `w${LARGE_COVER_BOX.width}-h${LARGE_COVER_BOX.height}`);
  return { small, large: google.href };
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
  size = "fill",
  number,
  format,
  reveal = false,
}: {
  url?: string;
  title: string;
  size?: keyof typeof SIZES;
  number?: number;
  format?: Format;
  reveal?: boolean;
}) {
  const box = `${SIZES[size]} aspect-[2/3] shrink-0`;
  const domain = useDomain();
  const Icon = format ? FORMAT_ICONS[format] : undefined;
  const badgeLabel = format ? domain.formatBook(format) : undefined;
  const { small, large } = url ? coverSources(url, size) : { small: undefined, large: null };
  const [failedLarge, setFailedLarge] = useState<string | null>(null);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const src = large && failedLarge !== large ? large : small;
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

  const image = src && (
    // eslint-disable-next-line @next/next/no-img-element -- next/image would keep a copy of the cover in Vercel's optimizer, which Google's terms do not allow
    <img
      ref={imageRef}
      src={src}
      alt=""
      width={128}
      height={192}
      loading="lazy"
      data-large-cover={large !== null && loadedSrc === large ? "" : undefined}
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
      {size !== "sm" && (
        <span className="line-clamp-6 break-words [font-size:max(9px,11cqw)]">{title}</span>
      )}
    </div>
  );

  return (
    <div className={`relative @container ${box}`}>
      {image && !waitsForLoad ? image : placeholder}
      {waitsForLoad && image}

      {number !== undefined && (
        <span
          className={`num absolute inline-flex items-center justify-center rounded-full bg-card leading-none text-ink ${size === "sm" ? "left-1 top-1 h-5 min-w-6 px-1.5 text-[10px]" : "left-1.5 top-1.5 h-[22px] min-w-[26px] px-[7px] text-[11px]"}`}
        >
          #{number}
        </span>
      )}

      {Icon && badgeLabel && (
        <span
          role="img"
          aria-label={badgeLabel}
          title={badgeLabel}
          className={`absolute right-1 top-1 flex items-center justify-center rounded-full bg-card text-ink shadow ${size === "sm" ? "h-5 w-5" : "h-7 w-7"} ${size === "fill" ? "@max-[80px]:hidden" : ""}`}
        >
          <Icon size={size === "sm" ? 12 : 16} />
        </span>
      )}
    </div>
  );
}
