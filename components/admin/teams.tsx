"use client";

import { X } from "@phosphor-icons/react";
import { useState } from "react";
import { Flash } from "@/components/admin/results";
import { scoreKey, type Act } from "@/components/admin/portal";
import { Button, Notice, ScoreShape } from "@/components/ui";
import { cn } from "@/lib/cn";
import { MAX_TOTAL, THEME_SHORT_LABELS, THEMES, type Board, type Judge, type Score, type Theme } from "@/lib/types";
import { buildLoads, buildTeamRows } from "@/lib/views";

/** Which team is with which judge, and the place to change it. */
export function Teams({
  board,
  act,
  fresh,
  judgeFilter,
  onClearJudge,
}: {
  board: Board;
  act: Act;
  fresh: ReadonlySet<string>;
  judgeFilter: string | null;
  onClearJudge: () => void;
}) {
  const [theme, setTheme] = useState<Theme | null>(null);
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);

  const loads = buildLoads(board).filter((l) => l.judge.isActive);
  const filteredJudge = board.judges.find((j) => j.id === judgeFilter);
  const needle = query.trim().toLowerCase();
  const all = buildTeamRows(board);
  const rows = all.filter(
    ({ project, judges }) =>
      (!filteredJudge || judges.some((j) => j.judge.id === filteredJudge.id)) &&
      (!theme || filteredJudge || project.theme === theme) &&
      (!needle || [project.teamName, project.title, project.teamCode].some((text) => text.toLowerCase().includes(needle)))
  );

  if (all.length === 0) {
    return <Notice title="No submissions yet">Teams are allocated here on their own as soon as they submit a project on the main site.</Notice>;
  }

  return (
    <div>
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
        <div>
          <label htmlFor="team-search" className="block text-[13px] text-ink-2">Find a team</label>
          <input
            id="team-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoComplete="off"
            className="mt-1.5 h-9 w-64 rounded-md border border-control bg-panel px-3 transition-colors hover:border-ink-3"
          />
        </div>
        {filteredJudge ? (
          <Button onClick={onClearJudge} className="animate-rise">
            {filteredJudge.name}
            <X size={14} aria-hidden />
            <span className="sr-only">Show every judge</span>
          </Button>
        ) : (
          <div role="group" aria-label="Theme" className="flex">
            {[null, ...THEMES].map((t) => (
              <Button key={t ?? "all"} variant="quiet" aria-pressed={theme === t} onClick={() => setTheme(t)} className={cn(theme === t && "bg-raised text-ink")}>
                {t ? THEME_SHORT_LABELS[t] : "All themes"}
              </Button>
            ))}
          </div>
        )}
      </div>
      {error && <p role="alert" className="mt-4 rounded-md bg-alert-dim px-4 py-3 text-alert">{error}</p>}

      {rows.length === 0 ? (
        filteredJudge && !needle ? (
          <Notice title={`${filteredJudge.name} has no teams`}>Move a team to them here, or use Even out teams if it is showing above.</Notice>
        ) : (
          <Notice title="No teams match">Try another name, or clear the filters.</Notice>
        )
      ) : (
        <div className="@container mt-6 overflow-x-auto">
          <table className="w-full min-w-[820px] table-fixed text-left">
            <colgroup>
              <col />
              <col className="w-36" />
              <col className="w-72" />
              <col className="w-40" />
            </colgroup>
            <thead className="border-b border-line text-[13px] text-ink-3">
              <tr className="*:pb-2 *:font-normal">
                <th scope="col">Team</th>
                <th scope="col">Theme</th>
                <th scope="col">Judge</th>
                <th scope="col" className="text-right">Score /{MAX_TOTAL}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ project, judges }) => (
                <tr key={project.teamId} className="*:py-2 *:align-top hover:bg-panel">
                  <td className="relative pr-6">
                    {judges.some(({ score }) => score && fresh.has(scoreKey(score))) && <Flash />}
                    <span className="relative block truncate">{project.teamName}</span>
                    <span className="relative block truncate text-[13px] text-ink-2">{project.title}</span>
                  </td>
                  <td className="relative pt-2.5! text-ink-2">{project.theme ? THEME_SHORT_LABELS[project.theme] : "Not chosen"}</td>
                  <td className="relative space-y-1.5 pr-6">
                    {judges.length === 0 && <span className="text-alert">No judge</span>}
                    {judges.map(({ judge, score }) => (
                      <JudgeCell
                        key={judge.id}
                        judge={judge}
                        score={score}
                        teamName={project.teamName}
                        options={loads
                          .filter((l) => l.judge.theme === project.theme && !judges.some((j) => j.judge.id === l.judge.id))
                          .map((l) => ({ id: l.judge.id, label: `${l.judge.name} (${l.teams.length})` }))}
                        onMove={async (toJudgeId) =>
                          setError(await act({ type: "moveTeam", teamId: project.teamId, fromJudgeId: judge.id, toJudgeId }))
                        }
                      />
                    ))}
                  </td>
                  <td className="relative space-y-1.5 text-right">
                    {judges.map(({ judge, score }) => (
                      <span key={judge.id} className="flex h-8 items-center justify-end gap-3">
                        {score ? (
                          <>
                            <ScoreShape score={score} />
                            <span className="w-6 tabular-nums">{score.total}</span>
                          </>
                        ) : (
                          <span className="text-[13px] text-ink-3">Waiting</span>
                        )}
                      </span>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function JudgeCell({
  judge,
  score,
  teamName,
  options,
  onMove,
}: {
  judge: Judge;
  score: Score | null;
  teamName: string;
  options: { id: string; label: string }[];
  onMove: (toJudgeId: string) => Promise<void>;
}) {
  const [moving, setMoving] = useState(false);

  // A scored team can't move: the score belongs to the judge who gave it.
  if (score || options.length === 0) return <span className="flex h-8 items-center truncate">{judge.name}</span>;

  return (
    <select
      aria-label={`Judge for ${teamName}`}
      value={judge.id}
      disabled={moving}
      onChange={async (e) => {
        setMoving(true);
        await onMove(e.target.value);
        setMoving(false);
      }}
      className="-ml-2.5 h-8 w-[calc(100%+10px)] rounded-md border border-line bg-ground px-2 transition-colors hover:border-control disabled:text-ink-3"
    >
      <option value={judge.id}>{moving ? "Moving" : judge.name}</option>
      <optgroup label="Move to (teams they have)">
        {options.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
      </optgroup>
    </select>
  );
}
