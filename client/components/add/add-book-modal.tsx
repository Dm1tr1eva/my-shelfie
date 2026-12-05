"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Drawer, type LeaveThen } from "@/components/drawer";
import { ArrowLeftIcon } from "@/components/icons";
import { UNDO_TOAST_DURATION_MS } from "@/components/toast";
import { AddFailed, useAddBooks, type Added, type AddPlan } from "@/lib/add-books";
import { useBookActions, useBooks, type Book } from "@/lib/books";
import { showFlashToast } from "@/lib/flash-toast";
import { useT } from "@/lib/i18n";
import { translateError } from "@/lib/i18n/server-errors";
import { missingNumbers } from "@/lib/series-lookup";
import { useSeriesList } from "@/lib/series";
import { useRequireAuth } from "@/lib/use-require-auth";
import { OpenShelfBook, newBookFrom, type Pick } from "./pick";
import { PlaceStep } from "./place-step";
import { SearchStep } from "./search-step";
import { SlotList } from "./slot-list";
import { useBookSearch } from "./use-book-search";
import { CoverRequests, type CoverMemory } from "./use-series-covers";

export type CloseBy = "back" | "library";

function parseSlotNumber(text: string | null) {
  if (!text) return undefined;
  const value = Number(text);
  return Number.isFinite(value) && value > 0 ? value : undefined;
}

function AddWindow({
  closeBy,
  seriesId,
  numberParam,
}: {
  closeBy: CloseBy;
  seriesId: string | null;
  numberParam: string | null;
}) {
  const t = useT();
  const router = useRouter();
  const { books } = useBooks();
  const { series } = useSeriesList();
  const { updateBook } = useBookActions();
  const { save, undo } = useAddBooks();
  const drawer = useRef<LeaveThen>(null);
  const search = useBookSearch();
  const [slotLeft, setSlotLeft] = useState(false);
  const [pick, setPick] = useState<Pick | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [leftover, setLeftover] = useState<Added | null>(null);
  const [covers, setCovers] = useState<CoverMemory>(() => new Map());
  const [coverRequests] = useState(
    () =>
      new CoverRequests((query, cover) =>
        setCovers((current) => new Map(current).set(query, cover)),
      ),
  );

  useEffect(() => () => coverRequests.close(), [coverRequests]);

  const slotSeries =
    seriesId && !slotLeft ? series.find((item) => item.id === seriesId) : undefined;
  const slotBooks = slotSeries ? books.filter((book) => book.seriesId === slotSeries.id) : [];
  const missing = slotSeries ? missingNumbers(slotSeries, slotBooks) : [];
  const slotNumber =
    parseSlotNumber(numberParam) ??
    missing[0] ??
    Math.floor(Math.max(0, ...slotBooks.map((book) => book.seriesNumber ?? 0))) + 1;
  const title = slotSeries ? t("add.slotTitle") : t("add.title");

  function close() {
    if (closeBy === "back") router.back();
    else router.replace("/library");
  }

  function returnFrom(destination: string) {
    if (window.location.pathname !== new URL(destination, window.location.origin).pathname) return;
    if (closeBy === "back") router.back();
    else if (destination !== "/library") router.replace("/library");
  }

  async function undoAdded(added: Added, destination: string) {
    try {
      await undo(added);
      returnFrom(destination);
    } catch {
      showFlashToast({
        text: t("add.done.undoFailed"),
        tone: "error",
        onRetry: () => void undoAdded(added, destination),
      });
    }
  }

  async function commit(plan: AddPlan) {
    setSaving(true);
    setError(null);
    try {
      const added = await save(plan);
      const main = plan.books[0];
      const text = added.seriesId
        ? t("add.done.series", { count: plan.books.length, title: added.seriesTitle ?? "" })
        : t(main.ownership === "wanted" ? "add.done.wishlist" : "add.done.library", {
            title: main.title,
          });
      const destination = added.seriesId
        ? `/series/${added.seriesId}`
        : main.ownership === "wanted"
          ? "/wishlist?section=standalone"
          : "/library";
      drawer.current?.(() => {
        router.replace(destination);
        showFlashToast({
          text,
          tone: "done",
          durationMs: UNDO_TOAST_DURATION_MS,
          onUndo: () => void undoAdded(added, destination),
        });
        return true;
      });
    } catch (err) {
      const failed = err instanceof AddFailed ? err : new AddFailed(err, null);
      setLeftover(failed.leftover);
      setError(
        `${t(failed.leftover ? "add.place.partlySaved" : "add.place.saveFailed")} ${translateError(failed.reason, t)}`,
      );
      setSaving(false);
    }
  }

  async function removeLeftover(added: Added) {
    setSaving(true);
    try {
      await undo(added);
      setLeftover(null);
      setError(t("add.place.leftoverRemoved"));
    } catch (err) {
      setError(`${t("add.place.partlySaved")} ${translateError(err, t)}`);
    } finally {
      setSaving(false);
    }
  }

  async function moveBack(book: Book) {
    try {
      await updateBook(book.id, { ownership: "wanted" });
    } catch {
      showFlashToast({
        text: t("add.done.undoFailed"),
        tone: "error",
        onRetry: () => void moveBack(book),
      });
    }
  }

  async function move(book: Book) {
    setSaving(true);
    try {
      await updateBook(book.id, { ownership: "owned" });
      showFlashToast({
        text: t("add.done.moved", { title: book.title }),
        tone: "done",
        durationMs: UNDO_TOAST_DURATION_MS,
        onUndo: () => void moveBack(book),
      });
    } catch (err) {
      showFlashToast({ text: translateError(err, t), tone: "error" });
    } finally {
      setSaving(false);
    }
  }

  function choose(next: Pick) {
    if (slotSeries) {
      void commit({
        target: { kind: "existing", series: slotSeries, addExpected: [] },
        books: [newBookFrom(next, t("add.search.unknownAuthor"), slotNumber)],
      });
      return;
    }
    setError(null);
    setPick(next);
  }

  const header = pick ? (
    <button
      type="button"
      disabled={saving}
      onClick={() => setPick(null)}
      className="inline-flex min-h-11 items-center gap-2 rounded-pill px-2 font-semibold text-navy hover:bg-beige active:bg-mist"
    >
      <ArrowLeftIcon size={18} />
      {t("add.backToSearch")}
    </button>
  ) : (
    <h2 className="text-[26px] font-semibold leading-tight md:text-[28px]">{title}</h2>
  );

  const saveError = error && (
    <div role="alert" className="flex flex-col items-start gap-2">
      <p className="font-semibold text-burgundy">{error}</p>
      {leftover && (
        <button
          type="button"
          disabled={saving}
          onClick={() => void removeLeftover(leftover)}
          className="btn-outline"
        >
          {t("add.place.removeLeftover")}
        </button>
      )}
    </div>
  );

  function openShelfBook(href: string) {
    drawer.current?.(() => {
      router.push(href);
      return true;
    });
  }

  return (
    <OpenShelfBook value={openShelfBook}>
      <Drawer
        ref={drawer}
        centered
        label={title}
        header={header}
        onClose={close}
        beforeClose={() => !saving}
        className="md:w-[600px] xl:w-[680px]"
      >
        {pick ? (
          <PlaceStep
            key={`${pick.title}|${pick.googleVolumeId ?? ""}`}
            pick={pick}
            series={series}
            books={books}
            saving={saving}
            error={saveError}
            covers={covers}
            coverRequests={coverRequests}
            onOwnership={(ownership) => setPick({ ...pick, ownership })}
            onBack={() => setPick(null)}
            onSave={(plan) => void commit(plan)}
          />
        ) : (
          <>
            <SearchStep
              search={search}
              books={books}
              busy={saving}
              slotNote={Boolean(slotSeries)}
              slotChip={
                slotSeries
                  ? {
                      text: t("add.slot.chipNumbered", {
                        title: slotSeries.title,
                        number: slotNumber,
                      }),
                      onLeave: () => setSlotLeft(true),
                    }
                  : undefined
              }
              slotList={
                slotSeries && search.phase === "idle" ? (
                  <SlotList series={slotSeries} books={slotBooks} />
                ) : undefined
              }
              onPick={choose}
              onMove={(book) => void move(book)}
            />
            {saveError && <div className="mt-4">{saveError}</div>}
          </>
        )}
      </Drawer>
    </OpenShelfBook>
  );
}

export function AddBookModal({ closeBy }: { closeBy: CloseBy }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const { user, status } = useRequireAuth();

  if (status !== "authenticated" || !user || pathname !== "/add") return null;

  return (
    <AddWindow
      key={params.toString()}
      closeBy={closeBy}
      seriesId={params.get("series")}
      numberParam={params.get("number")}
    />
  );
}
