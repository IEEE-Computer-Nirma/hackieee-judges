"use client";

import { motion } from "motion/react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Judges } from "@/components/admin/judges";
import { Overview } from "@/components/admin/overview";
import { Results } from "@/components/admin/results";
import { AccessDenied, SignIn } from "@/components/admin/sign-in";
import { Teams } from "@/components/admin/teams";
import { Button, Notice, Placeholder, Wordmark } from "@/components/ui";
import type { AdminAction } from "@/app/api/admin/route";
import { useLive } from "@/hooks/use-live";
import { cn } from "@/lib/cn";
import type { Board, Score } from "@/lib/types";
import type { AdminView } from "@/lib/views";

const POLL_MS = 3000;
const TABS = [
  { key: "scores", label: "Scores" },
  { key: "teams", label: "Teams" },
  { key: "judges", label: "Judges" },
] as const;
type Tab = (typeof TABS)[number]["key"];

/** Sends a change and returns an error message, or null when it worked. */
export type Act = (action: AdminAction) => Promise<string | null>;

export const scoreKey = (s: Score) => `${s.teamId}:${s.judgeId}:${s.updatedAt}`;
const NOTHING: ReadonlySet<string> = new Set();

/** Scores that arrived with the latest update, so their rows can light up for a moment. */
function useFreshScores(board: Board | null): ReadonlySet<string> {
  const [previous, setPrevious] = useState(board);
  const [fresh, setFresh] = useState(NOTHING);

  if (board !== previous) {
    const known = new Set(previous?.scores.map(scoreKey));
    setPrevious(board);
    setFresh(previous && board ? new Set(board.scores.map(scoreKey).filter((key) => !known.has(key))) : NOTHING);
  }
  useEffect(() => {
    if (fresh.size === 0) return;
    const timer = setTimeout(() => setFresh(NOTHING), 2000);
    return () => clearTimeout(timer);
  }, [fresh]);

  return fresh;
}

export function Portal({ signInFailed }: { signInFailed: boolean }) {
  const { data, error, refresh, post } = useLive<AdminView>("/api/admin", POLL_MS, null);
  const [tab, setTab] = useState<Tab>("scores");
  const [judgeFilter, setJudgeFilter] = useState<string | null>(null);
  const act = useCallback<Act>((action) => post(action), [post]);
  const board = data?.board ?? null;
  const fresh = useFreshScores(board);

  if (error?.status === 401) return <SignIn failed={signInFailed} />;
  if (error?.status === 403) return <AccessDenied message={error.message} />;
  if (!data || !board) {
    return error ? (
      <main className="grid min-h-(--screen) place-items-center">
        <Notice title="The admin portal couldn't be loaded" action={<Button variant="primary" onClick={refresh}>Try again</Button>}>
          {error.message}
        </Notice>
      </main>
    ) : (
      <Loading />
    );
  }

  const showJudge = (judgeId: string) => {
    setJudgeFilter(judgeId);
    setTab("teams");
  };

  return (
    <div className="min-h-(--screen)">
      <header className="sticky top-0 z-10 flex h-14 items-center gap-x-7 border-b border-line bg-ground px-6 max-md:gap-x-4 max-md:px-4">
        <Link href="/" aria-label="HackIEEE Judges Portal home" className="rounded-sm max-sm:hidden">
          <Wordmark />
        </Link>
        <nav aria-label="Admin sections" className="flex h-full">
          {TABS.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              aria-current={tab === key ? "page" : undefined}
              onClick={() => {
                setTab(key);
                setJudgeFilter(null);
              }}
              className={cn(
                "relative h-full px-3 max-sm:px-2 transition-colors -outline-offset-4!",
                tab === key ? "text-ink" : "text-ink-2 hover:text-ink"
              )}
            >
              {label}
              {tab === key && <motion.span layoutId="admin-tab" className="absolute inset-x-3 bottom-0 h-0.5 bg-ink max-sm:inset-x-2" />}
            </button>
          ))}
        </nav>
        <p role="status" className={cn("ml-auto flex items-center gap-2 text-[13px]", error ? "text-alert" : "text-ink-2")}>
          <span aria-hidden className={cn("size-2 rounded-full", error ? "bg-alert" : "bg-spice")} />
          {error ? "Reconnecting" : "Live"}
        </p>
        <form action="/auth/signout" method="post" className="flex items-center gap-3">
          <span className="max-w-48 truncate text-[13px] text-ink-2 max-md:hidden" title={data.admin.email}>
            {data.admin.name ?? data.admin.email}
          </span>
          <Button type="submit" variant="quiet" className="-mr-3 max-sm:px-2">Sign out</Button>
        </form>
      </header>

      <Overview board={board} act={act} selectedJudge={judgeFilter} onSelectJudge={showJudge} />

      <main key={tab} className="px-6 pt-8 pb-20 animate-rise max-md:px-4">
        {tab === "scores" && <Results board={board} fresh={fresh} />}
        {tab === "teams" && (
          <Teams board={board} act={act} fresh={fresh} judgeFilter={judgeFilter} onClearJudge={() => setJudgeFilter(null)} />
        )}
        {tab === "judges" && <Judges board={board} act={act} />}
      </main>
    </div>
  );
}

function Loading() {
  return (
    <div role="status" aria-label="Loading the admin portal">
      <div className="flex h-14 items-center border-b border-line px-6">
        <Wordmark />
      </div>
      <div className="grid gap-10 border-b border-line px-6 py-7 lg:grid-cols-[240px_1fr]">
        <Placeholder className="h-16 w-40" />
        <div className="grid gap-x-10 gap-y-6 md:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="space-y-4">
              <Placeholder className="w-28" />
              <Placeholder />
              <Placeholder />
              <Placeholder />
            </div>
          ))}
        </div>
      </div>
      <div className="space-y-5 px-6 pt-10">
        <Placeholder className="w-48" />
        <Placeholder />
        <Placeholder />
        <Placeholder />
      </div>
    </div>
  );
}
