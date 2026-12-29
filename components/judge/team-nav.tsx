"use client";

import { CaretLeft, CaretRight, CaretUpDown, Check } from "@phosphor-icons/react";
import { motion } from "motion/react";
import { useRef } from "react";
import { Button, ScoreShape } from "@/components/ui";
import { cn } from "@/lib/cn";
import { EXAMPLE } from "@/lib/example";
import type { JudgeTeam, JudgeView } from "@/lib/views";

/** Where the judge is in their list: a menu of teams, and one block per team that fills as they score. */
export function TeamNav({
  teams,
  waiting,
  current,
  onOpen,
}: {
  teams: JudgeTeam[];
  waiting: JudgeView["waiting"];
  current: JudgeTeam;
  onOpen: (teamId: string) => void;
}) {
  const menu = useRef<HTMLDivElement>(null);
  const index = teams.indexOf(current);
  // The example is in the list, but it isn't part of their work.
  const isExample = (team: JudgeTeam) => team.teamId === EXAMPLE.teamId;
  const real = teams.filter((t) => !isExample(t));
  const scored = real.filter((t) => t.score).length;
  const toCome = waiting.length > 0 && `${waiting.length} to come`;

  const choose = (teamId: string) => {
    menu.current?.hidePopover();
    onOpen(teamId);
  };

  return (
    <div className="flex min-w-0 flex-1 items-center gap-x-4 max-lg:order-last max-lg:basis-full max-lg:flex-wrap max-lg:pb-2.5">
      <button
        type="button"
        popoverTarget="team-menu"
        className="team-menu-button -ml-2 flex h-9 min-w-0 items-center gap-2 rounded-md px-2 text-left transition-colors hover:bg-raised max-lg:flex-1"
      >
        <span className="truncate font-medium">{current.teamName}</span>
        <CaretUpDown size={14} aria-hidden className="shrink-0 text-ink-3" />
        <span className="sr-only">Choose another team</span>
      </button>

      {/* With only the example there is nothing to track or step through yet. */}
      {real.length > 0 && (
        <div className="flex min-w-24 flex-1 gap-1 max-lg:order-last max-lg:basis-full lg:max-w-90" role="group" aria-label="Your teams">
          {teams.map((team) => (
            <button
              key={team.teamId}
              type="button"
              title={`${team.teamName}${isExample(team) ? ", for practice" : team.score ? `, scored ${team.score.total}` : ", not scored yet"}`}
              aria-label={`${team.teamName}, ${isExample(team) ? "for practice" : team.score ? "scored" : "not scored yet"}`}
              aria-current={team === current || undefined}
              onClick={() => onOpen(team.teamId)}
              className="group relative h-5 flex-1"
            >
              <span
                className={cn(
                  "absolute inset-x-0 top-1.5 h-1.5 rounded-[2px] transition-[background-color,transform] duration-300 ease-out group-hover:scale-y-150",
                  isExample(team) ? (team.score ? "border border-spice" : "border border-control") : team.score ? "bg-spice" : "bg-control/60 group-hover:bg-control"
                )}
              />
              {team === current && (
                <motion.span layoutId="current-team" className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-ink" />
              )}
            </button>
          ))}
        </div>
      )}

      <span className="text-[13px] whitespace-nowrap text-ink-2 tabular-nums">
        {real.length > 0 ? <>{scored} of {real.length} scored{toCome && <span className="max-sm:hidden">, {toCome}</span>}</> : toCome}
      </span>
      {real.length > 0 && (
        <div className="-ml-2 flex">
          <Button variant="quiet" className="w-9 px-0" aria-label="Previous team" disabled={index <= 0} onClick={() => onOpen(teams[index - 1].teamId)}>
            <CaretLeft size={16} />
          </Button>
          <Button variant="quiet" className="w-9 px-0" aria-label="Next team" disabled={index >= teams.length - 1} onClick={() => onOpen(teams[index + 1].teamId)}>
            <CaretRight size={16} />
          </Button>
        </div>
      )}

      <div
        ref={menu}
        id="team-menu"
        popover="auto"
        className="team-menu m-0 max-h-[60dvh] w-[min(440px,calc(100vw-40px))] overflow-y-auto rounded-lg border border-control bg-panel p-1.5 text-ink shadow-[0_16px_40px_rgb(6_4_2/0.6)]"
      >
        <ul>
          {teams.map((team) => (
            <li key={team.teamId}>
              <button
                type="button"
                onClick={() => choose(team.teamId)}
                className={cn(
                  "flex w-full items-center gap-3 rounded-md px-3 py-2 text-left transition-colors hover:bg-raised",
                  team === current && "bg-raised"
                )}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{team.teamName}</span>
                  <span className="block truncate text-[13px] text-ink-2">{team.title}</span>
                </span>
                {team.score ? (
                  <>
                    <ScoreShape score={team.score} />
                    <span className="w-6 text-right tabular-nums">{team.score.total}</span>
                    <Check size={14} aria-label="Scored" className="text-ink-3" />
                  </>
                ) : (
                  <span className="text-[13px] text-ink-3">{isExample(team) ? "Practice" : "To score"}</span>
                )}
              </button>
            </li>
          ))}
        </ul>
        {waiting.length > 0 && (
          <div className="mt-1.5 border-t border-line px-3 pt-3 pb-2 text-ink-3">
            <p className="text-[13px]">Not submitted yet</p>
            <ul className="mt-1.5 space-y-1">
              {waiting.map(({ teamId, teamName }) => <li key={teamId} className="truncate">{teamName}</li>)}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
