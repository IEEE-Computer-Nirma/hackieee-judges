"use client";

import { Ranking, UsersThree, Stack } from "@phosphor-icons/react";
import { motion } from "motion/react";
import { useCallback, useEffect, useState } from "react";
import { RoleSwitch, SignOut } from "@/components/account";
import { Judges, PersonDialog } from "@/components/admin/judges";
import { Scores } from "@/components/admin/scores";
import { Teams } from "@/components/admin/teams";
import { Button, buttonClass, Notice, Wordmark } from "@/components/ui";
import type { AdminAction } from "@/app/api/admin/route";
import { useLive } from "@/hooks/use-live";
import { cn } from "@/lib/cn";
import { MIN_JUDGES, type Board, type Score } from "@/lib/types";
import { buildTeamRows, type AdminView } from "@/lib/views";

const POLL_MS = 10_000;
const VIEWS = ["scores", "teams", "judges"] as const;
type View = (typeof VIEWS)[number];

/** Sends a change and returns an error message, or null when it worked. */
export type Act = (action: AdminAction) => Promise<string | null>;

export const scoreKey = (s: Score) => `${s.teamId}:${s.judgeId}:${s.updatedAt}`;
const NOTHING: ReadonlySet<string> = new Set();

/** Scores that arrived with the latest update, so their rows can light up for a moment. */
function useFreshScores(board: Board): ReadonlySet<string> {
  const [previous, setPrevious] = useState(board);
  const [fresh, setFresh] = useState(NOTHING);

  if (board !== previous) {
    const known = new Set(previous.scores.map(scoreKey));
    setPrevious(board);
    setFresh(new Set(board.scores.map(scoreKey).filter((key) => !known.has(key))));
  }
  useEffect(() => {
    if (fresh.size === 0) return;
    const timer = setTimeout(() => setFresh(NOTHING), 2000);
    return () => clearTimeout(timer);
  }, [fresh]);

  return fresh;
}

export function Portal({ initial, initialView }: { initial: { data: AdminView; etag: string }; initialView: unknown }) {
  const { data, error, post } = useLive<AdminView>("/api/admin", POLL_MS, initial);
  const { me, board } = data;
  const [view, setView] = useState<View>(VIEWS.find((v) => v === initialView) ?? "scores");
  const [judgeFilter, setJudgeFilter] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const act = useCallback<Act>((action) => post(action), [post]);
  const fresh = useFreshScores(board);

  if (error?.status === 401 || error?.status === 403) {
    return (
      <main className="grid min-h-(--screen) place-items-center">
        {/* A full page load, so the server looks at the sign-in again. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <Notice title={error.message} action={<a href="/" className={buttonClass("primary")}>Go to sign-in</a>}>
          Nothing you saved is lost.
        </Notice>
      </main>
    );
  }

  function open(next: View, judgeId: string | null = null) {
    setView(next);
    setJudgeFilter(judgeId);
    window.history.replaceState(null, "", `?view=${next}`);
  }

  const active = board.judges.filter((j) => j.isActive);
  const nav = [
    { key: "scores", label: "Live scores", icon: Ranking, count: null, attention: null },
    {
      key: "teams", label: "Teams", icon: Stack, count: board.projects.length,
      attention: buildTeamRows(board).some((t) => t.judges.length < MIN_JUDGES) ? "some teams need more judges" : null,
    },
    {
      key: "judges", label: "Judges", icon: UsersThree, count: active.length,
      attention: active.some((j) => !j.email) ? "some judges have no email" : null,
    },
  ] as const;

  return (
    <div className="min-h-(--screen) xl:grid xl:grid-cols-[232px_minmax(0,1fr)]">
      <aside className="top-0 z-10 flex border-line bg-ground max-xl:sticky max-xl:flex-wrap max-xl:items-center max-xl:gap-x-6 max-xl:border-b max-xl:px-6 max-md:px-4 xl:sticky xl:h-(--screen) xl:flex-col xl:border-r xl:p-4">
        <Wordmark className="max-lg:hidden xl:mx-3 xl:mt-3 xl:mb-9 xl:self-start" />
        <nav aria-label="Admin sections" className="flex max-xl:-ml-3 xl:flex-col xl:gap-0.5">
          {nav.map(({ key, label, icon: Icon, count, attention }) => (
            <button
              key={key}
              type="button"
              aria-current={view === key ? "page" : undefined}
              onClick={() => open(key)}
              className={cn(
                "relative flex h-14 items-center gap-2.5 px-3 text-left transition-colors -outline-offset-4! xl:h-10 xl:rounded-md",
                view === key ? "text-ink" : "text-ink-2 hover:text-ink"
              )}
            >
              {view === key && (
                <motion.span
                  layoutId="admin-view"
                  className="absolute inset-x-0 bottom-0 bg-ink max-xl:h-0.5 xl:inset-0 xl:rounded-md xl:bg-raised"
                />
              )}
              <Icon size={18} aria-hidden className="relative max-sm:hidden" />
              <span className="relative">{label}</span>
              {attention && (
                <span title={attention} className="relative size-1.5 rounded-full bg-alert">
                  <span className="sr-only">, {attention}</span>
                </span>
              )}
              {count !== null && <span className="relative ml-auto text-[13px] text-ink-3 tabular-nums max-xl:hidden">{count}</span>}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-3 max-xl:ml-auto max-md:order-first max-md:w-full max-md:justify-between max-md:pt-3 xl:mt-auto xl:flex-col xl:items-stretch">
          {me.judgeId ? (
            <RoleSwitch at="admin" judgeId={me.judgeId} />
          ) : (
            <Button onClick={() => setJoining(true)} className="max-md:hidden">Join as a judge</Button>
          )}
          <div className="ml-auto max-xl:-mr-2.5 xl:ml-0 xl:border-t xl:border-line xl:px-3 xl:pt-4">
            <p className="truncate max-xl:hidden">{me.name}</p>
            <p className="truncate text-[13px] text-ink-3 max-xl:hidden" title={me.email}>{me.email}</p>
            <div className="flex items-center justify-between xl:mt-2 xl:-ml-2.5">
              <SignOut />
              <p role="status" className={cn("flex items-center gap-2 text-[13px] max-xl:hidden", error ? "text-alert" : "text-ink-2")}>
                <span aria-hidden className={cn("size-1.5 rounded-full", error ? "bg-alert" : "bg-spice")} />
                {error ? "Reconnecting" : "Live"}
              </p>
            </div>
          </div>
        </div>
      </aside>

      <main key={view} className="mx-auto w-full max-w-[1320px] min-w-0 px-8 pt-8 pb-28 animate-rise max-md:px-4">
        {view === "scores" && <Scores board={board} act={act} fresh={fresh} onOpenJudge={(id) => open("teams", id)} />}
        {view === "teams" && (
          <Teams board={board} act={act} fresh={fresh} judgeFilter={judgeFilter} onClearJudge={() => setJudgeFilter(null)} />
        )}
        {view === "judges" && <Judges board={board} act={act} me={me} />}
      </main>

      {joining && (
        <PersonDialog
          board={board}
          act={act}
          person={{ id: null, name: me.name === me.email ? "" : me.name, email: me.email, groupId: null, isAdmin: false }}
          title="Join as a judge"
          onClose={() => setJoining(false)}
        />
      )}
    </div>
  );
}
