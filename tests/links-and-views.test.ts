import { describe, expect, it, vi } from "vitest";
import { AppError, fromDatabase } from "@/lib/errors";
import { allowsEmbedding, parseGitHubUrl, parseYouTubeId, safeHttpUrl } from "@/lib/links";
import type { Board, Score } from "@/lib/types";
import { EXAMPLE } from "@/lib/example";
import { decryptPassword, encryptPassword, readSession, samePassword, writeSession } from "@/lib/password";
import { buildJudgeView, buildLoads, buildResults, findPerson, usedOAuth } from "@/lib/views";

vi.mock("server-only", () => ({}));

describe("links", () => {
  it("has an example project whose three links open in the portal", () => {
    expect(parseGitHubUrl(EXAMPLE.githubUrl)).toMatchObject({ owner: "3b1b", repo: "manim" });
    expect(parseYouTubeId(EXAMPLE.youtubeUrl)).toBe("rbu7Zu5X1zI");
    expect(safeHttpUrl(EXAMPLE.liveDemoUrl)).toMatch(/^https:/);
  });

  it("reads GitHub repository, branch and folder links", () => {
    expect(parseGitHubUrl("https://github.com/a/b.git")).toEqual({ owner: "a", repo: "b", rest: [] });
    expect(parseGitHubUrl("https://www.github.com/a/b/tree/main/web/app")).toEqual({ owner: "a", repo: "b", rest: ["main", "web", "app"] });
    expect(parseGitHubUrl("https://github.com/a/b/issues")).toEqual({ owner: "a", repo: "b", rest: [] });
    for (const bad of ["https://gitlab.com/a/b", "https://github.com/a", "nope", "https://github.com/a/b%2F..%2Fc"]) {
      expect(parseGitHubUrl(bad)).toBeNull();
    }
  });

  it("reads every YouTube link the main site accepts", () => {
    for (const url of [
      "https://www.youtube.com/watch?v=aqz-KE-bpKQ&t=10", "https://youtu.be/aqz-KE-bpKQ?si=x", "https://m.youtube.com/shorts/aqz-KE-bpKQ",
      "https://youtube.com/live/aqz-KE-bpKQ", "https://www.youtube.com/embed/aqz-KE-bpKQ",
    ]) expect(parseYouTubeId(url)).toBe("aqz-KE-bpKQ");
    expect(parseYouTubeId("https://vimeo.com/123456789")).toBeNull();
    expect(parseYouTubeId("https://www.youtube.com/@channel")).toBeNull();
  });

  it("only passes web links through", () => {
    expect(safeHttpUrl("https://a.dev")).toBe("https://a.dev/");
    expect(safeHttpUrl("javascript:alert(1)")).toBeNull();
    expect(safeHttpUrl(null)).toBeNull();
  });

  it("knows which sites refuse to be embedded", () => {
    const check = (h: Record<string, string>) => allowsEmbedding(new Headers(h));
    expect(check({})).toBe(true);
    expect(check({ "x-frame-options": "SAMEORIGIN" })).toBe(false);
    expect(check({ "content-security-policy": "default-src 'self'; frame-ancestors 'none'" })).toBe(false);
    expect(check({ "content-security-policy": "frame-ancestors *", "x-frame-options": "DENY" })).toBe(true);
    expect(check({ "content-security-policy": "default-src 'self'" })).toBe(true);
  });

  it("never calls private addresses", async () => {
    const { checkSite, isPrivateAddress } = await import("@/lib/site-check");
    for (const ip of ["127.0.0.1", "10.1.2.3", "169.254.169.254", "172.20.0.1", "192.168.1.1", "::1", "::ffff:10.0.0.1", "fd00::1", "nonsense"]) {
      expect(isPrivateAddress(ip), ip).toBe(true);
    }
    expect(isPrivateAddress("76.76.21.21")).toBe(false);
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    expect(await checkSite("https://127.0.0.1/admin")).toBe("unreachable");
    expect(await checkSite("https://localhost/")).toBe("unreachable");
    expect(await checkSite("http://example.com")).toBe("insecure");
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

const score = (teamId: string, judgeId: string, each: number): Score => ({
  teamId, judgeId, technology: each, design: each, business: each, presentation: each, inspiration: each, total: each * 5, review: "Good", updatedAt: "",
});
const project = (teamId: string) => ({
  teamId, teamCode: teamId, teamName: `Team ${teamId}`, leaderName: "Lead", title: teamId, tagline: null, submittedAt: "", updatedAt: "",
});
const board: Board = {
  revision: 1,
  organizers: [{ email: "lead@example.org", name: "Lead" }, { email: "both@example.org", name: null }],
  judges: [
    { id: "j1", name: "One", email: "one@example.org", isAdmin: false, isActive: true, passwordSetAt: null },
    { id: "j2", name: "Two", email: "both@example.org", isAdmin: false, isActive: true, passwordSetAt: null },
    { id: "j3", name: "Three", email: "three@example.org", isAdmin: true, isActive: false, passwordSetAt: null },
    { id: "j4", name: "Four", email: "four@example.org", isAdmin: true, isActive: true, passwordSetAt: null },
  ],
  projects: [project("a"), project("b"), project("c"), project("d")],
  waiting: [{ teamId: "w", teamCode: "w", teamName: "Team w", leaderName: "Lead" }, { teamId: "x", teamCode: "x", teamName: "Team x", leaderName: "Lead" }],
  assignments: [
    { teamId: "a", judgeId: "j1" }, { teamId: "a", judgeId: "j2" }, { teamId: "b", judgeId: "j1" }, { teamId: "c", judgeId: "j1" }, { teamId: "d", judgeId: "j3" },
    { teamId: "w", judgeId: "j2" },
  ],
  scores: [score("a", "j1", 4), score("a", "j2", 3), score("b", "j1", 3.5), score("d", "j3", 1)],
};

describe("access", () => {
  it("says so when the database is older than the portal", () => {
    // Supabase's own words when a function is missing.
    const error = fromDatabase("Could not find the function public.judging_state without parameters in the schema cache");
    expect(error).toBeInstanceOf(AppError);
    expect(error.message).toContain("supabase/judging-schema.sql");
    expect(fromDatabase("Invalid API key")).not.toBeInstanceOf(AppError);
  });

  it("reads roles from the organizer list and the judge list", () => {
    expect(findPerson(board, " Lead@Example.org ")).toEqual({ email: "lead@example.org", name: "Lead", isAdmin: true, judgeId: null });
    expect(findPerson(board, "one@example.org")).toMatchObject({ isAdmin: false, judgeId: "j1" });
    expect(findPerson(board, "both@example.org")).toMatchObject({ name: "Two", isAdmin: true, judgeId: "j2" });
    expect(findPerson(board, "four@example.org")).toMatchObject({ isAdmin: true, judgeId: "j4" });
  });

  it("keeps out strangers and people who were removed", () => {
    expect(findPerson(board, "three@example.org")).toBeNull();
    expect(findPerson(board, "stranger@example.org")).toBeNull();
    expect(findPerson(board, "")).toBeNull();
  });

  it("reads a portal password back only with the server's key, and only if nobody changed it", () => {
    const [one, two] = [encryptPassword("dune walker 27", "secret"), encryptPassword("dune walker 27", "secret")];
    expect(one).not.toBe(two);
    expect(decryptPassword(one, "secret")).toBe("dune walker 27");
    expect(decryptPassword(one, "other")).toBeNull();
    const [iv, , tag] = one.split(".");
    for (const bad of ["", "x", `${iv}.${two.split(".")[1]}.${tag}`, `${iv}..${tag}`]) expect(decryptPassword(bad, "secret")).toBeNull();
    expect(samePassword(" dune walker 27\n", "dune walker 27")).toBe(true);
    expect(samePassword("Dune walker 27", "dune walker 27")).toBe(false);
  });

  it("trusts only sessions it signed that haven't run out", () => {
    const session = { judgeId: "j1", setAt: 5, until: Date.now() + 1000 };
    const cookie = writeSession(session, "secret");
    expect(readSession(cookie, "secret")).toEqual(session);
    expect(readSession(cookie, "other")).toBeNull();
    const forged = Buffer.from(JSON.stringify({ ...session, judgeId: "j2" })).toString("base64url");
    expect(readSession(`${forged}.${cookie.split(".")[1]}`, "secret")).toBeNull();
    expect(readSession(writeSession({ ...session, until: Date.now() - 1 }, "secret"), "secret")).toBeNull();
    for (const bad of [undefined, "", "x", "x.y", ".", cookie.split(".")[0]]) expect(readSession(bad, "secret")).toBeNull();
  });

  it("accepts Google sessions and refuses the main site's password ones", () => {
    expect(usedOAuth([{ method: "oauth", timestamp: 1 }])).toBe(true);
    expect(usedOAuth(["oauth"])).toBe(true);
    expect(usedOAuth([{ method: "password", timestamp: 1 }])).toBe(false);
    expect(usedOAuth(undefined)).toBe(false);
  });
});

describe("views", () => {
  it("shows a judge only their own teams and scores, and nobody's email", () => {
    const view = buildJudgeView(board, "j2")!;
    expect(view.teams.map((t) => t.teamId)).toEqual(["a"]);
    expect(view.teams[0].score?.total).toBe(15);
    expect(view.waiting).toEqual([{ teamId: "w", teamName: "Team w" }]);
    expect(JSON.stringify(view)).not.toMatch(/j1|example\.org/);
    expect(buildJudgeView(board, "j3")).toBeNull();
  });

  it("counts each judge's teams and how many they have scored", () => {
    expect(buildLoads(board).map((l) => [l.judge.id, l.teams.length, l.scored])).toEqual([["j1", 3, 2], ["j2", 2, 1], ["j3", 1, 1], ["j4", 0, 0]]);
  });

  it("averages judges, ranks every team together and lets ties share a place", () => {
    const rows = buildResults(board);
    expect(rows.map((r) => [r.project.teamId, r.average.total, r.rank, r.scored])).toEqual([
      ["a", 17.5, 1, 2], ["b", 17.5, 1, 1], ["d", 5, 3, 1],
    ]);
  });

  it("hides removed submissions from judge views and results", () => {
    const withRemoved: Board = {
      ...board,
      projects: board.projects.map((p) => (p.teamId === "a" ? { ...p, isRemoved: true } : p)),
    };
    expect(buildJudgeView(withRemoved, "j2")?.teams.map((t) => t.teamId)).toEqual([]);
    expect(buildResults(withRemoved).map((r) => r.project.teamId)).toEqual(["b", "d"]);
  });
});
