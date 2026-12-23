import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createDb, JUDGING_SQL, loads } from "./helpers";

type Db = Awaited<ReturnType<typeof createDb>>;
const SCORES = [8, 7, 6, 9, 10] as const;
let db: Db;

const addTeams = async (n: number, theme: "healthcare" | "sustainability" | "fintech") => {
  const ids: string[] = [];
  for (let i = 0; i < n; i++) ids.push(await db.addTeam(theme));
  return ids;
};

beforeAll(async () => {
  db = await createDb();
});

beforeEach(() => db.reset());

describe("setup", () => {
  it("starts with three judges per theme and can be run twice", async () => {
    await db.pg.exec(JUDGING_SQL);
    const board = await db.call("judging_refresh");
    expect(board.judges).toHaveLength(9);
    for (const theme of ["healthcare", "sustainability", "fintech"]) {
      expect(board.judges.filter((j) => j.theme === theme)).toHaveLength(3);
    }
  });

  it("gives public roles no access to tables or functions", async () => {
    for (const role of ["anon", "authenticated"]) {
      const { rows } = await db.pg.query<{ readable: boolean; callable: boolean }>(
        `SELECT bool_or(has_table_privilege($1, 'public.' || t, 'SELECT, INSERT, UPDATE, DELETE')) AS readable,
                (SELECT bool_or(has_function_privilege($1, p.oid, 'EXECUTE')) FROM pg_proc p WHERE p.proname LIKE 'judging\\_%') AS callable
         FROM unnest(ARRAY['judging_settings','judge_profiles','judge_assignments','judge_scores','judging_projects']) AS t`,
        [role]
      );
      expect(rows[0]).toEqual({ readable: false, callable: false });
    }
  });

  it("works for the service role the portal's server uses", async () => {
    await db.addTeam("fintech");
    await db.pg.exec(`GRANT USAGE ON SCHEMA public TO service_role;
      GRANT SELECT ON teams, tracks, project_submissions, admin_users TO service_role; SET ROLE service_role;`);
    const board = await db.call("judging_refresh");
    expect(board.assignments).toHaveLength(1);
  });
});

describe("allocation", () => {
  it("splits teams evenly inside each theme, one judge per team", async () => {
    await addTeams(10, "healthcare");
    await addTeams(4, "fintech");
    const board = await db.call("judging_refresh");
    expect(board.assignments).toHaveLength(14);
    expect(loads(board, "healthcare")).toEqual([3, 3, 4]);
    expect(loads(board, "fintech")).toEqual([1, 1, 2]);
    expect(loads(board, "sustainability")).toEqual([0, 0, 0]);
  });

  it("gives late submissions to the least busy judge and leaves existing ones alone", async () => {
    await addTeams(5, "healthcare");
    const before = await db.call("judging_refresh");
    await db.addTeam("healthcare");
    const after = await db.call("judging_refresh");
    expect(after.assignments.slice(0, 5)).toEqual(before.assignments);
    expect(loads(after, "healthcare")).toEqual([2, 2, 2]);
    expect(after.revision).toBeGreaterThan(before.revision);
  });

  it("does not write when nothing changed", async () => {
    await addTeams(3, "healthcare");
    const first = await db.call("judging_refresh");
    expect(await db.call("judging_refresh")).toEqual(first);
  });

  it("ignores ML teams and teams without a submission, and reads a theme from the old preference text", async () => {
    await db.addTeam(null, { track: "ml", preference: "ML" });
    await db.addTeam("fintech", { submitted: false });
    const legacy = await db.addTeam(null, { preference: "SWE/sustainability" });
    const board = await db.call("judging_refresh");
    expect(board.projects.map((p) => [p.teamId, p.theme])).toEqual([[legacy, "sustainability"]]);
  });

  it("lists a team without a theme but gives it no judge", async () => {
    await db.addTeam(null);
    const board = await db.call("judging_refresh");
    expect(board.projects[0].theme).toBeNull();
    expect(board.assignments).toHaveLength(0);
  });

  it("supports several judges per team and going back, without losing scores", async () => {
    const teams = await addTeams(6, "fintech");
    let board = await db.call("judging_set_judges_per_team", 2);
    expect(board.assignments).toHaveLength(12);
    expect(loads(board, "fintech")).toEqual([4, 4, 4]);

    const both = board.assignments.filter((a) => a.teamId === teams[0]);
    for (const a of both) await db.call("judging_submit_score", a.judgeId, a.teamId, ...SCORES);
    board = await db.call("judging_set_judges_per_team", 1);
    expect(board.scores).toHaveLength(2);
    expect(board.assignments).toHaveLength(7);
  });

  it("caps at the number of judges in a theme without rewriting on every read", async () => {
    await addTeams(2, "healthcare");
    const board = await db.call("judging_set_judges_per_team", 5);
    expect(loads(board, "healthcare")).toEqual([2, 2, 2]);
    expect((await db.call("judging_refresh")).revision).toBe(board.revision);
  });
});

describe("judges", () => {
  it("evens out after a judge is added, without moving scored teams", async () => {
    await addTeams(9, "healthcare");
    let board = await db.call("judging_refresh");
    const scored = board.assignments[0];
    await db.call("judging_submit_score", scored.judgeId, scored.teamId, ...SCORES);

    board = await db.call("judging_save_judge", null, "Dr. Meera Iyer", "healthcare");
    expect(loads(board, "healthcare")).toEqual([0, 3, 3, 3]);

    board = await db.call("judging_even_out");
    expect(loads(board, "healthcare")).toEqual([2, 2, 2, 3]);
    expect(board.assignments).toContainEqual(scored);
    expect(board.assignments).toHaveLength(9);
  });

  it("passes a removed judge's unscored teams on and keeps their scores", async () => {
    await addTeams(6, "healthcare");
    let board = await db.call("judging_refresh");
    const { judgeId, teamId } = board.assignments[0];
    await db.call("judging_submit_score", judgeId, teamId, ...SCORES);

    board = await db.call("judging_set_judge_active", judgeId, false);
    expect(board.judges.find((j) => j.id === judgeId)?.isActive).toBe(false);
    expect(board.assignments.filter((a) => a.judgeId === judgeId)).toEqual([{ teamId, judgeId }]);
    expect(board.scores).toHaveLength(1);
    expect(board.assignments).toHaveLength(6);

    board = await db.call("judging_set_judge_active", judgeId, true);
    expect(board.judges.find((j) => j.id === judgeId)?.isActive).toBe(true);
  });

  it("deletes a judge who has not scored anything", async () => {
    const board = await db.call("judging_refresh");
    const after = await db.call("judging_set_judge_active", board.judges[0].id, false);
    expect(after.judges).toHaveLength(8);
  });

  it("renames, and refuses duplicate names and theme changes after scoring", async () => {
    await addTeams(1, "healthcare");
    const board = await db.call("judging_refresh");
    const { judgeId, teamId } = board.assignments[0];
    const renamed = await db.call("judging_save_judge", judgeId, "  Anil Kapadia ", "healthcare");
    expect(renamed.judges.find((j) => j.id === judgeId)?.name).toBe("Anil Kapadia");

    await expect(db.call("judging_save_judge", null, "anil kapadia", "fintech")).rejects.toThrow("JUDGE_NAME_TAKEN");
    await db.call("judging_submit_score", judgeId, teamId, ...SCORES);
    await expect(db.call("judging_save_judge", judgeId, "Anil Kapadia", "fintech")).rejects.toThrow("JUDGE_HAS_SCORES");
  });

  it("moves an unscored team by hand, only to a judge of the same theme", async () => {
    await addTeams(1, "healthcare");
    const board = await db.call("judging_refresh");
    const { judgeId, teamId } = board.assignments[0];
    const other = board.judges.find((j) => j.theme === "healthcare" && j.id !== judgeId)!;
    const wrong = board.judges.find((j) => j.theme === "fintech")!;

    await expect(db.call("judging_move_team", teamId, judgeId, wrong.id)).rejects.toThrow("JUDGE_WRONG_THEME");
    const moved = await db.call("judging_move_team", teamId, judgeId, other.id);
    expect(moved.assignments).toEqual([{ teamId, judgeId: other.id }]);
    await expect(db.call("judging_move_team", teamId, judgeId, other.id)).rejects.toThrow("ALREADY_ASSIGNED");

    await db.call("judging_submit_score", other.id, teamId, ...SCORES);
    await expect(db.call("judging_move_team", teamId, other.id, judgeId)).rejects.toThrow("ALREADY_SCORED");
  });
});

describe("scores", () => {
  it("saves, totals and updates a score", async () => {
    await addTeams(1, "healthcare");
    const { assignments } = await db.call("judging_refresh");
    const { judgeId, teamId } = assignments[0];
    let board = await db.call("judging_submit_score", judgeId, teamId, ...SCORES);
    expect(board.scores[0]).toMatchObject({ technology: 8, inspiration: 10, total: 40 });
    board = await db.call("judging_submit_score", judgeId, teamId, 0, 0, 0, 0, 0);
    expect(board.scores).toHaveLength(1);
    expect(board.scores[0].total).toBe(0);
  });

  it("refuses scores out of range, for someone else's team, or from a removed judge", async () => {
    await addTeams(2, "healthcare");
    const { assignments, revision } = await db.call("judging_refresh");
    const [a, b] = assignments;
    await expect(db.call("judging_submit_score", a.judgeId, a.teamId, 11, 0, 0, 0, 0)).rejects.toThrow();
    await expect(db.call("judging_submit_score", a.judgeId, a.teamId, -1, 0, 0, 0, 0)).rejects.toThrow();
    await expect(db.call("judging_submit_score", a.judgeId, b.teamId, ...SCORES)).rejects.toThrow("NOT_ASSIGNED");
    await db.call("judging_submit_score", a.judgeId, a.teamId, ...SCORES);
    await db.call("judging_set_judge_active", a.judgeId, false);
    await expect(db.call("judging_submit_score", a.judgeId, a.teamId, ...SCORES)).rejects.toThrow("JUDGE_NOT_ACTIVE");
    expect((await db.call("judging_refresh")).revision).toBeGreaterThan(revision);
  });

  it("never blocks the main site from deleting a team", async () => {
    await addTeams(1, "healthcare");
    const { assignments } = await db.call("judging_refresh");
    await db.call("judging_submit_score", assignments[0].judgeId, assignments[0].teamId, ...SCORES);
    await db.pg.query("DELETE FROM teams WHERE id = $1", [assignments[0].teamId]);
    const board = await db.call("judging_refresh");
    expect(board).toMatchObject({ projects: [], assignments: [], scores: [] });
  });
});

describe("admins", () => {
  it("finds only active organizers, ignoring case", async () => {
    await db.pg.exec(`INSERT INTO admin_users (email, full_name, is_active) VALUES
      ('Lead@Example.org', 'Lead', true), ('gone@example.org', 'Gone', false)`);
    expect(await db.call("judging_find_admin", "lead@example.org")).toMatchObject({ name: "Lead" });
    expect(await db.call("judging_find_admin", "gone@example.org")).toBeNull();
    expect(await db.call("judging_find_admin", "stranger@example.org")).toBeNull();
  });
});
