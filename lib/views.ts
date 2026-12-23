import type { AdminUser, Board, Judge, ProjectSummary, Score, Theme } from "@/lib/types";

export interface PickerJudge {
  id: string;
  name: string;
  theme: Theme;
  assigned: number;
  scored: number;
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
  judge: Judge;
  teams: JudgeTeam[];
}

export function buildPicker(board: Board): PickerJudge[] {
  return board.judges
    .filter((j) => j.isActive)
    .map((j) => ({
      id: j.id,
      name: j.name,
      theme: j.theme,
      assigned: board.assignments.filter((a) => a.judgeId === j.id).length,
      scored: board.scores.filter((s) => s.judgeId === j.id).length,
    }));
}

export function buildJudgeView(board: Board, judgeId: string): JudgeView | null {
  const judge = board.judges.find((j) => j.id === judgeId && j.isActive);
  if (!judge) return null;
  const mine = new Set(board.assignments.filter((a) => a.judgeId === judgeId).map((a) => a.teamId));
  const scores = new Map(board.scores.filter((s) => s.judgeId === judgeId).map((s) => [s.teamId, s]));
  return {
    revision: board.revision,
    judge,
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
  admin: AdminUser;
  board: Board;
}

export interface JudgeLoad {
  judge: Judge;
  /** One entry per team, scored teams first. */
  teams: { teamId: string; teamName: string; scored: boolean }[];
  scored: number;
}

export function buildLoads(board: Board): JudgeLoad[] {
  const names = new Map(board.projects.map((p) => [p.teamId, p.teamName]));
  const scored = new Set(board.scores.map((s) => `${s.teamId}:${s.judgeId}`));
  return board.judges.map((judge) => {
    const teams = board.assignments
      .filter((a) => a.judgeId === judge.id && names.has(a.teamId))
      .map((a) => ({
        teamId: a.teamId,
        teamName: names.get(a.teamId)!,
        scored: scored.has(`${a.teamId}:${a.judgeId}`),
      }))
      .sort((a, b) => Number(b.scored) - Number(a.scored));
    return { judge, teams, scored: teams.filter((t) => t.scored).length };
  });
}

/** Largest gap between two active judges of a theme. More than 1 means it can be evened out. */
export function loadGap(loads: JudgeLoad[], theme: Theme): number {
  const counts = loads.filter((l) => l.judge.isActive && l.judge.theme === theme).map((l) => l.teams.length);
  return counts.length ? Math.max(...counts) - Math.min(...counts) : 0;
}

export interface TeamRow {
  project: ProjectSummary;
  judges: { judge: Judge; score: Score | null }[];
}

export function buildTeamRows(board: Board): TeamRow[] {
  const judges = new Map(board.judges.map((j) => [j.id, j]));
  const scores = new Map(board.scores.map((s) => [`${s.teamId}:${s.judgeId}`, s]));
  return board.projects.map((project) => ({
    project,
    judges: board.assignments
      .filter((a) => a.teamId === project.teamId && judges.has(a.judgeId))
      .map((a) => ({
        judge: judges.get(a.judgeId)!,
        score: scores.get(`${a.teamId}:${a.judgeId}`) ?? null,
      })),
  }));
}

export interface ResultRow {
  project: ProjectSummary;
  scores: { judge: Judge; score: Score }[];
  /** Judges who still have to score this team. */
  waiting: number;
  average: Pick<Score, "technology" | "design" | "business" | "presentation" | "inspiration" | "total">;
  /** Place within the theme. Equal totals share a place. */
  rank: number;
}

/** Judged teams only, best first inside each theme. */
export function buildResults(board: Board): ResultRow[] {
  const mean = (scores: Score[], key: keyof ResultRow["average"]) =>
    scores.reduce((sum, s) => sum + s[key], 0) / scores.length;

  const rows = buildTeamRows(board)
    .map(({ project, judges }) => {
      const scores = judges.flatMap(({ judge, score }) => (score ? [{ judge, score }] : []));
      return { project, scores, waiting: judges.length - scores.length };
    })
    .filter((row) => row.scores.length > 0)
    .map((row) => {
      const all = row.scores.map((s) => s.score);
      return {
        ...row,
        rank: 0,
        average: {
          technology: mean(all, "technology"),
          design: mean(all, "design"),
          business: mean(all, "business"),
          presentation: mean(all, "presentation"),
          inspiration: mean(all, "inspiration"),
          total: mean(all, "total"),
        },
      };
    })
    .sort((a, b) => b.average.total - a.average.total || a.project.teamName.localeCompare(b.project.teamName));

  for (const row of rows) {
    row.rank =
      1 + rows.filter((r) => r.project.theme === row.project.theme && r.average.total > row.average.total + 1e-9).length;
  }
  return rows;
}
