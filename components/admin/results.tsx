"use client";

import { motion } from "motion/react";
import { scoreKey } from "@/components/admin/portal";
import { Notice, RollingNumber, ScoreShape } from "@/components/ui";
import { cn } from "@/lib/cn";
import { CRITERIA, MAX_TOTAL, THEME_LABELS, THEMES, type Board } from "@/lib/types";
import { buildResults, type ResultRow } from "@/lib/views";

const points = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/** Judged teams, best first in each theme. Rows slide to their new place as scores land. */
export function Results({ board, fresh }: { board: Board; fresh: ReadonlySet<string> }) {
  const rows = buildResults(board);
  if (rows.length === 0) {
    return <Notice title="No scores yet">They show up here a few seconds after a judge saves them.</Notice>;
  }

  return (
    <div className="space-y-12">
      <h1 className="sr-only">Scores of judged teams</h1>
      {THEMES.map((theme) => {
        const total = board.projects.filter((p) => p.theme === theme).length;
        const judged = rows.filter((r) => r.project.theme === theme);
        if (total === 0) return null;
        return (
          <section key={theme} aria-labelledby={`results-${theme}`}>
            <div className="flex flex-wrap items-baseline gap-x-4">
              <h2 id={`results-${theme}`} className="text-lg font-medium">{THEME_LABELS[theme]}</h2>
              <p className="text-[13px] text-ink-2 tabular-nums">{judged.length} of {total} teams judged</p>
            </div>
            {judged.length > 0 && <ResultsTable rows={judged} fresh={fresh} labelledBy={`results-${theme}`} />}
          </section>
        );
      })}
    </div>
  );
}

function ResultsTable({ rows, fresh, labelledBy }: { rows: ResultRow[]; fresh: ReadonlySet<string>; labelledBy: string }) {
  return (
    <div className="@container mt-3 overflow-x-auto">
      <table aria-labelledby={labelledBy} className="w-full min-w-[940px] table-fixed text-left">
        <colgroup>
          <col className="w-14" />
          <col />
          {CRITERIA.map(({ key }) => <col key={key} className="w-24" />)}
          <col className="w-32" />
          <col className="w-56" />
        </colgroup>
        <thead className="border-b border-line text-[13px] text-ink-3">
          <tr className="*:pb-2 *:font-normal">
            <th scope="col">Place</th>
            <th scope="col">Team</th>
            {CRITERIA.map(({ key, label }) => <th key={key} scope="col" className="text-right">{label}</th>)}
            <th scope="col" className="text-right">Total /{MAX_TOTAL}</th>
            <th scope="col" className="pl-8">Scored by</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ project, rank, average, scores, waiting }) => (
            <motion.tr key={project.teamId} layout="position" className="relative *:py-2.5 *:align-top hover:bg-panel">
              <td className={cn("relative tabular-nums", rank === 1 ? "text-ink" : "text-ink-3")}>
                {scores.some(({ score }) => fresh.has(scoreKey(score))) && <Flash />}
                <span className="relative pl-1">{rank}</span>
              </td>
              <td className="relative pr-6">
                <span className="block truncate">{project.teamName}</span>
                <span className="block truncate text-[13px] text-ink-2">{project.title}</span>
              </td>
              {CRITERIA.map(({ key }) => (
                <td key={key} className="relative text-right text-ink-2 tabular-nums">{points(average[key])}</td>
              ))}
              <td className="relative text-right">
                <span className="inline-flex items-center gap-3">
                  <ScoreShape score={average} />
                  <RollingNumber value={points(average.total)} className="text-lg font-medium" />
                </span>
              </td>
              <td className="relative pl-8 text-[13px] text-ink-2">
                {scores.map(({ judge, score }) => (
                  <span key={judge.id} className="flex justify-between gap-3">
                    <span className="truncate">{judge.name}</span>
                    {scores.length > 1 && <span className="tabular-nums">{score.total}</span>}
                  </span>
                ))}
                {waiting > 0 && <span className="block text-ink-3">{waiting === 1 ? "1 judge" : `${waiting} judges`} still to score</span>}
              </td>
            </motion.tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Fills its table row, then fades: this row just changed. */
export const Flash = () => (
  <span aria-hidden className="pointer-events-none absolute inset-y-0 left-0 w-[100cqw] rounded-md bg-spice-dim animate-flash" />
);
