"use client";

import { Check, LockSimple, X } from "@phosphor-icons/react";
import { useState } from "react";
import { scoreKey, type Act } from "@/components/admin/portal";
import { Flash } from "@/components/admin/scores";
import { Dialog } from "@/components/dialog";
import { Alert, Button, fieldClass, Notice, plural, points } from "@/components/ui";
import { cn } from "@/lib/cn";
import { MAX_JUDGES, MAX_TOTAL, MIN_JUDGES, THEME_SHORT_LABELS, type Board } from "@/lib/types";
import { buildGroups, buildLoads, buildResults, buildTeamRows, type TeamRow } from "@/lib/views";

const NO_GROUP = "none";

/** Which group and which judges each team has, and the place to change both. */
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
  const [query, setQuery] = useState("");
  const [groupFilter, setGroupFilter] = useState("");
  const [onlyShort, setOnlyShort] = useState(false);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const all = buildTeamRows(board);
  const averages = new Map(buildResults(board).map((r) => [r.project.teamId, r.average.total]));
  const filteredJudge = board.judges.find((j) => j.id === judgeFilter);
  const short = all.filter((t) => t.judges.length < MIN_JUDGES).length;
  const themeOf = new Map<string | null, string | null>(board.groups.map((g) => [g.id, g.theme]));
  const needle = query.trim().toLowerCase();
  const rows = all.filter(
    ({ project, judges }) =>
      (!filteredJudge || judges.some((j) => j.judge.id === filteredJudge.id)) &&
      (!groupFilter || (project.groupId ?? NO_GROUP) === groupFilter) &&
      (!onlyShort || judges.length < MIN_JUDGES) &&
      (!needle || [project.teamName, project.title, project.teamCode].some((text) => text.toLowerCase().includes(needle)))
  );
  const picked = rows.filter((r) => selected.has(r.project.teamId)).map((r) => r.project.teamId);
  const editingRow = all.find((r) => r.project.teamId === editing);

  async function assign(teamIds: string[], groupId: string) {
    setBusy(true);
    const failure = await act({ type: "assignTeams", teamIds, groupId });
    setBusy(false);
    setError(failure);
    if (!failure) setSelected(new Set());
  }

  function toggle(teamIds: string[], on: boolean) {
    const next = new Set(selected);
    teamIds.forEach((id) => (on ? next.add(id) : next.delete(id)));
    setSelected(next);
  }

  if (all.length === 0) {
    return <Notice title="No submissions yet">Teams get a group on their own as soon as they submit a project on the main site.</Notice>;
  }

  return (
    <>
      <h1 className="text-[22px] leading-tight font-medium">Teams</h1>
      <p className="mt-1.5 text-pretty text-ink-2">
        Each team is scored by everyone in its group. Use Change to pick other judges for one team.
      </p>

      <div className="mt-7 flex flex-wrap items-end gap-3">
        <label className="text-[13px] text-ink-2">
          Find a team
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoComplete="off"
            className={cn(fieldClass, "mt-1.5 block w-64 text-sm")}
          />
        </label>
        <label className="text-[13px] text-ink-2">
          Group
          <select value={groupFilter} onChange={(e) => setGroupFilter(e.target.value)} className={cn(fieldClass, "mt-1.5 block w-48 text-sm")}>
            <option value="">All groups</option>
            {board.groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            <option value={NO_GROUP}>No group</option>
          </select>
        </label>
        {(short > 0 || onlyShort) && (
          <Button aria-pressed={onlyShort} onClick={() => setOnlyShort(!onlyShort)} className={cn(onlyShort && "border-ink-3 bg-raised")}>
            Fewer than {MIN_JUDGES} judges
            <span className="text-alert tabular-nums">{short}</span>
          </Button>
        )}
        {filteredJudge && (
          <Button onClick={onClearJudge} className="animate-rise">
            {filteredJudge.name}
            <X size={14} aria-hidden />
            <span className="sr-only">Show every judge</span>
          </Button>
        )}
      </div>
      {error && <Alert className="mt-5">{error}</Alert>}

      {rows.length === 0 ? (
        <Notice title="No teams match">Try another name, or clear the filters.</Notice>
      ) : (
        <div className="@container mt-6 overflow-x-auto">
          <table className="w-full min-w-[900px] table-fixed text-left">
            <colgroup>
              <col className="w-11" />
              <col className="w-[27%]" />
              <col className="w-48" />
              <col />
              <col className="w-24" />
            </colgroup>
            <thead className="border-b border-line text-[13px] text-ink-3">
              <tr className="*:pb-2.5 *:font-normal">
                <th scope="col" className="pl-3">
                  <input
                    type="checkbox"
                    aria-label="Select every team in the list"
                    className="block size-4"
                    checked={picked.length === rows.length}
                    ref={(el) => {
                      if (el) el.indeterminate = picked.length > 0 && picked.length < rows.length;
                    }}
                    onChange={(e) => toggle(rows.map((r) => r.project.teamId), e.target.checked)}
                  />
                </th>
                <th scope="col">Team</th>
                <th scope="col">Group</th>
                <th scope="col" className="pl-6">Judges</th>
                <th scope="col" className="pr-3 text-right">Average /{MAX_TOTAL}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ project, judges }) => {
                const average = averages.get(project.teamId);
                return (
                  <tr key={project.teamId} className={cn("relative *:py-3 *:align-middle hover:bg-panel", selected.has(project.teamId) && "bg-panel")}>
                    <td className="relative pl-3">
                      {judges.some(({ score }) => score && fresh.has(scoreKey(score))) && <Flash />}
                      <input
                        type="checkbox"
                        aria-label={`Select ${project.teamName}`}
                        className="relative block size-4"
                        checked={selected.has(project.teamId)}
                        onChange={(e) => toggle([project.teamId], e.target.checked)}
                      />
                    </td>
                    <td className="relative pr-6">
                      <span className="block truncate">{project.teamName}</span>
                      <span className="block truncate text-[13px] text-ink-2">
                        {project.title}
                        {project.theme !== themeOf.get(project.groupId) && (
                          <span className="text-ink-3">, {project.theme ? THEME_SHORT_LABELS[project.theme] : "no theme chosen"}</span>
                        )}
                      </span>
                    </td>
                    <td className="relative">
                      <select
                        aria-label={`Group for ${project.teamName}`}
                        value={project.groupId ?? ""}
                        disabled={busy}
                        onChange={(e) => void assign([project.teamId], e.target.value)}
                        className={cn(fieldClass, "w-full px-2")}
                      >
                        {!project.groupId && <option value="">No group</option>}
                        {board.groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                      </select>
                    </td>
                    <td className="relative pl-6">
                      <div className="flex items-center gap-3">
                        <JudgeNames judges={judges} />
                        <Button variant="quiet" className="-my-1 ml-auto px-2.5" aria-label={`Change judges for ${project.teamName}`} onClick={() => setEditing(project.teamId)}>
                          Change
                        </Button>
                      </div>
                    </td>
                    <td className="relative pr-3 text-right tabular-nums">
                      {average === undefined ? <span className="text-ink-3">-</span> : points(average)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {picked.length > 0 && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void assign(picked, String(new FormData(e.currentTarget).get("group")));
          }}
          className="sticky bottom-6 mx-auto mt-6 flex w-fit max-w-full flex-wrap items-center gap-3 rounded-lg border border-control bg-raised py-2.5 pr-2.5 pl-5 shadow-[0_16px_40px_rgb(6_4_2/0.6)] animate-rise"
        >
          <p className="mr-2 tabular-nums">{plural(picked.length, "team")} selected</p>
          <select name="group" aria-label="Group for the selected teams" className={cn(fieldClass, "w-48 border-control")}>
            {board.groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
          <Button type="submit" variant="primary" disabled={busy || board.groups.length === 0}>{busy ? "Assigning" : "Assign to group"}</Button>
          <Button variant="quiet" onClick={() => setSelected(new Set())} className="px-2.5 hover:bg-line">Clear</Button>
        </form>
      )}

      {editingRow && <TeamJudges key={editing} board={board} row={editingRow} act={act} onClose={() => setEditing(null)} />}
    </>
  );
}

function JudgeNames({ judges }: { judges: TeamRow["judges"] }) {
  if (judges.length === 0) return <span className="text-alert">No judges</span>;
  return (
    <ul className="flex min-w-0 flex-wrap gap-x-4 gap-y-0.5 text-[13px]">
      {judges.map(({ judge, score }) => (
        <li key={judge.id} className={cn("flex items-center gap-1.5", score ? "text-ink" : "text-ink-2")}>
          {judge.name}
          {score && <Check size={12} weight="bold" aria-label="scored" className="text-spice" />}
        </li>
      ))}
      {judges.length < MIN_JUDGES && <li className="text-alert">{MIN_JUDGES - judges.length} more needed</li>}
    </ul>
  );
}

/** Choose the exact judges of one team, from its group or any other. */
function TeamJudges({ board, row, act, onClose }: { board: Board; row: TeamRow; act: Act; onClose: () => void }) {
  const [chosen, setChosen] = useState(row.judges.map((j) => j.judge.id));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const scored = new Set(row.judges.filter((j) => j.score).map((j) => j.judge.id));
  const load = new Map(buildLoads(board).map((l) => [l.judge.id, l.teams.length]));
  const groups = buildGroups(board)
    .map((g) => ({ id: g.group.id, name: g.group.name, judges: g.judges.map((l) => l.judge) }))
    .sort((a, b) => Number(b.id === row.project.groupId) - Number(a.id === row.project.groupId));
  const listed = new Set(groups.flatMap((g) => g.judges.map((j) => j.id)));
  // Also judges without a group, and removed judges whose score still counts for this team.
  const others = board.judges.filter((j) => !listed.has(j.id) && (j.isActive || scored.has(j.id)));

  async function save() {
    setBusy(true);
    const failure = await act({ type: "setTeamJudges", teamId: row.project.teamId, judgeIds: chosen });
    setBusy(false);
    if (failure) setError(failure);
    else onClose();
  }

  return (
    <Dialog title={`Judges for ${row.project.teamName}`} onClose={onClose}>
      <p className="mt-2 text-ink-2">Pick {MIN_JUDGES} or {MAX_JUDGES}. The result is the average of their scores.</p>
      <div className="-mx-2 mt-5 max-h-[46dvh] space-y-5 overflow-y-auto px-2">
        {[...groups, { id: "others", name: "Not in a group", judges: others }].map(({ id, name, judges }) =>
          judges.length === 0 ? null : (
            <fieldset key={id}>
              <legend className="text-[13px] text-ink-3">{name}</legend>
              <div className="mt-1.5">
                {judges.map((judge) => {
                  const on = chosen.includes(judge.id);
                  const locked = scored.has(judge.id);
                  const full = !on && chosen.length >= MAX_JUDGES;
                  return (
                    <label
                      key={judge.id}
                      className={cn(
                        "-mx-2 flex min-h-9 items-center gap-3 rounded-md px-2 transition-colors",
                        locked || full ? "text-ink-3" : "cursor-pointer hover:bg-raised"
                      )}
                    >
                      <input
                        type="checkbox"
                        className="size-4"
                        checked={on}
                        disabled={locked || full}
                        onChange={() => setChosen(on ? chosen.filter((c) => c !== judge.id) : [...chosen, judge.id])}
                      />
                      <span className="min-w-0 flex-1 truncate">{judge.name}</span>
                      {locked ? (
                        <span className="flex items-center gap-1.5 text-[13px]"><LockSimple size={13} aria-hidden /> Already scored</span>
                      ) : (
                        <span className="text-[13px] text-ink-3 tabular-nums">{plural(load.get(judge.id) ?? 0, "team")}</span>
                      )}
                    </label>
                  );
                })}
              </div>
            </fieldset>
          )
        )}
      </div>
      {error && <p role="alert" className="mt-3 text-alert">{error}</p>}
      <div className="mt-6 flex items-center gap-2">
        <p role="status" className={cn("mr-auto text-[13px] tabular-nums", chosen.length < MIN_JUDGES ? "text-alert" : "text-ink-2")}>
          {chosen.length} of {MAX_JUDGES} chosen
        </p>
        <Button variant="quiet" onClick={onClose}>Cancel</Button>
        <Button variant="primary" disabled={busy || chosen.length === 0} onClick={save}>{busy ? "Saving" : "Save judges"}</Button>
      </div>
    </Dialog>
  );
}
