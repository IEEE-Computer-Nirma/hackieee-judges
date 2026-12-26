"use client";

import { Check, CheckCircle, CircleDashed, LockSimple, MagnifyingGlass, Plus, X } from "@phosphor-icons/react";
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
    <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start lg:gap-8">
      <section aria-labelledby="teams" className="min-w-0">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <div>
            <h1 id="teams" className="text-[22px] leading-tight font-medium">Teams</h1>
            <p className="mt-1 text-pretty text-ink-2">
              {board.projects.length} of {all.length} submitted. Submissions {DATES.submitting}, judging {DATES.judging}.
            </p>
          </div>
          {canFill && <Button onClick={() => setDialog("fill")}>Auto-fill to {MIN_JUDGES} judges</Button>}
        </div>

        {all.length === 0 ? (
          <Notice title="No teams yet">Software engineering teams show up here on their own once they pick that track on the main site.</Notice>
        ) : (
          <>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <div role="group" aria-label="Show" className="grid grid-cols-2 rounded-md border border-line p-0.5 max-sm:w-full sm:flex">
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
              <label className="relative min-w-44 flex-1">
                <span className="sr-only">Find a team, project or leader</span>
                <MagnifyingGlass size={16} aria-hidden className="pointer-events-none absolute top-2.5 left-3 text-ink-3" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Find a team"
                  autoComplete="off"
                  className={cn(fieldClass, "w-full pl-9 text-sm")}
                />
              </label>
              {filteredJudge && (
                <Button onClick={() => setJudgeId(null)} className="animate-rise">
                  {filteredJudge.name}
                  <X size={14} aria-hidden />
                  <span className="sr-only">Show every team</span>
                </Button>
              )}
            </div>

            {rows.length === 0 ? (
              <Notice title="No teams match">Try another name, or clear the filters.</Notice>
            ) : (
              <div className="@container mt-3 -mx-3">
                <div aria-hidden className={cn("hidden gap-x-4 px-3 py-1.5 text-[13px] text-ink-3 @xl:grid", COLUMNS)}>
                  <span>Team</span>
                  <span>Submitted</span>
                  <span>Judges</span>
                </div>
                <ul className="divide-y divide-line border-y border-line">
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
              </div>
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

const COLUMNS = "@xl:grid-cols-[minmax(0,5fr)_7.25rem_minmax(0,7fr)_5rem]";

function Row({ row: { team, project, judges }, open, onToggle }: { row: TeamRow; open: boolean; onToggle: (button: HTMLButtonElement) => void }) {
  const Status = project ? CheckCircle : CircleDashed;
  return (
    <li
      className={cn(
        "grid grid-cols-[minmax(0,1fr)_5rem] items-center gap-x-4 gap-y-1 px-3 py-2 text-[13px] transition-colors",
        COLUMNS,
        open ? "bg-raised" : "hover:bg-panel"
      )}
    >
      <div className="min-w-0">
        <p className={cn("truncate text-sm", !project && "text-ink-2")}>{team.teamName}</p>
        <p className="truncate text-ink-3">{project ? project.title : `Led by ${team.leaderName}`}</p>
      </div>
      <p className={cn("col-start-1 flex items-center gap-1.5 whitespace-nowrap tabular-nums @xl:col-auto", project ? "text-ink-2" : "text-ink-3")}>
        <Status size={14} weight={project ? "fill" : "regular"} aria-hidden className="shrink-0" />
        {project ? (
          <>
            <span className="sr-only">Submitted </span>
            <time dateTime={project.submittedAt} suppressHydrationWarning>{when(project.submittedAt)}</time>
          </>
        ) : (
          "Not submitted"
        )}
      </p>
      <ul aria-label="Judges" className="col-start-1 flex min-w-0 flex-wrap gap-x-3.5 @xl:col-auto">
        {judges.map(({ judge, score }) => (
          <li key={judge.id} className={cn("flex items-center gap-1", score ? "text-ink" : "text-ink-2")}>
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
        className="col-start-2 row-span-2 row-start-1 h-8 px-0 text-[13px] @xl:col-auto @xl:row-auto"
      >
        {open ? "Done" : judges.length === 0 ? "Allocate" : "Change"}
        <span className="sr-only"> judges for {team.teamName}</span>
      </Button>
    </li>
  );
}

const PaneHeader = ({ children }: { children: React.ReactNode }) => (
  <div className="flex shrink-0 items-start justify-between gap-3 py-3.5 pr-3 pl-5">{children}</div>
);
const paneList = "min-h-0 overflow-y-auto px-2 pb-2";
const paneRow = "flex min-h-9 w-full items-center gap-3 rounded-md px-3 py-1.5 text-left transition-colors";

/** One block per team, filled once it is scored and faint until it is submitted: the row's length is the judge's load. */
const LoadLine = ({ load, note }: { load: JudgeLoad; note?: React.ReactNode }) => (
  <>
    <span className="min-w-0 flex-1 truncate">{load.judge.name}</span>
    <span className="max-w-20">
      <Blocks items={load.teams.map((t) => ({ id: t.teamId, label: t.teamName, done: t.scored, waiting: !t.submitted }))} />
    </span>
    <span className="w-15 shrink-0 text-right text-[13px] text-ink-2 tabular-nums">
      {note ?? plural(load.teams.length, "team")}
      <span className="sr-only">, {load.scored} scored</span>
    </span>
  </>
);

/** Every judge's load. Choosing one shows only their teams. */
function Loads({ board, selected, onSelect, onAdd }: { board: Board; selected: string | null; onSelect: (judgeId: string | null) => void; onAdd: () => void }) {
  const loads = buildLoads(board).filter((l) => l.judge.isActive);
  return (
    <>
      <PaneHeader>
        <div className="pt-1">
          <h2 className="text-lg leading-snug font-medium">Judges</h2>
          <p className="mt-0.5 text-[13px] text-ink-3">Filled blocks are scored</p>
        </div>
        <Button variant="quiet" onClick={onAdd} className="px-2.5" aria-label="Add judge">
          <Plus size={14} aria-hidden />
          Add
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
                  <input type="checkbox" className="size-4 shrink-0" checked={on} disabled={disabled} onChange={() => void toggle(id, !on)} />
                  <LoadLine
                    load={load}
                    note={locked ? <span title="Already scored this team, so they stay on it" className="inline-flex items-center gap-1"><LockSimple size={12} aria-hidden /> Scored</span> : undefined}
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
