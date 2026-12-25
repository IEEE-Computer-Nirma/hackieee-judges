import type { Board, Group, Judge, Person, ProjectSummary, Score } from "@/lib/types";

/**
 * Roles come from the board, so checking them never reads the database. Admins are the main
 * site's active organizers plus anyone marked as admin here. Judges are active people with this email.
 */
export function findPerson(board: Board, email: string): Person | null {
  const wanted = email.trim().toLowerCase();
  const organizer = board.organizers.find((o) => o.email === wanted);
  const judge = board.judges.find((j) => j.isActive && j.email === wanted);
  if (!organizer && !judge) return null;
  return {
    email: wanted,
    name: judge?.name ?? organizer?.name ?? wanted,
    isAdmin: Boolean(organizer || judge?.isAdmin),
    judgeId: judge?.id ?? null,
  };
}

/**
 * The main site also has passwords, and a password account doesn't prove who owns the email.
 * Only sessions that came through a provider such as Google count here.
 */
export function usedOAuth(amr: unknown): boolean {
  return Array.isArray(amr) && amr.some((entry) => (typeof entry === "string" ? entry : entry?.method) === "oauth");
}

export interface JudgeTeam {
  teamId: string;
  teamName: string;
  title: string;
  tagline: string | null;
  updatedAt: string;
  score: Score | null;
}

/** What one judge may see: their own teams and their own scores, nobody else's. */
export interface JudgeView {
  revision: number;
  judge: { id: string; name: string; group: string | null };
  teams: JudgeTeam[];
}

export function buildJudgeView(board: Board, judgeId: string): JudgeView | null {
  const judge = board.judges.find((j) => j.id === judgeId && j.isActive);
  if (!judge) return null;
  const mine = new Set(board.assignments.filter((a) => a.judgeId === judgeId).map((a) => a.teamId));
  const scores = new Map(board.scores.filter((s) => s.judgeId === judgeId).map((s) => [s.teamId, s]));
  return {
    revision: board.revision,
    judge: { id: judge.id, name: judge.name, group: board.groups.find((g) => g.id === judge.groupId)?.name ?? null },
    teams: board.projects
      .filter((p) => mine.has(p.teamId))
      .map(({ teamId, teamName, title, tagline, updatedAt }) => ({
        teamId, teamName, title, tagline, updatedAt, score: scores.get(teamId) ?? null,
      })),
  };
}

/** What the admin portal receives on every poll. */
export interface AdminView {
  revision: number;
  me: Person;
  board: Board;
}

export interface JudgeLoad {
  judge: Judge;
  teams: { teamId: string; teamName: string; scored: boolean }[];
  scored: number;
}

export function buildLoads(board: Board): JudgeLoad[] {
  const names = new Map(board.projects.map((p) => [p.teamId, p.teamName]));
  const scored = new Set(board.scores.map((s) => `${s.teamId}:${s.judgeId}`));
  return board.judges.map((judge) => {
    const teams = board.assignments
      .filter((a) => a.judgeId === judge.id)
      .map((a) => ({
        teamId: a.teamId,
        teamName: names.get(a.teamId) ?? "",
        scored: scored.has(`${a.teamId}:${a.judgeId}`),
      }));
    return { judge, teams, scored: teams.filter((t) => t.scored).length };
  });
}

export interface GroupLoad {
  group: Group;
  judges: JudgeLoad[];
  teams: ProjectSummary[];
}

export function buildGroups(board: Board): GroupLoad[] {
  const loads = buildLoads(board).filter((l) => l.judge.isActive);
  return board.groups.map((group) => ({
    group,
    judges: loads.filter((l) => l.judge.groupId === group.id),
    teams: board.projects.filter((p) => p.groupId === group.id),
  }));
}

/** True when sharing teams evenly between two groups of a theme would move something. */
export function canEvenOut(board: Board): boolean {
  const scored = new Set(board.scores.map((s) => s.teamId));
  const groups = buildGroups(board).filter((g) => g.judges.length > 0);
  return groups.some(
    (a) =>
      a.teams.some((t) => !scored.has(t.teamId)) &&
      groups.some((b) => b.group.theme === a.group.theme && a.teams.length - b.teams.length >= 2)
  );
}

export interface TeamRow {
  project: ProjectSummary;
  judges: { judge: Judge; score: Score | null }[];
}

/** Judges are in the same order on every team, so the rows can be compared. */
export function buildTeamRows(board: Board): TeamRow[] {
  const assigned = new Set(board.assignments.map((a) => `${a.teamId}:${a.judgeId}`));
  const scores = new Map(board.scores.map((s) => [`${s.teamId}:${s.judgeId}`, s]));
  return board.projects.map((project) => ({
    project,
    judges: board.judges
      .filter((judge) => assigned.has(`${project.teamId}:${judge.id}`))
      .map((judge) => ({ judge, score: scores.get(`${project.teamId}:${judge.id}`) ?? null })),
  }));
}

export interface ResultRow extends TeamRow {
  /** Judges who have scored this team. */
  scored: number;
  average: Pick<Score, "technology" | "design" | "business" | "presentation" | "inspiration" | "total">;
  /** Place within the theme. Equal totals share a place. */
  rank: number;
}

/** Judged teams only, best first. A team's result is the average of the judges who scored it. */
export function buildResults(board: Board): ResultRow[] {
  const mean = (scores: Score[], key: keyof ResultRow["average"]) =>
    scores.reduce((sum, s) => sum + s[key], 0) / scores.length;

  const rows = buildTeamRows(board)
    .flatMap((row) => {
      const all = row.judges.flatMap(({ score }) => (score ? [score] : []));
      if (all.length === 0) return [];
      return [{
        ...row,
        scored: all.length,
        rank: 0,
        average: {
          technology: mean(all, "technology"),
          design: mean(all, "design"),
          business: mean(all, "business"),
          presentation: mean(all, "presentation"),
          inspiration: mean(all, "inspiration"),
          total: mean(all, "total"),
        },
      }];
    })
    .sort((a, b) => b.average.total - a.average.total || a.project.teamName.localeCompare(b.project.teamName));

  for (const row of rows) {
    row.rank =
      1 + rows.filter((r) => r.project.theme === row.project.theme && r.average.total > row.average.total + 1e-9).length;
  }
  return rows;
}
