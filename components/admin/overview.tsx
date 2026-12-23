"use client";

import { Minus, Plus } from "@phosphor-icons/react";
import { useState } from "react";
import type { Act } from "@/components/admin/portal";
import { Dialog } from "@/components/dialog";
import { Button, RollingNumber, TeamBlocks } from "@/components/ui";
import { cn } from "@/lib/cn";
import { THEME_SHORT_LABELS, THEMES, type Board } from "@/lib/types";
import { buildLoads, loadGap, type JudgeLoad } from "@/lib/views";

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Always on screen: how many judges, how many teams each one has, and how far they are. */
export function Overview({
  board,
  act,
  selectedJudge,
  onSelectJudge,
}: {
  board: Board;
  act: Act;
  selectedJudge: string | null;
  onSelectJudge: (judgeId: string) => void;
}) {
  const loads = buildLoads(board).filter((l) => l.judge.isActive);
  const assigned = new Set(board.assignments.map((a) => a.teamId));
  const withoutJudge = board.projects.filter((p) => !assigned.has(p.teamId));
  const uneven = THEMES.filter((theme) => loadGap(loads, theme) > 1);

  return (
    <section aria-label="Judges and their teams" className="border-b border-line px-6 py-7 max-md:px-4">
      <div className="grid gap-x-14 gap-y-8 lg:grid-cols-[220px_minmax(0,1fr)]">
        <div>
          <p className="flex items-baseline gap-1.5">
            <RollingNumber value={board.scores.length} className="text-[44px] font-medium tracking-[-0.02em]" />
            <span className="text-lg text-ink-2 tabular-nums">of {board.assignments.length}</span>
          </p>
          <p className="mt-1 text-ink-2">scores in</p>
          <p className="mt-4 text-[13px] text-ink-2">
            {plural(board.projects.length, "team")} and {plural(loads.length, "judge")}
          </p>
          <JudgesPerTeam board={board} act={act} />
        </div>

        <div className="grid gap-x-10 gap-y-7 md:grid-cols-3">
          {THEMES.map((theme) => {
            const panel = loads.filter((l) => l.judge.theme === theme);
            return (
              <div key={theme}>
                <h2 className="flex items-baseline justify-between border-b border-line pb-2 text-[13px]">
                  {THEME_SHORT_LABELS[theme]}
                  <span className="text-ink-3">{panel.length ? "Teams" : ""}</span>
                </h2>
                {panel.length === 0 ? (
                  <p className="pt-3 text-[13px] text-ink-2">No judges yet. Add one under Judges.</p>
                ) : (
                  <ul className="mt-1">
                    {panel.map((load) => (
                      <li key={load.judge.id}>
                        <JudgeLoadRow load={load} selected={load.judge.id === selectedJudge} onSelect={onSelectJudge} />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {withoutJudge.length > 0 && (
        <p className="mt-6 rounded-md bg-alert-dim px-4 py-3 text-alert">
          {withoutJudge.length === 1 ? "1 team has" : `${withoutJudge.length} teams have`} no judge:{" "}
          {withoutJudge.map((p) => p.teamName).join(", ")}.{" "}
          {withoutJudge.some((p) => !p.theme)
            ? "A team needs a theme on the main site before it can get a judge."
            : "Add a judge to their theme and they are allocated on their own."}
        </p>
      )}
      {uneven.length > 0 && <EvenOut themes={uneven.map((t) => THEME_SHORT_LABELS[t])} act={act} />}
    </section>
  );
}

function JudgeLoadRow({ load, selected, onSelect }: { load: JudgeLoad; selected: boolean; onSelect: (id: string) => void }) {
  const { judge, teams, scored } = load;
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={`${judge.name}, ${plural(teams.length, "team")}, ${scored} scored. Show these teams.`}
      onClick={() => onSelect(judge.id)}
      className={cn(
        "-mx-2 grid w-[calc(100%+16px)] grid-cols-[minmax(0,1fr)_auto_1.5rem] items-center gap-3 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-raised",
        selected && "bg-raised"
      )}
    >
      <span className="truncate">{judge.name}</span>
      <TeamBlocks teams={teams} />
      <RollingNumber value={teams.length} className="justify-self-end text-[15px]" />
    </button>
  );
}

function EvenOut({ themes, act }: { themes: string[]; act: Act }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setBusy(true);
    setError(await act({ type: "evenOut" }));
    setBusy(false);
  }

  return (
    <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3 rounded-md bg-spice-dim px-4 py-3 animate-rise">
      <p className="min-w-60 flex-1">
        {error ?? `${themes.join(" and ")} judges don't have equal numbers of teams. Teams that are already scored stay with their judge.`}
      </p>
      <Button variant="primary" disabled={busy} onClick={run}>{busy ? "Moving teams" : "Even out teams"}</Button>
    </div>
  );
}

/** Changing this touches every judge's list, so it asks first and says what will happen. */
function JudgesPerTeam({ board, act }: { board: Board; act: Act }) {
  const [asked, setAsked] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const current = board.judgesPerTeam;
  const smallestPanel = Math.min(...THEMES.map((t) => board.judges.filter((j) => j.isActive && j.theme === t).length));
  const full = current >= Math.min(10, smallestPanel);

  async function confirm() {
    if (asked === null) return;
    setBusy(true);
    const failure = await act({ type: "setJudgesPerTeam", count: asked });
    setBusy(false);
    setError(failure);
    if (!failure) setAsked(null);
  }

  return (
    <>
      <div className="mt-3 flex items-center gap-2 text-[13px] text-ink-2">
        <span id="per-team">Judges per team</span>
        <div role="group" aria-labelledby="per-team" className="flex items-center rounded-md border border-control">
          <Button variant="quiet" className="size-8 rounded-r-none px-0" aria-label="One fewer judge per team" disabled={current <= 1} onClick={() => setAsked(current - 1)}>
            <Minus size={12} />
          </Button>
          <RollingNumber value={current} className="min-w-5 justify-center text-sm text-ink" />
          <Button
            variant="quiet"
            className="size-8 rounded-l-none px-0"
            aria-label="One more judge per team"
            title={full ? "Every theme needs more judges first" : undefined}
            disabled={full}
            onClick={() => setAsked(current + 1)}
          >
            <Plus size={12} />
          </Button>
        </div>
      </div>

      {asked !== null && (
        <Dialog title={`Have ${plural(asked, "judge")} score each team?`} onClose={() => setAsked(null)}>
          <p className="mt-2 text-ink-2">
            {asked > current
              ? "Every team gets another judge from its theme, so each judge's list grows. A team's result becomes the average of its judges."
              : "Extra judges are taken off teams they haven't scored yet. Scores that are already in are kept."}
          </p>
          {error && <p role="alert" className="mt-3 text-alert">{error}</p>}
          <div className="mt-6 flex justify-end gap-2">
            <Button variant="quiet" onClick={() => setAsked(null)}>Cancel</Button>
            <Button variant="primary" disabled={busy} onClick={confirm}>{busy ? "Updating" : "Update teams"}</Button>
          </div>
        </Dialog>
      )}
    </>
  );
}
