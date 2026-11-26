"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Drawer } from "@/components/drawer";
import { ArrowLeftIcon } from "@/components/icons";
import { useAddBooks, type Added, type AddPlan } from "@/lib/add-books";
import { useBookActions, useBooks, type Book } from "@/lib/books";
import { showFlashToast } from "@/lib/flash-toast";
import { useT } from "@/lib/i18n";
import { translateError } from "@/lib/i18n/server-errors";
import { missingNumbers } from "@/lib/series-lookup";
import { useSeriesList } from "@/lib/series";
import { useRequireAuth } from "@/lib/use-require-auth";
import { newBookFrom, type Pick } from "./pick";
import { PlaceStep } from "./place-step";
import { SearchStep } from "./search-step";
import { SlotList } from "./slot-list";
import { useBookSearch } from "./use-book-search";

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
  const search = useBookSearch();
  const [slotLeft, setSlotLeft] = useState(false);
  const [pick, setPick] = useState<Pick | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const slotSeries =
    seriesId && !slotLeft ? series.find((item) => item.id === seriesId) : undefined;
  const slotBooks = slotSeries ? books.filter((book) => book.seriesId === slotSeries.id) : [];
  const missing = slotSeries ? missingNumbers(slotSeries, slotBooks) : [];
  const slotNumber =
    parseSlotNumber(numberParam) ??
    missing[0] ??
    Math.max(0, ...slotBooks.map((book) => book.seriesNumber ?? 0)) + 1;
  const title = slotSeries ? t("add.slotTitle") : t("add.title");

  function close() {
    if (closeBy === "back") router.back();
    else router.replace("/library");
  }

  async function undoAdded(added: Added) {
    const createdSeries = added.createdSeriesId;
    try {
      await undo(added);
      if (createdSeries && window.location.pathname === `/series/${createdSeries}`) {
        router.replace("/library");
      }
    } catch {
      showFlashToast({
        text: t("add.done.undoFailed"),
        tone: "error",
        onRetry: () => void undoAdded(added),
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
      router.replace(
        added.seriesId
          ? `/series/${added.seriesId}`
          : main.ownership === "wanted"
            ? "/wishlist"
            : "/library",
      );
      showFlashToast({ text, tone: "done", onUndo: () => void undoAdded(added) });
    } catch (err) {
      setError(`${t("add.place.saveFailed")} ${translateError(err, t)}`);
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
      onClick={() => setPick(null)}
      className="inline-flex min-h-11 items-center gap-2 rounded-pill px-2 font-semibold text-navy hover:bg-beige"
    >
      <ArrowLeftIcon size={18} />
      {t("add.backToSearch")}
    </button>
  ) : (
    <h2 className="text-[26px] font-semibold leading-tight md:text-[28px]">{title}</h2>
  );

  return (
    <Drawer
      centered
      label={title}
      header={header}
      onClose={close}
      className="md:w-[600px] xl:w-[680px]"
    >
      {pick ? (
        <PlaceStep
          key={`${pick.title}|${pick.googleVolumeId ?? ""}`}
          pick={pick}
          series={series}
          books={books}
          saving={saving}
          error={error}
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
          {error && (
            <p role="alert" className="mt-4 font-semibold text-burgundy">
              {error}
            </p>
          )}
        </>
      )}
    </Drawer>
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
