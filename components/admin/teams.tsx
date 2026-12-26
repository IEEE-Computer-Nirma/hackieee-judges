"use client";

import { Check, CheckCircle, CircleDashed, LockSimple, Plus, X } from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import { Confirm, NEW_PERSON, PersonDialog } from "@/components/admin/judges";
import type { Act } from "@/components/admin/portal";
import { Alert, Blocks, Button, fieldClass, Notice, plural, when } from "@/components/ui";
import { cn } from "@/lib/cn";
import { DATES, MAX_JUDGES, MIN_JUDGES, type Board } from "@/lib/types";
import { buildLoads, buildTeamRows, type JudgeLoad, type TeamRow } from "@/lib/views";

/** Which rows the list shows. A judge can only be missing on a team that has submitted. */
const FILTERS = {
  all: { label: "All", match: () => true },
  submitted: { label: "Submitted", match: (row: TeamRow) => row.project !== null },
  waiting: { label: "Not submitted", match: (row: TeamRow) => row.project === null },
  short: { label: "Needs judges", match: (row: TeamRow) => row.project !== null && row.judges.length < MIN_JUDGES },
};
type Filter = keyof typeof FILTERS;

/** Every team, whether it has submitted, and its judges, next to every judge with their load. */
export function Teams({ board, act }: { board: Board; act: Act }) {
  const [query, setQuery] = useState("");
  const [chosen, setChosen] = useState<Filter>("all");
  const [judgeId, setJudgeId] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<"fill" | "judge" | null>(null);
  const opener = useRef<HTMLButtonElement>(null);

  const all = buildTeamRows(board);
  const open = all.find((r) => r.team.teamId === openId);
  const filteredJudge = board.judges.find((j) => j.id === judgeId && j.isActive);
  const short = all.filter(FILTERS.short.match);
  // A filter that nothing matches any more switches itself off instead of showing an empty list.
  const filter = all.some(FILTERS[chosen].match) ? chosen : "all";
  const fillers = board.judges.filter((j) => j.isActive && !j.isAdmin);
  const canFill = short.some((r) => fillers.some((j) => !r.judges.some(({ judge }) => judge.id === j.id)));
  const needle = query.trim().toLowerCase();
  const rows = all.filter(
    (row) =>
      // The one being allocated stays in view, even when its new judges no longer match a filter.
      row === open ||
      ((!filteredJudge || row.judges.some(({ judge }) => judge.id === filteredJudge.id)) &&
        FILTERS[filter].match(row) &&
        (!needle ||
          [row.team.teamName, row.team.teamCode, row.team.leaderName, row.project?.title ?? ""].some((text) => text.toLowerCase().includes(needle))))
  );

  function close() {
    setOpenId(null);
    opener.current?.focus();
  }

  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start lg:gap-10">
      <section aria-labelledby="teams" className="min-w-0">
        <h1 id="teams" className="text-[22px] leading-tight font-medium">Teams</h1>
        <p className="mt-1.5 text-pretty text-ink-2">
          {board.projects.length} of {plural(all.length, "team")} submitted. Teams submit on {DATES.submitting}, judging is on {DATES.judging}.
        </p>

        {all.length === 0 ? (
          <Notice title="No teams yet">Software engineering teams show up here on their own once they pick that track on the main site.</Notice>
        ) : (
          <>
            <div role="group" aria-label="Show" className="mt-6 grid w-fit grid-cols-2 rounded-md border border-line p-0.5 max-sm:w-full sm:flex">
              {(Object.keys(FILTERS) as Filter[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={filter === key}
                  disabled={!all.some(FILTERS[key].match)}
                  onClick={() => setChosen(key)}
                  className={cn(
                    "flex h-8 items-center justify-center gap-2 rounded-sm px-3 text-[13px] whitespace-nowrap transition-[background-color,color,transform] duration-150 ease-out enabled:active:scale-[0.97] disabled:cursor-default disabled:text-ink-3",
                    filter === key ? "bg-raised text-ink" : "text-ink-2 enabled:hover:text-ink"
                  )}
                >
                  {FILTERS[key].label}
                  <span className={cn("tabular-nums", key === "short" && short.length > 0 ? "text-alert" : "text-ink-3")}>
                    {all.filter(FILTERS[key].match).length}
                  </span>
                </button>
              ))}
            </div>
            <div className="mt-5 flex flex-wrap items-end gap-3">
              <label className="text-[13px] text-ink-2 max-sm:w-full">
                Find a team
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  autoComplete="off"
                  className={cn(fieldClass, "mt-1.5 block w-56 text-sm max-sm:w-full")}
                />
              </label>
              {filteredJudge && (
                <Button onClick={() => setJudgeId(null)} className="animate-rise">
                  {filteredJudge.name}
                  <X size={14} aria-hidden />
                  <span className="sr-only">Show every team</span>
                </Button>
              )}
              {canFill && <Button onClick={() => setDialog("fill")} className="sm:ml-auto">Auto-fill to {MIN_JUDGES} judges</Button>}
            </div>

            {rows.length === 0 ? (
              <Notice title="No teams match">Try another name, or clear the filters.</Notice>
            ) : (
              <ul className="@container mt-5 -mx-3 space-y-0.5">
                {rows.map((row) => (
                  <Row
                    key={row.team.teamId}
                    row={row}
                    open={row === open}
                    onToggle={(button) => {
                      opener.current = button;
                      setOpenId(row === open ? null : row.team.teamId);
                    }}
                  />
                ))}
              </ul>
            )}
          </>
        )}
      </section>

      <aside
        id="judge-pane"
        aria-label="Judges and their load"
        className={cn(
          "flex flex-col rounded-lg border bg-panel transition-colors duration-300 max-lg:mt-10",
          "lg:sticky lg:top-20 lg:max-h-[calc(var(--screen)-7rem)] xl:top-8 xl:max-h-[calc(var(--screen)-4rem)]",
          open ? "border-control max-lg:sticky max-lg:bottom-3 max-lg:z-10 max-lg:max-h-[55dvh] max-lg:shadow-[0_16px_40px_rgb(6_4_2/0.6)]" : "border-line"
        )}
      >
        {open ? (
          <Allocate key={open.team.teamId} board={board} row={open} act={act} onDone={close} />
        ) : (
          <Loads board={board} selected={filteredJudge?.id ?? null} onSelect={setJudgeId} onAdd={() => setDialog("judge")} />
        )}
      </aside>

      {dialog === "judge" && <PersonDialog act={act} person={NEW_PERSON} title="Add a judge" onClose={() => setDialog(null)} />}
      {dialog === "fill" && (
        <Confirm
          title={`Auto-fill ${plural(short.length, "submission")}?`}
          action="Auto-fill"
          onConfirm={() => act({ type: "fill" })}
          onClose={() => setDialog(null)}
        >
          Every submitted project gets judges until it has {MIN_JUDGES}, starting with whoever has the fewest. Judges you picked stay, and
          people with the Admin role are skipped. You can change any of them afterwards.
        </Confirm>
      )}
    </div>
  );
}

function Row({ row: { team, project, judges }, open, onToggle }: { row: TeamRow; open: boolean; onToggle: (button: HTMLButtonElement) => void }) {
  return (
    <li
      className={cn(
        "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-1.5 rounded-md px-3 py-3 transition-colors",
        "@3xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)_auto]",
        open ? "bg-raised" : "hover:bg-panel"
      )}
    >
      <div className="min-w-0">
        <p className="flex items-center gap-2">
          {project ? (
            <CheckCircle size={16} weight="fill" aria-hidden className="shrink-0 text-ink-2" />
          ) : (
            <CircleDashed size={16} aria-hidden className="shrink-0 text-ink-3" />
          )}
          <span className={cn("truncate", !project && "text-ink-2")}>{team.teamName}</span>
        </p>
        <p className={cn("flex gap-3 pl-6 text-[13px]", project ? "text-ink-2" : "text-ink-3")}>
          <span className="truncate">{project ? project.title : `Not submitted, led by ${team.leaderName}`}</span>
          {project && (
            <span className="ml-auto shrink-0 text-ink-3 tabular-nums">
              <span className="sr-only">Submitted </span>
              <time dateTime={project.submittedAt} suppressHydrationWarning>{when(project.submittedAt)}</time>
            </span>
          )}
        </p>
      </div>
      <ul aria-label="Judges" className="col-start-1 flex min-w-0 flex-wrap gap-x-4 gap-y-0.5 pl-6 text-[13px] @3xl:col-start-2 @3xl:pl-0 @3xl:row-start-1">
        {judges.map(({ judge, score }) => (
          <li key={judge.id} className={cn("flex items-center gap-1.5", score ? "text-ink" : "text-ink-2")}>
            {judge.name}
            {score && <Check size={12} weight="bold" aria-label="has scored" className="text-spice" />}
          </li>
        ))}
        {judges.length < MIN_JUDGES && (
          <li className={project ? "text-alert" : "text-ink-3"}>{judges.length === 0 ? "No judges yet" : `${MIN_JUDGES - judges.length} more needed`}</li>
        )}
      </ul>
      <Button
        variant={open || (project && judges.length === 0) ? "outline" : "quiet"}
        aria-expanded={open}
        aria-controls="judge-pane"
        onClick={(e) => onToggle(e.currentTarget)}
        className="col-start-2 row-span-2 row-start-1 w-34 @3xl:col-start-3 @3xl:row-span-1"
      >
        {open ? "Done" : judges.length === 0 ? "Allocate judges" : "Change judges"}
        <span className="sr-only"> for {team.teamName}</span>
      </Button>
    </li>
  );
}

const PaneHeader = ({ children }: { children: React.ReactNode }) => (
  <div className="flex shrink-0 items-start justify-between gap-3 py-3.5 pr-3 pl-5">{children}</div>
);
const paneList = "min-h-0 overflow-y-auto px-2 pb-2";
const paneRow = "flex w-full items-start gap-3 rounded-md px-3 py-2 text-left transition-colors";

/** One block per team, filled once it is scored and faint until it is submitted: the row's length is the judge's load. */
function LoadLine({ load, note }: { load: JudgeLoad; note?: React.ReactNode }) {
  return (
    <span className="min-w-0 flex-1">
      <span className="flex items-baseline justify-between gap-3">
        <span className="truncate">{load.judge.name}</span>
        <span className="shrink-0 text-[13px] text-ink-2 tabular-nums">{plural(load.teams.length, "team")}</span>
      </span>
      <span className="mt-1 flex min-h-5 items-center justify-between gap-3 text-[13px] text-ink-3 tabular-nums">
        <Blocks items={load.teams.map((t) => ({ id: t.teamId, label: t.teamName, done: t.scored, waiting: !t.submitted }))} />
        <span className="ml-auto shrink-0">{note || (load.teams.length > 0 && `${load.scored} scored`)}</span>
      </span>
    </span>
  );
}

/** Every judge's load. Choosing one shows only their teams. */
function Loads({ board, selected, onSelect, onAdd }: { board: Board; selected: string | null; onSelect: (judgeId: string | null) => void; onAdd: () => void }) {
  const loads = buildLoads(board).filter((l) => l.judge.isActive);
  return (
    <>
      <PaneHeader>
        <h2 className="pt-1 text-lg font-medium">Judges</h2>
        <Button variant="quiet" onClick={onAdd} className="px-2.5">
          <Plus size={14} aria-hidden />
          Add judge
        </Button>
      </PaneHeader>
      {loads.length === 0 ? (
        <p className="px-5 pb-5 text-pretty text-ink-2">Nobody yet. Add judges here, then allocate them to teams.</p>
      ) : (
        <ul className={paneList}>
          {loads.map((load) => {
            const on = load.judge.id === selected;
            return (
              <li key={load.judge.id}>
                <button
                  type="button"
                  aria-pressed={on}
                  title={on ? "Show every team" : `Show only ${load.judge.name}'s teams`}
                  onClick={() => onSelect(on ? null : load.judge.id)}
                  className={cn(paneRow, on ? "bg-raised" : "hover:bg-raised")}
                >
                  <LoadLine load={load} />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

/** The same judges as tick boxes for one team. Each tick is saved straight away. */
function Allocate({ board, row, act, onDone }: { board: Board; row: TeamRow; act: Act; onDone: () => void }) {
  const [pending, setPending] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [error, setError] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);

  const { teamId, teamName } = row.team;
  const allocated = new Map(row.judges.map(({ judge, score }) => [judge.id, Boolean(score)]));
  const isOn = (id: string) => pending.get(id) ?? allocated.has(id);
  // A removed judge whose score still counts takes one of the places.
  const loads = buildLoads(board).filter((l) => l.judge.isActive || allocated.has(l.judge.id));
  const count = loads.filter((l) => isOn(l.judge.id)).length;

  async function toggle(judgeId: string, on: boolean) {
    setPending((now) => new Map(now).set(judgeId, on));
    setError(await act({ type: "allocate", teamId, judgeId, on }));
    setPending((now) => new Map([...now].filter(([id]) => id !== judgeId)));
  }

  return (
    <>
      <PaneHeader>
        <div className="min-w-0 pt-1">
          <h2 ref={heading} tabIndex={-1} className="text-lg leading-snug font-medium text-pretty outline-none">Judges for {teamName}</h2>
          <p role="status" className={cn("mt-0.5 text-[13px] tabular-nums", count < MIN_JUDGES ? "text-alert" : "text-ink-2")}>
            {count} of {MAX_JUDGES} allocated
          </p>
        </div>
        <Button variant="primary" onClick={onDone}>Done</Button>
      </PaneHeader>
      {error && <Alert className="mx-3 mb-3 shrink-0">{error}</Alert>}
      {loads.length === 0 ? (
        <p className="px-5 pb-5 text-pretty text-ink-2">There are no judges yet. Press Done, then Add judge.</p>
      ) : (
        <ul className={paneList}>
          {loads.map((load) => {
            const { id } = load.judge;
            const on = isOn(id);
            const locked = allocated.get(id) === true;
            const disabled = locked || pending.has(id) || (!on && count >= MAX_JUDGES);
            return (
              <li key={id}>
                <label className={cn(paneRow, disabled ? "text-ink-3" : "cursor-pointer hover:bg-raised", locked && "text-ink")}>
                  <input type="checkbox" className="mt-0.5 size-4 shrink-0" checked={on} disabled={disabled} onChange={() => void toggle(id, !on)} />
                  <LoadLine
                    load={load}
                    note={locked && <span className="flex items-center gap-1.5"><LockSimple size={13} aria-hidden /> Scored this one</span>}
                  />
                </label>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
