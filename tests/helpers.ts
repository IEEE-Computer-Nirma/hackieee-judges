import { readFileSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import type { Board, Theme } from "@/lib/types";

const read = (file: string) => readFileSync(path.resolve(__dirname, "..", file), "utf8");
export const JUDGING_SQL = read("supabase/judging-schema.sql");

/** A real Postgres, in memory, with the main site's tables and the judging schema. */
export async function createDb() {
  const pg = await PGlite.create();
  await pg.exec(read("dev/main-site-tables.sql"));
  await pg.exec(JUDGING_SQL);

  let count = 0;

  return {
    pg,
    /** Back to a fresh install. Much quicker than starting a new Postgres per test. */
    async reset() {
      count = 0;
      await pg.exec(`RESET ROLE;
        TRUNCATE teams, project_submissions, admin_users, judge_profiles, judge_assignments, judge_scores;
        UPDATE judging_settings SET judges_per_team = 1, revision = 1;`);
      await pg.exec(JUDGING_SQL);
    },
    async call(fn: string, ...args: unknown[]): Promise<Board> {
      const slots = args.map((_, i) => `$${i + 1}`).join(", ");
      const { rows } = await pg.query<{ result: Board }>(`SELECT public.${fn}(${slots}) AS result`, args);
      return rows[0].result;
    },
    async addTeam(
      theme: Theme | null,
      { track = "swe", preference = "SWE", submitted = true }: { track?: string; preference?: string; submitted?: boolean } = {}
    ): Promise<string> {
      count += 1;
      const { rows } = await pg.query<{ id: string }>(
        `INSERT INTO teams (team_code, name, track_id, track_preference, dev_theme, leader_name, leader_university)
         VALUES ($1, $2, (SELECT id FROM tracks WHERE slug = $3), $4, $5, 'Leader', 'Nirma University') RETURNING id`,
        [`T${count}`, `Team ${count}`, track, preference, theme]
      );
      if (submitted) {
        await pg.query(
          `INSERT INTO project_submissions (team_id, track_slug, project_title, description, github_url, youtube_url, submitted_at)
           VALUES ($1, $2, $3, 'About', 'https://github.com/a/b', 'https://youtu.be/abcdefghijk', now() + make_interval(secs => $4))`,
          [rows[0].id, track, `Project ${count}`, count]
        );
      }
      return rows[0].id;
    },
  };
}

/** Teams per active judge of a theme, smallest first. */
export function loads(board: Board, theme: Theme): number[] {
  return board.judges
    .filter((j) => j.isActive && j.theme === theme)
    .map((j) => board.assignments.filter((a) => a.judgeId === j.id).length)
    .sort((a, b) => a - b);
}
