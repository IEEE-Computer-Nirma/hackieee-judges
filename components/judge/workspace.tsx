"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { RoleSwitch, SignOut } from "@/components/account";
import { ScorePanel } from "@/components/judge/score-panel";
import { Submission } from "@/components/judge/submission";
import { TeamNav } from "@/components/judge/team-nav";
import { Viewer } from "@/components/judge/viewer";
import { Notice, Wordmark } from "@/components/ui";
import { useLive } from "@/hooks/use-live";
import { prefetch, useRemote } from "@/hooks/use-remote";
import { cn } from "@/lib/cn";
import { DATES, type ProjectDetail, type ScoreValues } from "@/lib/types";
import type { JudgeTeam, JudgeView } from "@/lib/views";

const POLL_MS = 30_000;
const projectUrl = (team: JudgeTeam) => `/api/projects/${team.teamId}?v=${encodeURIComponent(team.updatedAt)}`;

export function Workspace({
  initial,
  initialTeamId,
  isAdmin,
  readOnly,
}: {
  initial: { data: JudgeView; etag: string };
  initialTeamId: string | null;
  isAdmin: boolean;
  /** An admin looking at someone else's panel. The server refuses their scores too. */
  readOnly: boolean;
}) {
  const judgeId = initial.data.judge.id;
  const { data, error, post } = useLive<JudgeView>(`/api/judge/${judgeId}`, POLL_MS, initial);
  const { judge, teams, waiting } = data;

  const [chosenId, setChosenId] = useState(initialTeamId);
  const [expanded, setExpanded] = useState(false);

  // Open on the team in the link, else the first one still to score.
  const current = teams.find((t) => t.teamId === chosenId) ?? teams.find((t) => !t.score) ?? teams[0] ?? null;
  const index = current ? teams.indexOf(current) : -1;
  const nextUnscored = current
    ? ([...teams.slice(index + 1), ...teams.slice(0, index)].find((t) => !t.score) ?? null)
    : null;
  const currentId = current?.teamId ?? null;
  // Stay on this team until the judge moves on. Saving its score must not skip ahead.
  if (currentId !== chosenId) setChosenId(currentId);

  const { data: project, error: projectError, retry } = useRemote<ProjectDetail>(current ? projectUrl(current) : null);

  useEffect(() => {
    if (currentId) window.history.replaceState(null, "", `?team=${currentId}`);
  }, [currentId]);
  useEffect(() => {
    if (nextUnscored) prefetch(projectUrl(nextUnscored));
  }, [nextUnscored]);

  const open = useCallback((teamId: string) => {
    setChosenId(teamId);
    setExpanded(false);
  }, []);
  const save = useCallback((teamId: string, scores: ScoreValues) => post({ teamId, scores }), [post]);

  return (
    <div className="flex min-h-(--screen) flex-col lg:h-(--screen)">
      <header className="flex h-14 shrink-0 items-center gap-6 border-b border-line px-5">
        <Wordmark className="max-md:hidden" />
        <p className="min-w-0 truncate">
          {judge.name}
        </p>
        <p className="ml-auto shrink-0 text-[13px] text-ink-3 max-md:hidden">Judging is on {DATES.judging}</p>
        <div className="flex shrink-0 items-center gap-3 max-md:ml-auto">
          {!readOnly && isAdmin && <RoleSwitch at="judge" judgeId={judgeId} />}
          {!readOnly && <SignOut className="-mr-2.5" />}
        </div>
      </header>

      {readOnly && (
        <p className="flex shrink-0 items-center gap-4 bg-spice-dim px-5 py-2 text-[13px]">
          <span className="min-w-0 flex-1">This is what {judge.name} sees. Only they can save their scores.</span>
          <Link href="/admin?view=judges" prefetch={false} className="shrink-0 text-sand underline-offset-4 hover:underline">Back to admin</Link>
        </p>
      )}
      {error && (
        <p role="alert" className="shrink-0 bg-alert-dim px-5 py-2 text-[13px] text-alert">
          {error.status === 0 ? "Offline. Your picks stay on this device until you save." : error.message}{" "}
          {/* A full page load, so the server looks at the sign-in again. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          {(error.status === 401 || error.status === 403) && <a href="/" className="underline underline-offset-4">Sign in again. Your picks are kept.</a>}
        </p>
      )}

      {!current ? (
        <main className="flex-1">
          {waiting.length > 0 ? (
            <Notice
              title={waiting.length === 1 ? "You have 1 team to judge" : `You have ${waiting.length} teams to judge`}
              action={
                <ul aria-label="Your teams" className="w-full max-w-xs divide-y divide-line border-y border-line text-left">
                  {waiting.map(({ teamId, teamName }) => <li key={teamId} className="truncate py-2.5">{teamName}</li>)}
                </ul>
              }
            >
              Nothing is submitted yet. Teams have until {DATES.deadline}, and judging is on {DATES.judging}. Each project opens here once it is in.
            </Notice>
          ) : (
            <Notice title="No teams assigned to you yet">
              They appear here on their own once an organizer gives you some. Judging is on {DATES.judging}.
            </Notice>
          )}
        </main>
      ) : (
        <main className={cn("grid min-h-0 flex-1", !expanded && "lg:grid-cols-[minmax(480px,5fr)_6fr]")}>
          <section
            aria-label="Submission and scores"
            className={cn("flex min-h-0 flex-col lg:border-r lg:border-line", expanded && "lg:hidden")}
          >
            <TeamNav teams={teams} waiting={waiting} current={current} onOpen={open} />
            <Submission key={current.teamId} team={current} project={project} error={projectError} onRetry={retry} />
            <ScorePanel
              key={`score-${current.teamId}`}
              judgeId={judgeId}
              team={current}
              next={nextUnscored}
              readOnly={readOnly}
              onSave={save}
              onOpen={open}
            />
          </section>
          <Viewer key={`view-${current.teamId}`} project={project} expanded={expanded} onExpand={setExpanded} />
        </main>
      )}
    </div>
  );
}
