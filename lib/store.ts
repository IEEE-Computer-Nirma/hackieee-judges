import "server-only";
import { BoardCache, ValueCache, type CachedBoard } from "@/lib/cache";
import { callDb, type Args } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { EXAMPLE } from "@/lib/example";
import { loadRepoTree, repoTtlSeconds, type RepoTree } from "@/lib/github";
import { createRedis } from "@/lib/redis";
import { checkSite, type SiteStatus } from "@/lib/site-check";
import type { Board, ProjectDetail } from "@/lib/types";

// Kept on globalThis so `next dev` reloads don't lose the caches.
const globals = globalThis as { __judging?: { board: BoardCache; values: ValueCache } };

function caches() {
  if (!globals.__judging) {
    const redis = createRedis();
    globals.__judging = {
      board: new BoardCache(() => callDb<Board>("judging_state"), redis),
      values: new ValueCache(redis),
    };
  }
  return globals.__judging;
}

export const getBoard = (): Promise<CachedBoard> => caches().board.get();

/** Runs a judging_* function that changes something, and caches the board it returns. */
export async function writeBoard(fn: string, args: Args) {
  return caches().board.put(await callDb<Board>(fn, args));
}

/** Cached per saved version: when a team edits its submission, the key changes with it. */
export async function getProject(teamId: string): Promise<ProjectDetail> {
  if (teamId === EXAMPLE.teamId) return EXAMPLE;
  const { board } = await getBoard();
  const summary = board.projects.find((p) => p.teamId === teamId);
  if (!summary) throw new AppError("This project is no longer available.", 404);

  const project = await caches().values.get<ProjectDetail | null>(
    `hackieee:judging:project:v1:${teamId}:${summary.updatedAt}`,
    (value) => (value ? 24 * 60 * 60 : 0),
    () => callDb("judging_project", { p_team_id: teamId })
  );
  if (!project) throw new AppError("This project is no longer available.", 404);
  return project;
}

export async function getRepoTree(teamId: string): Promise<RepoTree> {
  const { githubUrl } = await getProject(teamId);
  return caches().values.get(`hackieee:judging:repo:v1:${githubUrl}`, repoTtlSeconds, () => loadRepoTree(githubUrl));
}

export async function getSiteStatus(teamId: string): Promise<{ status: SiteStatus }> {
  const { liveDemoUrl } = await getProject(teamId);
  if (!liveDemoUrl) throw new AppError("This team did not add a website.", 404);
  return caches().values.get(
    `hackieee:judging:site:v1:${liveDemoUrl}`,
    ({ status }) => (status === "unreachable" ? 0 : 10 * 60),
    async () => ({ status: await checkSite(liveDemoUrl) })
  );
}
