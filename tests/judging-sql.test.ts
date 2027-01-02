import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Board } from "@/lib/types";
import { createDb, judgesOf, JUDGING_SQL } from "./helpers";

type Db = Awaited<ReturnType<typeof createDb>>;
const SCORES = [4, 3, 3, 5, 4] as const;
let db: Db;

const state = () => db.call("judging_state");
const addTeams = async (n: number) => {
  const ids: string[] = [];
  for (let i = 0; i < n; i++) ids.push(await db.addTeam());
  return ids;
};
const addJudge = async (name: string, email = "", isAdmin = false, password: string | null = null) =>
  (await db.call("judging_save_person", null, name, email, isAdmin, password)).judges.at(-1)!.id;
const addJudges = async (n: number) => {
  const ids: string[] = [];
  for (let i = 1; i <= n; i++) ids.push(await addJudge(`Judge ${i}`));
  return ids;
};
const allocate = (teamId: string, judgeId: string, on = true) => db.call("judging_allocate", teamId, judgeId, on);
const score = (judgeId: string, teamId: string, values: readonly number[] = SCORES, review = "Solid work") =>
  db.call("judging_submit_score", judgeId, teamId, ...values, review);
const loadsOf = (board: Board) => board.judges.map((j) => board.assignments.filter((a) => a.judgeId === j.id).length);

beforeAll(async () => {
  db = await createDb();
});

beforeEach(() => db.reset());

describe("setup", () => {
  it("starts empty, can be run twice, and keeps what is there", async () => {
    expect(await state()).toMatchObject({ judges: [], projects: [], assignments: [], scores: [] });
    const [team] = await addTeams(1);
    const [judge] = await addJudges(1);
    await allocate(team, judge);
    const before = await score(judge, team);
    await db.pg.exec(JUDGING_SQL);
    expect(await state()).toEqual(before);
  });

  it("gives public roles no access to tables or functions", async () => {
    for (const role of ["anon", "authenticated"]) {
      const { rows } = await db.pg.query<{ readable: boolean; callable: boolean; tables: number }>(
        `SELECT bool_or(has_table_privilege($1, c.oid, 'SELECT, INSERT, UPDATE, DELETE')) AS readable, count(*)::int AS tables,
                (SELECT bool_or(has_function_privilege($1, p.oid, 'EXECUTE')) FROM pg_proc p WHERE p.proname LIKE 'judging\\_%') AS callable
         FROM pg_class c
         WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'v') AND c.relname ~ '^(judge|judging)_'`,
        [role]
      );
      expect(rows[0]).toEqual({ readable: false, callable: false, tables: 5 });
    }
    const { rows } = await db.pg.query<{ open: number }>(
      `SELECT count(*)::int AS open FROM pg_class
       WHERE relnamespace = 'public'::regnamespace AND relkind = 'r' AND relname ~ '^(judge|judging)_' AND NOT relrowsecurity`
    );
    expect(rows[0].open).toBe(0);
  });

  it("works for the service role the portal's server uses", async () => {
    const [team] = await addTeams(1);
    await db.pg.exec(`GRANT USAGE ON SCHEMA public TO service_role;
      GRANT SELECT ON teams, tracks, project_submissions, admin_users TO service_role; SET ROLE service_role;`);
    const judge = await addJudge("Meera Iyer");
    await allocate(team, judge);
    expect((await score(judge, team)).scores).toHaveLength(1);
  });

  it("lists only active organizers of the main site", async () => {
    await db.pg.exec(`INSERT INTO admin_users (email, full_name, is_active) VALUES
      ('Lead@Example.org', 'Lead', true), ('gone@example.org', 'Gone', false)`);
    expect((await state()).organizers).toEqual([{ email: "lead@example.org", name: "Lead" }]);
  });
});

describe("upgrade from earlier versions", () => {
  it.each([
    ["a table with other columns", "CREATE TABLE judge_scores (id INT, judge_user_id INT, score INT)", "judge_scores"],
    ["a table with an extra column", "CREATE TABLE judge_assignments (team_id UUID, judge_id UUID, assigned_at TIMESTAMPTZ, slot INT)", "judge_assignments"],
    ["a function", "CREATE FUNCTION judging_state() RETURNS INT LANGUAGE sql AS 'SELECT 1'", "judging_state()"],
  ])("stops without a change when another judging system has %s of the same name", async (_, theirs, name) => {
    const pg = await PGlite.create();
    await pg.exec(readFileSync("dev/main-site-tables.sql", "utf8"));
    await pg.exec(theirs);
    const objects = async () => (await pg.query("SELECT relname FROM pg_class UNION ALL SELECT proname FROM pg_proc ORDER BY 1")).rows;
    const before = await objects();
    await expect(pg.exec(JUDGING_SQL)).rejects.toThrow(`already uses: ${name}`);
    await pg.exec("ROLLBACK").catch(() => {});
    expect(await objects()).toEqual(before);
  });

  it("leaves another judging system in the same database alone", async () => {
    const pg = await PGlite.create();
    await pg.exec(readFileSync("dev/main-site-tables.sql", "utf8"));
    await pg.exec(`
      CREATE FUNCTION judging_set_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.updated_at = now(); RETURN NEW; END $$;
      CREATE TABLE judge_users (id INT PRIMARY KEY, updated_at TIMESTAMPTZ);
      CREATE TRIGGER trg_judge_users_updated_at BEFORE UPDATE ON judge_users FOR EACH ROW EXECUTE FUNCTION judging_set_updated_at();
      INSERT INTO judge_users VALUES (1);`);
    for (let run = 0; run < 2; run++) await pg.exec(JUDGING_SQL);
    const { rows } = await pg.query("UPDATE judge_users SET id = 2 RETURNING updated_at IS NOT NULL AS touched");
    expect(rows).toEqual([{ touched: true }]);
    const { rows: open } = await pg.query("SELECT has_function_privilege('anon', 'judging_set_updated_at()', 'EXECUTE') AS kept");
    expect(open).toEqual([{ kept: true }]);
  });

  it.each([
    { limits: "0 AND 10", given: [10, 7, 4, 0, 1], kept: [5, 4, 2, 0, 1] },
    { limits: "1 AND 5", given: [5, 4, 2, 1, 1], kept: [5, 4, 2, 1, 1] },
    { limits: "0 AND 5", given: [5, 4, 2, 0, 1], kept: [5, 4, 2, 0, 1] },
  ])("drops themes, keeps who judges what, and moves scores of $limits in as 0 to 5, once", async ({ limits, given, kept }) => {
    const pg = await PGlite.create();
    await pg.exec(readFileSync("dev/main-site-tables.sql", "utf8"));
    const range = (c: string) => `${c} SMALLINT NOT NULL CHECK (${c} BETWEEN ${limits})`;
    await pg.exec(`
      CREATE TABLE judging_settings (id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
        judges_per_team INT NOT NULL DEFAULT 1, revision BIGINT NOT NULL DEFAULT 1, updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
      CREATE TABLE judge_profiles (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), name TEXT NOT NULL,
        theme TEXT NOT NULL, is_active BOOLEAN NOT NULL DEFAULT true, created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp());
      CREATE TABLE judge_assignments (team_id UUID NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
        judge_id UUID NOT NULL REFERENCES judge_profiles(id) ON DELETE CASCADE,
        assigned_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(), PRIMARY KEY (team_id, judge_id));
      CREATE TABLE judge_scores (team_id UUID NOT NULL, judge_id UUID NOT NULL,
        ${["technology", "design", "business", "presentation", "inspiration"].map(range).join(", ")},
        total SMALLINT GENERATED ALWAYS AS (technology + design + business + presentation + inspiration) STORED,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (team_id, judge_id),
        FOREIGN KEY (team_id, judge_id) REFERENCES judge_assignments (team_id, judge_id) ON DELETE CASCADE);
      INSERT INTO judge_profiles (name, theme) SELECT 'Judge ' || n, 'fintech' FROM generate_series(1, 5) n;
      INSERT INTO judge_profiles (name, theme) VALUES ('FinTech judge 1', 'fintech');
      INSERT INTO teams (team_code, name, track_id, leader_name, leader_university)
        VALUES ('T1', 'Team 1', (SELECT id FROM tracks WHERE slug = 'swe'), 'L', 'U');
      INSERT INTO project_submissions (team_id, track_slug, project_title, description, github_url, youtube_url)
        SELECT id, 'swe', 'P', 'D', 'https://github.com/a/b', 'https://youtu.be/abcdefghijk' FROM teams;
      INSERT INTO judge_assignments (team_id, judge_id) SELECT t.id, j.id FROM teams t, judge_profiles j WHERE j.name = 'Judge 5';
      INSERT INTO judge_scores (team_id, judge_id, technology, design, business, presentation, inspiration)
        SELECT team_id, judge_id, ${given.join(", ")} FROM judge_assignments;`);

    await pg.exec(JUDGING_SQL);
    await pg.exec(JUDGING_SQL);
    const { rows } = await pg.query<{ board: Board }>("SELECT judging_state() AS board");
    const { board } = rows[0];
    // The placeholder nobody filled in is gone.
    expect(board.judges.map((j) => j.name).sort()).toEqual([1, 2, 3, 4, 5].map((n) => `Judge ${n}`));
    const { technology, design, business, presentation, inspiration } = board.scores[0];
    expect([technology, design, business, presentation, inspiration]).toEqual(kept);
    expect(board.scores[0].review).toBeNull();
    expect((await pg.query("SELECT to_regclass('judge_scores') AS old")).rows).toEqual([{ old: null }]);
    await expect(pg.exec("UPDATE judge_assignments SET design = 6")).rejects.toThrow("judge_assignments_design_check");
    await expect(pg.exec("UPDATE judge_assignments SET design = NULL")).rejects.toThrow("judge_assignments_all_or_none");
    expect(judgesOf(board, board.projects[0].teamId)).toEqual([board.scores[0].judgeId]);
  });

  it("drops groups and keeps judges, their teams and scores", async () => {
    const [team] = await addTeams(2);
    const judge = await addJudge("Meera Iyer", "meera@example.com");
    await allocate(team, judge);
    const before = await score(judge, team);
    await db.pg.exec(`
      CREATE TABLE judge_groups (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), name TEXT NOT NULL, theme TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
      CREATE TABLE judge_team_groups (team_id UUID PRIMARY KEY REFERENCES teams(id) ON DELETE CASCADE,
        group_id UUID NOT NULL REFERENCES judge_groups(id) ON DELETE CASCADE);
      ALTER TABLE judge_profiles ADD COLUMN group_id UUID REFERENCES judge_groups(id) ON DELETE SET NULL;
      INSERT INTO judge_groups (name, theme) VALUES ('Healthcare', 'healthcare');
      INSERT INTO judge_team_groups SELECT t.id, g.id FROM teams t, judge_groups g;
      INSERT INTO judge_profiles (name, group_id) SELECT 'Healthcare judge 1', id FROM judge_groups;
      -- A hashed password can't be looked up, so it counts as none.
      ALTER TABLE judge_profiles ADD COLUMN password_hash TEXT;
      UPDATE judge_profiles SET password_hash = 'hash', password_set_at = now() WHERE name = 'Meera Iyer';
      CREATE FUNCTION judging_refresh() RETURNS JSONB LANGUAGE sql AS 'SELECT NULL::jsonb';`);
    await db.pg.exec(JUDGING_SQL);
    expect(await state()).toEqual(before);
    const { rows } = await db.pg.query<{ gone: boolean }>(
      "SELECT to_regclass('judge_groups') IS NULL AND to_regclass('judge_team_groups') IS NULL AND to_regproc('judging_refresh') IS NULL AS gone"
    );
    expect(rows[0].gone).toBe(true);
  });
});

describe("submissions", () => {
  it("lists every SWE team, submitted ones oldest first, and allocates nobody on its own", async () => {
    await db.addTeam({ track: "ml", preference: "ML" });
    await db.addTeam({ track: "ml", preference: "ML", submitted: false });
    const waiting = await db.addTeam({ submitted: false });
    const teams = await addTeams(2);
    await addJudges(3);
    const board = await state();
    expect(board.projects.map((p) => p.teamId)).toEqual(teams);
    expect(board.waiting).toEqual([{ teamId: waiting, teamCode: "T3", teamName: "Team 3", leaderName: "Leader" }]);
    expect(board.assignments).toEqual([]);
    expect(await state()).toEqual(board);
  });

  it("lets a team have judges before it submits, but no scores", async () => {
    const waiting = await db.addTeam({ submitted: false });
    const [judge] = await addJudges(3);
    expect(judgesOf(await allocate(waiting, judge), waiting)).toEqual([judge]);
    await expect(score(judge, waiting)).rejects.toThrow("TEAM_NOT_FOUND");
    // Auto-fill leaves it alone, and doesn't count it as work for that judge.
    const [submitted] = await addTeams(1);
    const board = await db.call("judging_fill");
    expect(judgesOf(board, waiting)).toEqual([judge]);
    expect(judgesOf(board, submitted)).toHaveLength(3);

    await db.pg.query(
      `INSERT INTO project_submissions (team_id, track_slug, project_title, description, github_url, youtube_url)
       VALUES ($1, 'swe', 'Late', 'About', 'https://github.com/a/b', 'https://youtu.be/abcdefghijk')`,
      [waiting]
    );
    const after = await score(judge, waiting);
    expect(after.waiting).toEqual([]);
    expect(after.scores).toHaveLength(1);
  });
});

describe("allocating judges", () => {
  it("adds and removes one judge at a time, and repeating changes nothing", async () => {
    const [team, other] = await addTeams(2);
    const [a, b] = await addJudges(2);
    await allocate(team, a);
    await allocate(other, a);
    let board = await allocate(team, b);
    expect(judgesOf(board, team)).toEqual([a, b]);
    board = await allocate(team, b);
    expect(judgesOf(board, team)).toEqual([a, b]);
    board = await allocate(team, a, false);
    expect(judgesOf(board, team)).toEqual([b]);
    expect(judgesOf(board, other)).toEqual([a]);
  });

  it("refuses a fifth judge, strangers, removed judges, and dropping someone who scored", async () => {
    const [team] = await addTeams(1);
    const [a, b, c, d, e, gone] = await addJudges(6);
    await db.call("judging_set_judge_active", gone, false);
    await expect(allocate(team, gone)).rejects.toThrow("JUDGE_NOT_FOUND");
    await expect(allocate(a, a)).rejects.toThrow("TEAM_NOT_FOUND");
    for (const judge of [a, b, c, d]) await allocate(team, judge);
    await expect(allocate(team, e)).rejects.toThrow("TOO_MANY_JUDGES");
    await score(a, team);
    await expect(allocate(team, a, false)).rejects.toThrow("ALREADY_SCORED");
    expect(judgesOf(await state(), team)).toEqual([a, b, c, d]);
  });

  it("auto-fills to three judges with even loads, keeping picks and skipping admins", async () => {
    const teams = await addTeams(10);
    const judges = await addJudges(6);
    const admin = await addJudge("Admin", "admin@example.com", true);
    await allocate(teams[0], judges[0]);
    for (const judge of judges.slice(0, 4)) await allocate(teams[1], judge);

    const board = await db.call("judging_fill");
    expect(teams.map((t) => judgesOf(board, t).length)).toEqual([3, 4, 3, 3, 3, 3, 3, 3, 3, 3]);
    expect(judgesOf(board, teams[0])).toContain(judges[0]);
    expect(board.assignments.some((a) => a.judgeId === admin)).toBe(false);
    const loads = loadsOf(board).slice(0, 6);
    expect(Math.max(...loads) - Math.min(...loads)).toBeLessThanOrEqual(1);
    // Different judges sit together, not the same three every time.
    expect(new Set(teams.slice(2).map((t) => judgesOf(board, t).sort().join())).size).toBeGreaterThan(2);
    expect((await db.call("judging_fill")).assignments).toEqual(board.assignments);
  });

  it("auto-fills as far as it can with too few judges", async () => {
    const [team] = await addTeams(1);
    expect((await db.call("judging_fill")).assignments).toEqual([]);
    const judges = await addJudges(2);
    expect(judgesOf(await db.call("judging_fill"), team).sort()).toEqual(judges.sort());
  });
});

describe("people", () => {
  it("adds, tidies and edits a person, and refuses an email twice", async () => {
    const id = await addJudge("  Meera Iyer ", " Meera@Example.com ");
    let board = await state();
    expect(board.judges).toEqual([
      { id, name: "Meera Iyer", email: "meera@example.com", isAdmin: false, isActive: true, passwordSetAt: null },
    ]);
    await expect(addJudge("Copy", "MEERA@example.com")).rejects.toThrow("EMAIL_TAKEN");
    board = await db.call("judging_save_person", id, "Meera I", "", true, null);
    expect(board.judges[0]).toMatchObject({ name: "Meera I", email: null, isAdmin: true });
  });

  it("deletes a person without scores, and only hides one with scores", async () => {
    const teams = await addTeams(2);
    const [a, b] = await addJudges(2);
    for (const team of teams) for (const judge of [a, b]) await allocate(team, judge);
    await score(a, teams[0]);
    let board = await db.call("judging_set_judge_active", b, false);
    expect(board.judges.map((j) => j.id)).toEqual([a]);

    board = await db.call("judging_set_judge_active", a, false);
    expect(board.judges[0]).toMatchObject({ id: a, isActive: false });
    expect(board.assignments).toEqual([{ teamId: teams[0], judgeId: a }]);
    expect(board.scores).toHaveLength(1);
    await expect(score(a, teams[0])).rejects.toThrow("JUDGE_NOT_ACTIVE");
    await expect(db.call("judging_save_person", a, "Hidden", "", false, null)).rejects.toThrow("JUDGE_NOT_FOUND");

    board = await db.call("judging_set_judge_active", a, true);
    expect(board.judges[0].isActive).toBe(true);
  });
});

describe("passwords", () => {
  const login = async (email: string) => (await db.call("judging_password", email)) as unknown as { judgeId: string; setAt: number; password: string | null } | null;

  it("keeps and replaces one, and never puts it on the board", async () => {
    const id = await addJudge("Meera Iyer", "meera@example.com", false, "locked-1");
    const before = await state();
    expect(before.judges[0].passwordSetAt).toBeGreaterThan(0);
    expect(JSON.stringify(before)).not.toContain("locked-1");
    expect(await login(" Meera@Example.com ")).toEqual({ judgeId: id, setAt: before.judges[0].passwordSetAt, password: "locked-1" });
    expect(await db.call("judging_read_password", id)).toBe("locked-1");

    await db.call("judging_save_person", id, "Meera I", "meera@example.com", false, null);
    expect((await login("meera@example.com"))?.password).toBe("locked-1");
    const after = await db.call("judging_save_person", id, "Meera I", "meera@example.com", false, "locked-2");
    expect((await login("meera@example.com"))?.password).toBe("locked-2");
    expect(after.judges[0].passwordSetAt).not.toBe(before.judges[0].passwordSetAt);
  });

  it("knows only active people with a password, and stops after ten tries in ten minutes", async () => {
    await addJudge("Google only", "google@example.com");
    expect(await login("google@example.com")).toBeNull();
    expect(await login("stranger@example.com")).toBeNull();
    const id = await addJudge("Meera Iyer", "meera@example.com", false, "locked");
    for (let i = 0; i < 10; i++) expect((await login("meera@example.com"))?.password).toBe("locked");
    expect((await login("meera@example.com"))?.password).toBeNull();
    await db.pg.exec("UPDATE judge_profiles SET login_since = login_since - interval '11 minutes'");
    expect((await login("meera@example.com"))?.password).toBe("locked");

    // A new password lets them in at once.
    for (let i = 0; i < 10; i++) await login("meera@example.com");
    await db.call("judging_save_person", id, "Meera Iyer", "meera@example.com", false, "new");
    expect((await login("meera@example.com"))?.password).toBe("new");
    await db.call("judging_set_judge_active", id, false);
    expect(await login("meera@example.com")).toBeNull();
  });
});

describe("scores", () => {
  it("saves, totals and updates a score", async () => {
    const [team] = await addTeams(1);
    const [judge] = await addJudges(1);
    await allocate(team, judge);
    let board = await score(judge, team, SCORES, "  Great execution  ");
    expect(board.scores[0]).toMatchObject({ technology: 4, inspiration: 4, total: 19, review: "Great execution" });
    board = await score(judge, team, [0, 0, 0, 0, 0], "Updated review");
    expect(board.scores).toHaveLength(1);
    expect(board.scores[0]).toMatchObject({ total: 0, review: "Updated review" });
  });

  it("refuses scores without a review, out of range, or for someone else's team", async () => {
    const [team] = await addTeams(1);
    const [judge, other] = await addJudges(2);
    await allocate(team, judge);
    await expect(score(judge, team, SCORES, "")).rejects.toThrow("REVIEW_REQUIRED");
    await expect(score(judge, team, SCORES, "   ")).rejects.toThrow("REVIEW_REQUIRED");
    await expect(score(judge, team, [6, 0, 0, 0, 0])).rejects.toThrow();
    await expect(score(judge, team, [-1, 0, 0, 0, 0])).rejects.toThrow();
    await expect(score(other, team)).rejects.toThrow("NOT_ASSIGNED");
  });

  it("never blocks the main site from deleting a team", async () => {
    const [team] = await addTeams(1);
    const [judge] = await addJudges(1);
    await allocate(team, judge);
    await score(judge, team);
    await db.pg.query("DELETE FROM teams WHERE id = $1", [team]);
    expect(await state()).toMatchObject({ projects: [], assignments: [], scores: [] });
  });

  it("removes and re-allows a submission, skipping it in auto-fill and scoring while removed", async () => {
    const [removed, kept] = await addTeams(2);
    const judges = await addJudges(3);
    await allocate(removed, judges[0]);
    let board = await db.call("judging_set_submission_allowed", removed, false);
    expect(board.projects.find((p) => p.teamId === removed)?.isRemoved).toBe(true);
    expect(board.projects.find((p) => p.teamId === kept)?.isRemoved).toBe(false);

    board = await db.call("judging_fill");
    expect(judgesOf(board, removed)).toEqual([judges[0]]);
    expect(judgesOf(board, kept)).toHaveLength(3);
    await expect(score(judges[0], removed)).rejects.toThrow("TEAM_NOT_FOUND");

    board = await db.call("judging_set_submission_allowed", removed, true);
    expect(board.projects.find((p) => p.teamId === removed)?.isRemoved).toBe(false);
    board = await score(judges[0], removed);
    expect(board.scores).toHaveLength(1);
  });
});
