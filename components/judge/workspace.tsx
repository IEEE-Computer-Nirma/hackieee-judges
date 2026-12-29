"use client";

import { ListBullets } from "@phosphor-icons/react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { RoleSwitch, SignOut } from "@/components/account";
import { Home } from "@/components/judge/home";
import { ScorePanel } from "@/components/judge/score-panel";
import { Submission } from "@/components/judge/submission";
import { TeamNav } from "@/components/judge/team-nav";
import { Viewer } from "@/components/judge/viewer";
import { Button, Wordmark } from "@/components/ui";
import { useLive } from "@/hooks/use-live";
import { useLocalValue } from "@/hooks/use-local-value";
import { prefetch, useRemote } from "@/hooks/use-remote";
import { cn } from "@/lib/cn";
import { EXAMPLE } from "@/lib/example";
import { CRITERIA, type ProjectDetail, type Score, type ScoreValues } from "@/lib/types";
import type { JudgeTeam, JudgeView } from "@/lib/views";

const POLL_MS = 30_000;
const projectUrl = (team: JudgeTeam) => `/api/projects/${team.teamId}?v=${encodeURIComponent(team.updatedAt)}`;
const goHome = () => window.history.pushState(null, "", window.location.pathname);

export function Workspace({
  initial,
  isAdmin,
  readOnly,
}: {
  initial: { data: JudgeView; etag: string };
  isAdmin: boolean;
  /** An admin looking at someone else's panel. The server refuses their scores too. */
  readOnly: boolean;
}) {
  const judgeId = initial.data.judge.id;
  const { data, error, post } = useLive<JudgeView>(`/api/judge/${judgeId}`, POLL_MS, initial);
  const { judge, teams, waiting } = data;

  // The address says which team is open, so Back, reload and links work. Without one it is the home page.
  const chosenId = useSearchParams().get("team");
  const [expanded, setExpanded] = useState(false);
  const [practice, setPractice] = useLocalValue(`judging:example:${judgeId}`);

  const example = useMemo<JudgeTeam>(() => ({ ...EXAMPLE, score: practice ? (JSON.parse(practice) as Score) : null }), [practice]);
  const list = [example, ...teams];
  const current = list.find((t) => t.teamId === chosenId) ?? null;
  const onExample = current === example;
  const index = current ? teams.indexOf(current) : -1;
  // The example is never "next": it doesn't count.
  const nextUnscored = [...teams.slice(index + 1), ...teams.slice(0, Math.max(index, 0))].find((t) => !t.score) ?? null;

  const { data: project, error: projectError, retry } = useRemote<ProjectDetail>(current && !onExample ? projectUrl(current) : null);

  useEffect(() => {
    if (nextUnscored) prefetch(projectUrl(nextUnscored));
  }, [nextUnscored]);

  const open = useCallback((teamId: string) => {
    window.history.pushState(null, "", `?team=${teamId}`);
    setExpanded(false);
  }, []);
  const save = useCallback((teamId: string, scores: ScoreValues, review: string) => post({ teamId, scores, review }), [post]);
  const practise = useCallback(async (teamId: string, scores: ScoreValues, review: string) => {
    const total = CRITERIA.reduce((sum, { key }) => sum + scores[key], 0);
    setPractice(JSON.stringify({ ...scores, teamId, judgeId, review, total, updatedAt: "" } satisfies Score));
    return null;
  }, [judgeId, setPractice]);

  const detail = onExample ? EXAMPLE : project;

  return (
    <div className="flex min-h-(--screen) flex-col lg:h-(--screen)">
      <header className="flex shrink-0 flex-wrap items-center gap-x-6 border-b border-line px-5 lg:h-14 lg:flex-nowrap">
        <Wordmark className={cn("shrink-0", current ? "max-xl:hidden" : "max-sm:hidden")} />
        {current && (
          <>
            <Button variant="quiet" onClick={goHome} className="-ml-2.5 px-2.5 lg:-mr-3">
              <ListBullets size={16} aria-hidden />
              All teams
            </Button>
            <TeamNav teams={list} waiting={waiting} current={current} onOpen={open} />
          </>
        )}
        <p className={cn("max-w-52 truncate text-ink-2 lg:ml-auto", current && "max-sm:hidden")}>{judge.name}</p>
        <div className="flex h-12 shrink-0 items-center gap-3 max-lg:ml-auto">
          {!readOnly && isAdmin && <RoleSwitch at="judge" judgeId={judgeId} />}
          {!readOnly && <SignOut className="-mr-2.5" />}
        </div>
      </header>

      {readOnly && (
        <p className="flex shrink-0 items-center gap-4 bg-spice-dim px-5 py-2 text-[13px]">
          <span className="min-w-0 flex-1">Viewing {judge.name}&apos;s panel (read-only).</span>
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
        <Home example={example} teams={teams} waiting={waiting} readOnly={readOnly} onOpen={open} />
      ) : (
        <>
          {onExample && (
            <p className="shrink-0 bg-spice-dim px-5 py-2 text-[13px]">
              <strong className="font-medium">This is an example, so you can see how judging works.</strong> Try everything: nothing you do here is sent or counted.
            </p>
          )}
          <main className={cn("grid min-h-0 flex-1", !expanded && "lg:grid-cols-[minmax(480px,5fr)_6fr]")}>
            <section
              aria-label="Submission and scores"
              className={cn("flex min-h-0 flex-col lg:border-r lg:border-line", expanded && "lg:hidden")}
            >
              <Submission key={current.teamId} team={current} project={detail} error={onExample ? null : projectError} onRetry={retry} />
              <ScorePanel
                key={`score-${current.teamId}`}
                judgeId={judgeId}
                team={current}
                next={nextUnscored}
                readOnly={readOnly}
                practice={onExample}
                onSave={onExample ? practise : save}
                onOpen={open}
                onHome={goHome}
              />
            </section>
            <Viewer key={`view-${current.teamId}`} project={detail} expanded={expanded} onExpand={setExpanded} />
          </main>
        </>
      )}
    </div>
  );
}
