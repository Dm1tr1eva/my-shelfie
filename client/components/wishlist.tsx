"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useId, useRef, useState } from "react";
import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { FilterPanel } from "@/components/filter-panel";
import { ActiveFilterPills, SearchAndFilter } from "@/components/catalogue-toolbar";
import { RowsSkeleton } from "@/components/skeleton";
import { WishlistRow } from "@/components/wishlist-row";
import type { DesireLevel } from "@/lib/catalogue-constants";
import { activeFilterCount, filterPanelGroups, panelChipLabel, type Filters } from "@/lib/filters";
import { useT } from "@/lib/i18n";
import { writeLibraryParams } from "@/lib/library-params";
import { useDomain } from "@/lib/i18n/domain";
import { useAddressParams } from "@/lib/use-address-params";
import { useRequireAuth } from "@/lib/use-require-auth";
import {
  WISHLIST_FILTER_KEYS,
  WISHLIST_GROUP_KEYS,
  WISHLIST_SECTIONS,
  groupKeyOfSection,
  narrowGroups,
  rowsOf,
  useWishlist,
  wishlistValuesOf,
  type WishlistGroup,
  type WishlistGroupKey,
  type WishlistRow as Row,
} from "@/lib/wishlist";

function SectionTabs({
  groups,
  current,
  baseId,
  onSelect,
}: {
  groups: WishlistGroup[];
  current: WishlistGroupKey;
  baseId: string;
  onSelect: (key: WishlistGroupKey) => void;
}) {
  const t = useT();
  const tabs = useRef<Partial<Record<WishlistGroupKey, HTMLButtonElement | null>>>({});

  function select(next: WishlistGroupKey) {
    onSelect(next);
    tabs.current[next]?.focus();
  }

  function onTabKey(event: React.KeyboardEvent) {
    const index = WISHLIST_GROUP_KEYS.indexOf(current);
    const last = WISHLIST_GROUP_KEYS.length - 1;
    const next =
      event.key === "ArrowRight"
        ? WISHLIST_GROUP_KEYS[index === last ? 0 : index + 1]
        : event.key === "ArrowLeft"
          ? WISHLIST_GROUP_KEYS[index === 0 ? last : index - 1]
          : event.key === "Home"
            ? WISHLIST_GROUP_KEYS[0]
            : event.key === "End"
              ? WISHLIST_GROUP_KEYS[last]
              : undefined;
    if (!next) return;
    event.preventDefault();
    select(next);
  }

  return (
    <div
      role="tablist"
      aria-label={t("wishlist.sections")}
      className="@container flex rounded-pill bg-card p-[3px]"
    >
      {groups.map((group) => {
        const selected = group.key === current;
        return (
          <button
            key={group.key}
            ref={(node) => {
              tabs.current[group.key] = node;
            }}
            type="button"
            role="tab"
            id={`${baseId}-tab-${group.key}`}
            aria-selected={selected}
            aria-controls={`${baseId}-panel`}
            tabIndex={selected ? 0 : -1}
            onClick={() => select(group.key)}
            onKeyDown={onTabKey}
            className={`inline-flex min-h-10 min-w-0 flex-auto items-center justify-center gap-1.5 whitespace-nowrap rounded-pill px-2 text-sm transition-colors @max-[22rem]:gap-1 @max-[22rem]:px-1.5 @max-[22rem]:text-xs @min-[40rem]:flex-1 @min-[40rem]:gap-2 @min-[40rem]:text-[15px] ${
              selected
                ? "bg-navy font-semibold text-page focus-visible:outline-offset-2"
                : "font-medium text-ink hover:bg-beige active:bg-mist"
            }`}
          >
            <span className="sr-only @min-[40rem]:not-sr-only">
              {t(`wishlist.groups.${group.key}.title`)}
            </span>
            <span aria-hidden="true" className="@min-[40rem]:hidden">
              {t(`wishlist.groups.${group.key}.short`)}
            </span>{" "}
            <span
              className={`num inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-xs ${
                selected ? "bg-page/20 text-page" : "bg-beige text-ink"
              }`}
            >
              {group.count}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function useOwnSection() {
  const pathname = usePathname();
  const section = useSearchParams().get("section");
  const [own] = useState(pathname);
  const [kept, setKept] = useState(section);
  if (pathname === own && section !== kept) setKept(section);
  return kept;
}

export function Wishlist() {
  const t = useT();
  const domain = useDomain();
  const { user, status } = useRequireAuth();
  const wishlist = useWishlist();
  const [{ query, filters }, show] = useAddressParams(WISHLIST_FILTER_KEYS);
  const [panelOpen, setPanelOpen] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const filterButton = useRef<HTMLButtonElement>(null);
  const baseId = useId();
  const section = useOwnSection();

  if (status !== "authenticated" || !user) {
    return null;
  }

  const loading = wishlist.isLoading;
  const failed = Boolean(wishlist.error);
  const loaded = !loading && !failed;
  const all = rowsOf(wishlist.groups);
  const active = activeFilterCount(filters);
  const narrowing = active > 0 || query.trim() !== "";
  const groups = narrowGroups(wishlist.groups, query, filters);
  const shownCount = rowsOf(groups).length;
  const current =
    groupKeyOfSection(section) ??
    wishlist.groups.find((group) => group.items.length > 0)?.key ??
    WISHLIST_GROUP_KEYS[0];
  const shown = groups.find((group) => group.key === current);
  const labels = { t, domain };
  const panelGroups = filterPanelGroups(WISHLIST_FILTER_KEYS, all, wishlistValuesOf, labels);
  const pills = WISHLIST_FILTER_KEYS.flatMap((key) =>
    filters[key].map((value) => ({ key, value, label: panelChipLabel(key, value, labels) })),
  );

  function openSection(key: WishlistGroupKey) {
    if (key === current) return;
    const params = new URLSearchParams(writeLibraryParams(query, filters, window.location.search));
    params.set("section", WISHLIST_SECTIONS[key]);
    window.history.pushState(null, "", `${window.location.pathname}?${params}`);
  }

  function changed(row: Row, desire: DesireLevel) {
    setFailure(null);
    setAnnouncement(
      t("wishlist.desire.changed", { title: row.title, level: t(`wishlist.desire.${desire}`) }),
    );
  }

  function failedFor(row: Row) {
    setFailure(t("wishlist.desire.failed", { title: row.title }));
  }

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-6 sm:px-8 sm:py-8 md:gap-7">
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between md:gap-6">
          <h1 className="text-[32px] font-semibold leading-tight md:text-[38px] lg:text-[44px]">
            {t("wishlist.title")}
          </h1>

          {loaded && all.length > 0 && (
            <SearchAndFilter
              label={t("wishlist.search")}
              query={query}
              onQuery={(next) => show({ query: next, filters })}
              active={active}
              panelOpen={panelOpen}
              onOpenPanel={() => setPanelOpen(true)}
              filterButton={filterButton}
            />
          )}
        </div>

        <ActiveFilterPills
          pills={pills}
          onRemove={(pill) => {
            show({
              query,
              filters: {
                ...filters,
                [pill.key]: filters[pill.key].filter((value) => value !== pill.value),
              },
            });
            filterButton.current?.focus();
          }}
        />

        {failure && (
          <p role="alert" className="font-semibold text-burgundy">
            {failure}
          </p>
        )}
        <p aria-live="polite" className="sr-only">
          {announcement}
        </p>
      </div>

      {loading && <RowsSkeleton label={t("wishlist.loading")} />}
      {failed && (
        <ErrorState
          title={t("wishlist.loadError.title")}
          text={t("wishlist.loadError.text")}
          onRetry={wishlist.reload}
        />
      )}

      {loaded && all.length === 0 && (
        <EmptyState
          title={t("wishlist.empty.title")}
          text={t("wishlist.empty.text")}
          actionLabel={t("shell.nav.addBook")}
          actionHref="/add"
        />
      )}

      {loaded && all.length > 0 && (
        <div className="flex flex-col gap-4">
          <SectionTabs groups={groups} current={current} baseId={baseId} onSelect={openSection} />
          <div
            key={current}
            role="tabpanel"
            id={`${baseId}-panel`}
            aria-labelledby={`${baseId}-tab-${current}`}
            tabIndex={shown && shown.items.length > 0 ? undefined : 0}
            className="animate-fade-in rounded-control"
          >
            <h2 className="sr-only">{t(`wishlist.groups.${current}.title`)}</h2>
            {narrowing && shownCount === 0 ? (
              <EmptyState
                title={t("library.noMatch.title")}
                text={
                  query.trim() !== ""
                    ? t(active > 0 ? "library.noMatch.queryAndFilters" : "library.noMatch.query", {
                        query: query.trim(),
                      })
                    : t("library.noMatch.filters")
                }
              />
            ) : shown && shown.items.length > 0 ? (
              <ul className="overflow-hidden rounded-[14px] bg-card">
                {shown.items.map((row) => (
                  <WishlistRow
                    key={`${row.type}-${row.id}`}
                    row={row}
                    onChange={changed}
                    onFailure={failedFor}
                  />
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">
                {narrowing ? t("wishlist.noMatchHere") : t(`wishlist.groups.${current}.empty`)}
              </p>
            )}
          </div>
        </div>
      )}

      {panelOpen && (
        <FilterPanel
          groups={panelGroups}
          filters={filters}
          countWith={(draft: Filters) => rowsOf(narrowGroups(wishlist.groups, query, draft)).length}
          showLabel={(count) => t("wishlist.show", { count })}
          onApply={(next) => show({ query, filters: next })}
          onClose={() => setPanelOpen(false)}
        />
      )}
    </main>
  );
}
