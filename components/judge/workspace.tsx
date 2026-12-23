"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ScorePanel } from "@/components/judge/score-panel";
import { Submission } from "@/components/judge/submission";
import { TeamNav } from "@/components/judge/team-nav";
import { Viewer } from "@/components/judge/viewer";
import { LAST_JUDGE_KEY } from "@/components/picker";
import { Notice, Wordmark } from "@/components/ui";
import { useLive } from "@/hooks/use-live";
import { useLocalValue } from "@/hooks/use-local-value";
import { prefetch, useRemote } from "@/hooks/use-remote";
import { cn } from "@/lib/cn";
import { THEME_SHORT_LABELS, type ProjectDetail, type ScoreValues } from "@/lib/types";
import type { JudgeTeam, JudgeView } from "@/lib/views";

const POLL_MS = 15_000;
const projectUrl = (team: JudgeTeam) => `/api/projects/${team.teamId}?v=${encodeURIComponent(team.updatedAt)}`;

export function Workspace({ initial, initialTeamId }: { initial: { data: JudgeView; etag: string }; initialTeamId: string | null }) {
  const judgeId = initial.data.judge.id;
  const { data, error, post } = useLive<JudgeView>(`/api/judge/${judgeId}`, POLL_MS, initial);
  const { judge, teams } = data ?? initial.data;

  const [chosenId, setChosenId] = useState(initialTeamId);
  const [expanded, setExpanded] = useState(false);
  const [, rememberJudge] = useLocalValue(LAST_JUDGE_KEY);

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

  useEffect(() => rememberJudge(judgeId), [judgeId, rememberJudge]);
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
        <Link href="/" aria-label="HackIEEE judging, back to the list of judges" className="rounded-sm max-sm:hidden">
          <Wordmark />
        </Link>
        <p className="min-w-0 truncate text-ink-2">
          <span className="text-ink">{judge.name}</span>
          <span className="max-sm:hidden">, {THEME_SHORT_LABELS[judge.theme]} panel</span>
        </p>
        {error && (
          <p role="status" className="ml-auto truncate text-[13px] text-alert">
            {error.status === 0 ? "Offline. Your scores stay on this device until you save." : error.message}
          </p>
        )}
        <Link href="/" className={cn("shrink-0 text-[13px] text-ink-2 underline-offset-4 hover:text-ink hover:underline", !error && "ml-auto")}>
          Not you?
        </Link>
      </header>

      {!current ? (
        <main className="flex-1">
          <Notice title="No teams assigned to you yet">
            Teams appear here on their own once projects are submitted. You can leave this page open.
          </Notice>
        </main>
      ) : (
        <main className={cn("grid min-h-0 flex-1", !expanded && "lg:grid-cols-[minmax(480px,5fr)_6fr]")}>
          <section
            aria-label="Submission and scores"
            className={cn("flex min-h-0 flex-col lg:border-r lg:border-line", expanded && "lg:hidden")}
          >
            <TeamNav teams={teams} current={current} onOpen={open} />
            <Submission key={current.teamId} team={current} project={project} error={projectError} onRetry={retry} />
            <ScorePanel
              key={`score-${current.teamId}`}
              judgeId={judgeId}
              team={current}
              next={nextUnscored}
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
