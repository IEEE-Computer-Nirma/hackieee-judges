import { ArrowRight, CircleDashed } from "@phosphor-icons/react";
import { Button, plural, ScoreShape } from "@/components/ui";
import { EXAMPLE } from "@/lib/example";
import { DATES, MAX_TOTAL } from "@/lib/types";
import type { JudgeTeam, JudgeView } from "@/lib/views";

/** Where a judge starts: every team they were given, what they have scored, and a way into each one. */
export function Home({
  example,
  teams,
  waiting,
  readOnly,
  onOpen,
}: {
  example: JudgeTeam;
  teams: JudgeTeam[];
  waiting: JudgeView["waiting"];
  readOnly: boolean;
  onOpen: (teamId: string) => void;
}) {
  const scored = teams.filter((t) => t.score).length;
  const next = teams.find((t) => !t.score);
  const summary =
    teams.length === 0
      ? waiting.length === 0
        ? `No teams assigned yet. Try the example while you wait. Judging is on ${DATES.judging}.`
        : `${plural(waiting.length, "team")} assigned, none submitted yet. The deadline is ${DATES.deadline}. Try the example while you wait.`
      : `${scored} of ${teams.length} scored${waiting.length > 0 ? `, ${waiting.length} still to submit` : ""}. ${
          scored === teams.length && waiting.length === 0 ? "That's everything, thank you. You can still edit your scores." : `Judging is on ${DATES.judging}.`
        }`;

  return (
    <main className="min-h-0 flex-1 overflow-y-auto px-5">
      <div className="mx-auto max-w-4xl py-8 animate-rise">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
          <div>
            <h1 className="text-[22px] leading-tight font-medium">Your teams</h1>
            <p className="mt-1 max-w-[60ch] text-pretty text-ink-2">{summary}</p>
          </div>
          {!readOnly && (next || teams.length === 0) && (
            <Button variant="primary" onClick={() => onOpen((next ?? example).teamId)}>
              {!next ? "Try the example" : scored > 0 ? "Continue judging" : "Start judging"}
              <ArrowRight size={16} aria-hidden />
            </Button>
          )}
        </div>

        <ul className="mt-6 divide-y divide-line border-y border-line">
          {[example, ...teams].map((team) => (
            <li key={team.teamId}>
              <button
                type="button"
                onClick={() => onOpen(team.teamId)}
                className="group grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 px-3 py-3 text-left transition-colors hover:bg-panel sm:grid-cols-[minmax(0,1fr)_7.5rem_7rem]"
              >
                <span className="min-w-0">
                  <span className="block truncate">{team.teamName}</span>
                  <span className="block truncate text-[13px] text-ink-3">{team.title}</span>
                </span>
                <span className="flex items-center gap-3 text-[13px] text-ink-3 max-sm:justify-end">
                  {team.score ? (
                    <>
                      <ScoreShape score={team.score} />
                      <span className="tabular-nums"><span className="text-lg text-ink">{team.score.total}</span> /{MAX_TOTAL}</span>
                    </>
                  ) : team.teamId === EXAMPLE.teamId ? "For practice" : "Not scored yet"}
                </span>
                <span className="flex items-center justify-end gap-1.5 text-[13px] text-sand max-sm:col-span-2 max-sm:mt-1 max-sm:justify-start">
                  {readOnly ? "View" : team.score ? "Edit scores" : team.teamId === EXAMPLE.teamId ? "Try it" : "Score"}
                  <ArrowRight size={14} aria-hidden className="transition-transform duration-200 ease-out group-hover:translate-x-0.5" />
                </span>
              </button>
            </li>
          ))}
          {waiting.map(({ teamId, teamName }) => (
            <li key={teamId} className="flex items-center justify-between gap-6 px-3 py-3 text-ink-3">
              <span className="truncate">{teamName}</span>
              <span className="flex shrink-0 items-center gap-1.5 text-[13px]"><CircleDashed size={14} aria-hidden /> Not submitted yet</span>
            </li>
          ))}
        </ul>
      </div>
    </main>
  );
}
