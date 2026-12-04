"use client";

import { useState } from "react";
import { PlusIcon, XIcon } from "@/components/icons";
import { useT } from "@/lib/i18n";
import { EXPECTED_MAX, yearValid, type ExpectedDraft } from "@/lib/series-fill";

function parseNumber(text: string) {
  const value = Number(text.trim().replace(",", "."));
  return text.trim() !== "" && Number.isFinite(value) && value > 0 ? value : null;
}

export function ExpectedEditor({
  id,
  drafts,
  onChange,
  taken,
  checked,
}: {
  id: (name: string) => string;
  drafts: ExpectedDraft[];
  onChange: (drafts: ExpectedDraft[]) => void;
  taken: Set<number>;
  checked: boolean;
}) {
  const t = useT();
  const [number, setNumber] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const full = drafts.length >= EXPECTED_MAX;

  function add() {
    const value = parseNumber(number);
    const reason =
      value === null
        ? t("series.page.form.expected.numberInvalid")
        : taken.has(value)
          ? t("series.page.form.expected.hasBook")
          : drafts.some((draft) => draft.number === value)
            ? t("series.page.form.expected.listed")
            : null;
    setProblem(reason);
    if (reason !== null || value === null) return;
    onChange(
      [...drafts, { number: value, year: "", source: "manual" as const }].sort(
        (a, b) => a.number - b.number,
      ),
    );
    setNumber("");
  }

  function setYear(target: number, year: string) {
    onChange(
      drafts.map((draft) =>
        draft.number === target ? { ...draft, year, source: "manual" } : draft,
      ),
    );
  }

  function remove(target: number) {
    onChange(drafts.filter((draft) => draft.number !== target));
  }

  return (
    <div className="flex flex-col gap-3">
      <p id={id("expected-hint")} className="text-sm text-muted md:pt-2.5">
        {t("series.page.form.expected.hint")}
      </p>
      {drafts.length === 0 ? (
        <p className="text-sm text-ink-soft">{t("series.page.form.expected.none")}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {drafts.map((draft) => {
            const wrong = checked && !yearValid(draft.year);
            return (
              <li key={draft.number} className="flex animate-fade-in flex-col gap-1">
                <div className="grid grid-cols-[2.5rem_6rem_auto_minmax(0,1fr)] items-center gap-x-2 gap-y-1">
                  <span className="num">#{draft.number}</span>
                  <input
                    inputMode="numeric"
                    value={draft.year}
                    maxLength={4}
                    placeholder={t("series.page.form.expected.yearPlaceholder")}
                    aria-label={t("series.page.form.expected.year", { number: draft.number })}
                    aria-invalid={wrong}
                    onChange={(event) => setYear(draft.number, event.target.value)}
                    className={`field bg-input-strong ${wrong ? "border-2 border-burgundy" : ""}`}
                  />
                  <span className="col-span-3 col-start-2 row-start-2 text-xs text-muted">
                    {t(`series.page.gap.source.${draft.source}`)}
                  </span>
                  <button
                    type="button"
                    aria-label={t("series.page.form.expected.remove", { number: draft.number })}
                    onClick={() => remove(draft.number)}
                    className="btn-round col-start-3 row-start-1"
                  >
                    <XIcon size={18} />
                  </button>
                </div>
                {wrong && (
                  <p role="alert" className="text-sm font-semibold text-burgundy">
                    {t("series.page.form.expected.yearInvalid")}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {full ? (
        <p className="text-sm text-ink-soft">{t("series.page.form.expected.full")}</p>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <input
            id={id("expected-number")}
            inputMode="decimal"
            value={number}
            maxLength={6}
            aria-label={t("series.page.form.expected.number")}
            aria-invalid={problem !== null}
            onChange={(event) => {
              setNumber(event.target.value);
              setProblem(null);
            }}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              add();
            }}
            className={`field w-24 bg-input-strong ${problem ? "border-2 border-burgundy" : ""}`}
          />
          <button type="button" onClick={add} className="btn-outline">
            <PlusIcon size={18} />
            {t("series.page.form.expected.add")}
          </button>
        </div>
      )}
      {problem && (
        <p role="alert" className="text-sm font-semibold text-burgundy">
          {problem}
        </p>
      )}
    </div>
  );
}
