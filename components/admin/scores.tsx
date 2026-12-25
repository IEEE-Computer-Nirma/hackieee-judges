"use client";

import { CaretRight } from "@phosphor-icons/react";
import { motion } from "motion/react";
import { Fragment, useState } from "react";
import { scoreKey, type Act } from "@/components/admin/portal";
import { Blocks, Button, Notice, plural, points, RollingNumber } from "@/components/ui";
import { cn } from "@/lib/cn";
import { CRITERIA, MAX_TOTAL, THEME_LABELS, THEMES, type Board } from "@/lib/types";
import { buildGroups, buildResults, canEvenOut, type GroupLoad, type ResultRow } from "@/lib/views";

export function Scores({
  board,
  act,
  fresh,
  onOpenJudge,
}: {
  board: Board;
  act: Act;
  fresh: ReadonlySet<string>;
  onOpenJudge: (judgeId: string) => void;
}) {
  const rows = buildResults(board);
  const groups = buildGroups(board);
  const judges = board.judges.filter((j) => j.isActive).length;
  const waiting = board.projects.filter((p) => !p.groupId);

  return (
    <>
      <header className="grid gap-x-14 gap-y-8 border-b border-line pb-9 lg:grid-cols-[220px_minmax(0,1fr)]">
        <div>
          <h1 className="text-[22px] leading-tight font-medium">Live scores</h1>
          <p className="mt-6 flex items-baseline gap-2">
            <RollingNumber value={board.scores.length} className="text-[48px] font-medium tracking-[-0.02em]" />
            <span className="text-ink-2 tabular-nums">of {board.assignments.length} in</span>
          </p>
          <div aria-hidden className="mt-4 h-1 overflow-hidden rounded-full bg-raised">
            <div
              className="h-full origin-left rounded-full bg-spice transition-transform duration-700 ease-out"
              style={{ transform: `scaleX(${board.assignments.length ? board.scores.length / board.assignments.length : 0})` }}
            />
          </div>
          <p className="mt-3 text-[13px] text-ink-2">
            {plural(board.projects.length, "team")} and {plural(judges, "judge")}
          </p>
        </div>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-x-10 gap-y-7">
          {groups.map((load) => <GroupProgress key={load.group.id} load={load} onOpenJudge={onOpenJudge} />)}
        </div>
      </header>

      {waiting.length > 0 && (
        <p className="mt-6 rounded-md bg-alert-dim px-4 py-3 text-alert">
          {waiting.length === 1 ? "1 team has" : `${waiting.length} teams have`} no group yet: {waiting.map((p) => p.teamName).join(", ")}.
          Give {waiting.length === 1 ? "it" : "them"} one under Teams.
        </p>
      )}
      {canEvenOut(board) && <EvenOut act={act} />}

      {rows.length === 0 ? (
        <Notice title="No scores yet">They show up here a few seconds after a judge saves them.</Notice>
      ) : (
        <Results board={board} rows={rows} fresh={fresh} />
      )}
    </>
  );
}

/** How many teams each judge of a group has, and how far they are. */
function GroupProgress({ load, onOpenJudge }: { load: GroupLoad; onOpenJudge: (judgeId: string) => void }) {
  return (
    <section aria-label={load.group.name}>
      <h2 className="flex items-baseline justify-between gap-3 text-[13px] text-ink-2">
        <span className="truncate">{load.group.name}</span>
        <span className="text-ink-3 tabular-nums">{plural(load.teams.length, "team")}</span>
      </h2>
      {load.judges.length === 0 ? (
        <p className="pt-3 text-[13px] text-ink-3">No judges yet</p>
      ) : (
        <ul className="mt-2">
          {load.judges.map(({ judge, teams, scored }) => (
            <li key={judge.id}>
              <button
                type="button"
                aria-label={`${judge.name}, ${scored} of ${plural(teams.length, "team")} scored. Show these teams.`}
                onClick={() => onOpenJudge(judge.id)}
                className="-mx-2 grid w-[calc(100%+16px)] grid-cols-[minmax(0,1fr)_auto_3.25rem] items-center gap-3 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-raised"
              >
                <span className="truncate">{judge.name}</span>
                <Blocks items={teams.map((t) => ({ id: t.teamId, label: t.teamName, done: t.scored }))} />
                <span className="text-right text-[13px] text-ink-2 tabular-nums">{scored} of {teams.length}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function EvenOut({ act }: { act: Act }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setBusy(true);
    setError(await act({ type: "evenOut" }));
    setBusy(false);
  }

  return (
    <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3 rounded-md bg-spice-dim px-4 py-3 animate-rise">
      <p role={error ? "alert" : undefined} className="min-w-60 flex-1">
        {error ?? "Two groups with the same theme have unequal numbers of teams. Teams with a score stay where they are."}
      </p>
      <Button variant="primary" disabled={busy} onClick={run}>{busy ? "Moving teams" : "Share teams evenly"}</Button>
    </div>
  );
}

/** Judged teams, best first in each theme. Rows slide to their new place as scores land. */
function Results({ board, rows, fresh }: { board: Board; rows: ResultRow[]; fresh: ReadonlySet<string> }) {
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
          <tr className="*:pt-6 *:font-normal">
            <th scope="col"><span className="sr-only">Place</span></th>
            <th scope="col"><span className="sr-only">Team</span></th>
            {CRITERIA.map(({ key, label }) => <th key={key} scope="col" className="text-right">{label}</th>)}
            <th scope="col" className="text-right">Total /{MAX_TOTAL}</th>
            <th scope="col" className="pl-8">Judges</th>
          </tr>
        </thead>
        {[...THEMES, null].map((theme) => {
          const total = board.projects.filter((p) => p.theme === theme).length;
          const judged = rows.filter((r) => r.project.theme === theme);
          if (total === 0) return null;
          return (
            <tbody key={theme ?? "none"}>
              <tr>
                <th scope="rowgroup" colSpan={9} className="border-b border-line pt-8 pb-3 font-normal first:pt-4">
                  <span className="text-lg font-medium">{theme ? THEME_LABELS[theme] : "No theme chosen"}</span>
                  <span className="ml-3 text-[13px] text-ink-2 tabular-nums">{judged.length} of {plural(total, "team")} judged</span>
                </th>
              </tr>
              {judged.map((row) => (
                <ResultRows
                  key={row.project.teamId}
                  row={row}
                  isFresh={row.judges.some(({ score }) => score && fresh.has(scoreKey(score)))}
                  open={open === row.project.teamId}
                  onToggle={() => setOpen(open === row.project.teamId ? null : row.project.teamId)}
                />
              ))}
            </tbody>
          );
        })}
      </table>
    </div>
  );
}

function ResultRows({ row, isFresh, open, onToggle }: { row: ResultRow; isFresh: boolean; open: boolean; onToggle: () => void }) {
  const { project, rank, average, judges, scored } = row;
  return (
    <Fragment>
      <motion.tr layout="position" onClick={onToggle} className={cn("group relative cursor-pointer *:py-3 hover:bg-panel", open && "bg-panel")}>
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
          <tr key={judge.id} className={cn("bg-panel text-[13px] text-ink-2 animate-rise *:pb-2.5", i === judges.length - 1 && "*:pb-4")} style={{ animationDelay: `${i * 40}ms` }}>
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
        ))}
    </Fragment>
  );
}

/** Fills its table row, then fades: this row just changed. */
export const Flash = () => (
  <span aria-hidden className="pointer-events-none absolute inset-y-0 left-0 w-[100cqw] rounded-md bg-spice-dim animate-flash" />
);
