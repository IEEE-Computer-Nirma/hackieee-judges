"use client";

import { CaretRight } from "@phosphor-icons/react";
import { motion } from "motion/react";
import { Fragment, useState } from "react";
import { scoreKey } from "@/components/admin/portal";
import { Blocks, Notice, plural, points, RollingNumber } from "@/components/ui";
import { cn } from "@/lib/cn";
import { CRITERIA, MAX_TOTAL, type Board } from "@/lib/types";
import { buildResults, type ResultRow } from "@/lib/views";

export function Scores({ board, fresh }: { board: Board; fresh: ReadonlySet<string> }) {
  const rows = buildResults(board);
  const activeProjects = board.projects.filter((p) => !p.isRemoved);
  const submitted = new Set(activeProjects.map((p) => p.teamId));
  const expected = board.assignments.filter((a) => submitted.has(a.teamId)).length;
  const scoresCount = board.scores.filter((s) => submitted.has(s.teamId)).length;
  const share = expected ? scoresCount / expected : 0;

  return (
    <>
      <h1 className="text-[22px] leading-tight font-medium">Live scores</h1>
      <div className="mt-3 flex flex-wrap items-baseline justify-between gap-x-8 gap-y-1 text-ink-2 tabular-nums">
        <p className="flex items-baseline gap-2">
          <RollingNumber value={scoresCount} className="text-[36px] font-medium tracking-[-0.02em] text-ink" />
          of {plural(expected, "score")} in
        </p>
        <p>{rows.length} of {plural(activeProjects.length, "submission")} judged</p>
      </div>
      <div aria-hidden className="mt-3 h-1 overflow-hidden rounded-full bg-raised">
        <div className="h-full origin-left rounded-full bg-spice transition-transform duration-700 ease-out" style={{ transform: `scaleX(${share})` }} />
      </div>

      {rows.length === 0 ? (
        <Notice title="No scores yet" />
      ) : (
        <Results rows={rows} fresh={fresh} />
      )}
    </>
  );
}

/** Judged teams, best first. Rows slide to their new place as scores land. */
function Results({ rows, fresh }: { rows: ResultRow[]; fresh: ReadonlySet<string> }) {
  const [open, setOpen] = useState<string | null>(null);

  return (
    <div className="@container mt-2 overflow-x-auto">
      <table className="w-full min-w-[900px] table-fixed text-left">
        <caption className="sr-only">Average scores of judged teams</caption>
        <colgroup>
          <col className="w-12" />
          <col />
          {CRITERIA.map(({ key }) => <col key={key} className="w-[92px]" />)}
          <col className="w-24" />
          <col className="w-28" />
        </colgroup>
        <thead className="text-[13px] text-ink-3">
          <tr className="border-b border-line *:pt-4 *:pb-2 *:font-normal">
            <th scope="col"><span className="sr-only">Place</span></th>
            <th scope="col">Team</th>
            {CRITERIA.map(({ key, label }) => <th key={key} scope="col" className="text-right">{label}</th>)}
            <th scope="col" className="text-right">Total /{MAX_TOTAL}</th>
            <th scope="col" className="pl-8">Judges</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <ResultRows
              key={row.project.teamId}
              row={row}
              isFresh={row.judges.some(({ score }) => score && fresh.has(scoreKey(score)))}
              open={open === row.project.teamId}
              onToggle={() => setOpen(open === row.project.teamId ? null : row.project.teamId)}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ResultRows({ row, isFresh, open, onToggle }: { row: ResultRow; isFresh: boolean; open: boolean; onToggle: () => void }) {
  const { project, rank, average, judges, scored } = row;
  return (
    <Fragment>
      <motion.tr layout="position" onClick={onToggle} className={cn("group relative cursor-pointer *:py-2 hover:bg-panel", open && "bg-panel")}>
        <td className={cn("relative pl-3 tabular-nums", rank === 1 ? "text-ink" : "text-ink-3")}>
          {isFresh && <Flash />}
          <span className="relative">{rank}</span>
        </td>
        <td className="relative pr-6">
          <button
            type="button"
            aria-expanded={open}
            onClick={(e) => {
              e.stopPropagation();
              onToggle();
            }}
            className="flex w-full items-center gap-2 text-left"
          >
            <span className="min-w-0">
              <span className="block truncate">{project.teamName}</span>
              <span className="block truncate text-[13px] text-ink-2">{project.title}</span>
            </span>
            <CaretRight
              size={12}
              aria-hidden
              className={cn("shrink-0 text-ink-3 transition-[transform,opacity] duration-200 ease-out", open ? "rotate-90" : "opacity-0 group-hover:opacity-100")}
            />
            <span className="sr-only">Show each judge&apos;s scores</span>
          </button>
        </td>
        {CRITERIA.map(({ key }) => (
          <td key={key} className="relative text-right text-ink-2 tabular-nums">{points(average[key])}</td>
        ))}
        <td className="relative text-right">
          <RollingNumber value={points(average.total)} className="text-lg font-medium" />
        </td>
        <td className="relative pl-8">
          <span className="flex items-center gap-2.5 text-[13px] whitespace-nowrap text-ink-2 tabular-nums">
            <Blocks items={judges.map(({ judge, score }) => ({ id: judge.id, label: judge.name, done: Boolean(score) }))} />
            {scored} of {judges.length}
          </span>
        </td>
      </motion.tr>
      {open &&
        judges.map(({ judge, score }, i) => (
          <Fragment key={judge.id}>
            <tr className={cn("bg-panel text-[13px] text-ink-2 animate-rise", score?.review ? "*:pt-1 *:pb-1" : "*:pb-2.5", i === judges.length - 1 && !score?.review && "*:pb-4")} style={{ animationDelay: `${i * 40}ms` }}>
              <td />
              <td className="truncate pr-6">{judge.name}</td>
              {score ? (
                <>
                  {CRITERIA.map(({ key }) => <td key={key} className="text-right tabular-nums">{score[key]}</td>)}
                  <td className="text-right text-ink tabular-nums">{score.total}</td>
                  <td />
                </>
              ) : (
                <>
                  <td colSpan={6} className="text-right text-ink-3">Not scored yet</td>
                  <td />
                </>
              )}
            </tr>
            {score?.review && (
              <tr className={cn("bg-panel text-[13px] text-ink-3 animate-rise", i === judges.length - 1 ? "*:pb-4" : "*:pb-2.5")} style={{ animationDelay: `${i * 40}ms` }}>
                <td />
                <td colSpan={8} className="pr-6 wrap-anywhere whitespace-pre-line">{score.review}</td>
              </tr>
            )}
          </Fragment>
        ))}
    </Fragment>
  );
}

/** Fills its table row, then fades: this row just changed. */
const Flash = () => (
  <span aria-hidden className="pointer-events-none absolute inset-y-0 left-0 w-[100cqw] rounded-md bg-spice-dim animate-flash" />
);
