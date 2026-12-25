import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Board, Theme } from "@/lib/types";
import { createDb, judgesOf, JUDGING_SQL, teamsPerGroup } from "./helpers";

type Db = Awaited<ReturnType<typeof createDb>>;
const SCORES = [4, 3, 3, 5, 4] as const;
let db: Db;

const addTeams = async (n: number, theme: Theme) => {
  const ids: string[] = [];
  for (let i = 0; i < n; i++) ids.push(await db.addTeam(theme));
  return ids;
};
const refresh = () => db.call("judging_refresh");
const groupId = (board: Board, name: string) => board.groups.find((g) => g.name === name)!.id;
const membersOf = (board: Board, name: string) =>
  board.judges.filter((j) => j.groupId === groupId(board, name)).map((j) => j.id);
const addPerson = (name: string, group: string | null, email = "", isAdmin = false) =>
  db.call("judging_save_person", null, name, email, group, isAdmin);
const score = (judgeId: string, teamId: string, values: readonly number[] = SCORES) =>
  db.call("judging_submit_score", judgeId, teamId, ...values);

beforeAll(async () => {
  db = await createDb();
});

beforeEach(() => db.reset());

describe("setup", () => {
  it("starts with three groups of three judges and can be run twice", async () => {
    await db.pg.exec(JUDGING_SQL);
    const board = await refresh();
    expect(board.groups.map((g) => [g.name, g.theme])).toEqual([
      ["Healthcare", "healthcare"], ["Sustainability", "sustainability"], ["FinTech", "fintech"],
    ]);
    expect(board.judges).toHaveLength(9);
    for (const g of board.groups) expect(membersOf(board, g.name)).toHaveLength(3);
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
      expect(rows[0]).toEqual({ readable: false, callable: false, tables: 7 });
    }
    const { rows } = await db.pg.query<{ open: number }>(
      `SELECT count(*)::int AS open FROM pg_class
       WHERE relnamespace = 'public'::regnamespace AND relkind = 'r' AND relname ~ '^(judge|judging)_' AND NOT relrowsecurity`
    );
    expect(rows[0].open).toBe(0);
  });

  it("works for the service role the portal's server uses", async () => {
    await db.addTeam("fintech");
    await db.pg.exec(`GRANT USAGE ON SCHEMA public TO service_role;
      GRANT SELECT ON teams, tracks, project_submissions, admin_users TO service_role; SET ROLE service_role;`);
    expect((await refresh()).assignments).toHaveLength(3);
  });

  it("lists only active organizers of the main site", async () => {
    await db.pg.exec(`INSERT INTO admin_users (email, full_name, is_active) VALUES
      ('Lead@Example.org', 'Lead', true), ('gone@example.org', 'Gone', false)`);
    expect((await refresh()).organizers).toEqual([{ email: "lead@example.org", name: "Lead" }]);
  });
});

describe("upgrade from the first version", () => {
  it.each([
    { limits: "0 AND 10", given: [10, 7, 4, 0, 1], kept: [5, 4, 2, 0, 1] },
    { limits: "1 AND 5", given: [5, 4, 2, 1, 1], kept: [5, 4, 2, 1, 1] },
  ])("turns themes into groups and brings scores of $limits to 0 to 5, once", async ({ limits, given, kept }) => {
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
      INSERT INTO teams (team_code, name, track_id, dev_theme, leader_name, leader_university)
        VALUES ('T1', 'Team 1', (SELECT id FROM tracks WHERE slug = 'swe'), 'fintech', 'L', 'U');
      INSERT INTO project_submissions (team_id, track_slug, project_title, description, github_url, youtube_url)
        SELECT id, 'swe', 'P', 'D', 'https://github.com/a/b', 'https://youtu.be/abcdefghijk' FROM teams;
      INSERT INTO judge_assignments (team_id, judge_id) SELECT t.id, j.id FROM teams t, judge_profiles j WHERE j.name = 'Judge 5';
      INSERT INTO judge_scores (team_id, judge_id, technology, design, business, presentation, inspiration)
        SELECT team_id, judge_id, ${given.join(", ")} FROM judge_assignments;`);

    await pg.exec(JUDGING_SQL);
    await pg.exec(JUDGING_SQL);
    const { rows } = await pg.query<{ board: Board }>("SELECT judging_refresh() AS board");
    const { board } = rows[0];
    expect(board.judges).toHaveLength(5);
    expect(membersOf(board, "FinTech")).toHaveLength(4);
    const { technology, design, business, presentation, inspiration } = board.scores[0];
    expect([technology, design, business, presentation, inspiration]).toEqual(kept);
    await pg.exec("UPDATE judge_scores SET design = 0");
    await expect(pg.exec("UPDATE judge_scores SET design = 6")).rejects.toThrow("judge_scores_design_check");
    // The judge who had scored keeps the team, and the group fills it up to four.
    expect(judgesOf(board, board.projects[0].teamId)).toHaveLength(4);
    expect(judgesOf(board, board.projects[0].teamId)).toContain(board.scores[0].judgeId);
  });
});

describe("allocation", () => {
  it("gives every new team to its theme's group, with the whole group as judges", async () => {
    const [team] = await addTeams(3, "healthcare");
    await addTeams(1, "fintech");
    const board = await refresh();
    expect(teamsPerGroup(board)).toEqual({ Healthcare: 3, Sustainability: 0, FinTech: 1 });
    expect(judgesOf(board, team).sort()).toEqual(membersOf(board, "Healthcare").sort());
    expect(board.assignments).toHaveLength(12);
  });

  it("does not write when nothing changed", async () => {
    await addTeams(3, "healthcare");
    const first = await refresh();
    expect(await refresh()).toEqual(first);
  });

  it("ignores ML teams and teams without a submission, and reads a theme from the old preference text", async () => {
    await db.addTeam(null, { track: "ml", preference: "ML" });
    await db.addTeam("fintech", { submitted: false });
    const legacy = await db.addTeam(null, { preference: "SWE/sustainability" });
    const board = await refresh();
    expect(board.projects.map((p) => [p.teamId, p.theme])).toEqual([[legacy, "sustainability"]]);
  });

  it("holds a team without a theme until there is a group for any theme", async () => {
    const team = await db.addTeam(null);
    let board = await refresh();
    expect(board.projects[0].groupId).toBeNull();
    board = await db.call("judging_save_group", null, "Open panel", null);
    expect(teamsPerGroup(board)["Open panel"]).toBe(1);
    // Judges who join later get the team that was waiting there.
    board = await addPerson("Leela Thomas", groupId(board, "Open panel"));
    expect(judgesOf(board, team)).toHaveLength(1);
  });

  it("sends new teams to the smaller of two groups and shares existing ones on request", async () => {
    const teams = await addTeams(5, "healthcare");
    let board = await refresh();
    const [judge] = membersOf(board, "Healthcare");
    await score(judge, teams[4]);

    board = await db.call("judging_save_group", null, "Healthcare B", "healthcare");
    const second = groupId(board, "Healthcare B");
    for (const name of ["Asha Pillai", "Dev Rana", "Nikhil Joshi"]) await addPerson(name, second);
    const late = await db.addTeam("healthcare");
    board = await refresh();
    expect(board.projects.find((p) => p.teamId === late)?.groupId).toBe(second);

    board = await db.call("judging_even_out");
    expect(teamsPerGroup(board)).toMatchObject({ Healthcare: 3, "Healthcare B": 3 });
    // The scored team stays where it was scored.
    expect(board.projects.find((p) => p.teamId === teams[4])?.groupId).toBe(groupId(board, "Healthcare"));
    for (const p of board.projects) expect(judgesOf(board, p.teamId)).toHaveLength(3);
  });

  it("moves teams to another group and keeps judges who already scored, four at most", async () => {
    const teams = await addTeams(2, "healthcare");
    let board = await refresh();
    const scorers = membersOf(board, "Healthcare").slice(0, 2);
    for (const judge of scorers) await score(judge, teams[0]);

    board = await db.call("judging_assign_teams", teams, groupId(board, "FinTech"));
    expect(teamsPerGroup(board)).toMatchObject({ Healthcare: 0, FinTech: 2 });
    expect(judgesOf(board, teams[1]).sort()).toEqual(membersOf(board, "FinTech").sort());
    expect(judgesOf(board, teams[0])).toHaveLength(4);
    expect(judgesOf(board, teams[0])).toEqual(expect.arrayContaining(scorers));
    expect(board.scores).toHaveLength(2);
  });
});

describe("judges of one team", () => {
  it("sets the exact judges, from any group, and leaves the group's other teams alone", async () => {
    const teams = await addTeams(2, "healthcare");
    let board = await refresh();
    const [a, b] = membersOf(board, "Healthcare");
    const [guest] = membersOf(board, "FinTech");
    board = await db.call("judging_set_team_judges", teams[0], [a, b, guest]);
    expect(judgesOf(board, teams[0]).sort()).toEqual([a, b, guest].sort());
    expect(judgesOf(board, teams[1]).sort()).toEqual(membersOf(board, "Healthcare").sort());
    expect((await refresh()).revision).toBe(board.revision);
  });

  it("refuses a fifth judge, an unknown judge, and dropping someone who scored", async () => {
    const [team] = await addTeams(1, "healthcare");
    const board = await refresh();
    const all = board.judges.map((j) => j.id);
    const [a, b] = membersOf(board, "Healthcare");
    await expect(db.call("judging_set_team_judges", team, all.slice(0, 5))).rejects.toThrow("TOO_MANY_JUDGES");
    await expect(db.call("judging_set_team_judges", team, [a, team])).rejects.toThrow("JUDGE_NOT_FOUND");
    await score(a, team);
    await expect(db.call("judging_set_team_judges", team, [b])).rejects.toThrow("ALREADY_SCORED");
    expect(judgesOf(await refresh(), team)).toHaveLength(3);
  });
});

describe("people and groups", () => {
  it("lets a fourth judge join every team of the group, and no fifth", async () => {
    const [team] = await addTeams(2, "healthcare");
    let board = await refresh();
    const group = groupId(board, "Healthcare");
    board = await addPerson("  Meera Iyer ", group, " Meera@Example.com ");
    const meera = board.judges.at(-1)!;
    expect(meera).toMatchObject({ name: "Meera Iyer", email: "meera@example.com", isAdmin: false });
    expect(board.assignments.filter((a) => a.judgeId === meera.id)).toHaveLength(2);
    expect(judgesOf(board, team)).toHaveLength(4);
    await expect(addPerson("One Too Many", group)).rejects.toThrow("GROUP_FULL");
    await expect(addPerson("Copy", null, "MEERA@example.com")).rejects.toThrow("EMAIL_TAKEN");
  });

  it("takes unscored teams back when a judge changes group, and keeps scored ones", async () => {
    const teams = await addTeams(2, "healthcare");
    await addTeams(1, "fintech");
    let board = await refresh();
    const [judge] = membersOf(board, "Healthcare");
    await score(judge, teams[0]);
    board = await db.call("judging_save_person", judge, "Anil Kapadia", "", groupId(board, "FinTech"), true);
    expect(board.assignments.filter((a) => a.judgeId === judge)).toHaveLength(2);
    expect(judgesOf(board, teams[0])).toContain(judge);
    expect(judgesOf(board, teams[1])).not.toContain(judge);
    expect(board.judges.find((j) => j.id === judge)).toMatchObject({ isAdmin: true, email: null });
  });

  it("deletes a person without scores, and only hides one with scores", async () => {
    const teams = await addTeams(2, "healthcare");
    let board = await refresh();
    const [a, b] = membersOf(board, "Healthcare");
    await score(a, teams[0]);
    board = await db.call("judging_set_judge_active", b, false);
    expect(board.judges.some((j) => j.id === b)).toBe(false);

    board = await db.call("judging_set_judge_active", a, false);
    expect(board.judges.find((j) => j.id === a)).toMatchObject({ isActive: false, groupId: null });
    expect(board.assignments.filter((x) => x.judgeId === a)).toEqual([{ teamId: teams[0], judgeId: a }]);
    expect(board.scores).toHaveLength(1);
    await expect(score(a, teams[0])).rejects.toThrow("JUDGE_NOT_ACTIVE");

    board = await db.call("judging_set_judge_active", a, true);
    expect(board.judges.find((j) => j.id === a)?.isActive).toBe(true);
  });

  it("protects groups: unique names, and no deleting while there are teams", async () => {
    await addTeams(1, "healthcare");
    const board = await refresh();
    await expect(db.call("judging_save_group", null, "fintech ", null)).rejects.toThrow("GROUP_NAME_TAKEN");
    await expect(db.call("judging_delete_group", groupId(board, "Healthcare"))).rejects.toThrow("GROUP_HAS_TEAMS");
    const after = await db.call("judging_delete_group", groupId(board, "FinTech"));
    expect(after.groups).toHaveLength(2);
    expect(after.judges.filter((j) => j.groupId === null)).toHaveLength(3);
  });
});

describe("scores", () => {
  it("saves, totals and updates a score", async () => {
    const [team] = await addTeams(1, "healthcare");
    const [judge] = judgesOf(await refresh(), team);
    let board = await score(judge, team);
    expect(board.scores[0]).toMatchObject({ technology: 4, inspiration: 4, total: 19 });
    board = await score(judge, team, [0, 0, 0, 0, 0]);
    expect(board.scores).toHaveLength(1);
    expect(board.scores[0].total).toBe(0);
  });

  it("refuses scores out of range or for someone else's team", async () => {
    const [team] = await addTeams(1, "healthcare");
    const board = await refresh();
    const [judge] = judgesOf(board, team);
    await expect(score(judge, team, [6, 0, 0, 0, 0])).rejects.toThrow();
    await expect(score(judge, team, [-1, 0, 0, 0, 0])).rejects.toThrow();
    await expect(score(membersOf(board, "FinTech")[0], team)).rejects.toThrow("NOT_ASSIGNED");
  });

  it("never blocks the main site from deleting a team", async () => {
    const [team] = await addTeams(1, "healthcare");
    const [judge] = judgesOf(await refresh(), team);
    await score(judge, team);
    await db.pg.query("DELETE FROM teams WHERE id = $1", [team]);
    expect(await refresh()).toMatchObject({ projects: [], assignments: [], scores: [] });
  });
});
