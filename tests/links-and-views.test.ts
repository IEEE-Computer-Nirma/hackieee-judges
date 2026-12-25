import { describe, expect, it, vi } from "vitest";
import { allowsEmbedding, parseGitHubUrl, parseYouTubeId, safeHttpUrl } from "@/lib/links";
import type { Board, Score, Theme } from "@/lib/types";
import { buildGroups, buildJudgeView, buildResults, canEvenOut, findPerson, usedOAuth } from "@/lib/views";

vi.mock("server-only", () => ({}));

describe("links", () => {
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
  teamId, judgeId, technology: each, design: each, business: each, presentation: each, inspiration: each, total: each * 5, updatedAt: "",
});
const project = (teamId: string, theme: Theme, groupId: string) => ({
  teamId, teamCode: teamId, teamName: `Team ${teamId}`, theme, groupId, title: teamId, tagline: null, submittedAt: "", updatedAt: "",
});
const board: Board = {
  revision: 1,
  organizers: [{ email: "lead@example.org", name: "Lead" }, { email: "both@example.org", name: null }],
  groups: [
    { id: "g1", name: "Health A", theme: "healthcare" },
    { id: "g2", name: "Health B", theme: "healthcare" },
    { id: "g3", name: "FinTech", theme: "fintech" },
  ],
  judges: [
    { id: "j1", name: "One", email: "one@example.org", groupId: "g1", isAdmin: false, isActive: true },
    { id: "j2", name: "Two", email: "both@example.org", groupId: "g2", isAdmin: false, isActive: true },
    { id: "j3", name: "Three", email: "three@example.org", groupId: null, isAdmin: true, isActive: false },
    { id: "j4", name: "Four", email: "four@example.org", groupId: null, isAdmin: true, isActive: true },
  ],
  projects: [project("a", "healthcare", "g1"), project("b", "healthcare", "g1"), project("c", "healthcare", "g1"), project("d", "fintech", "g3")],
  assignments: [
    { teamId: "a", judgeId: "j1" }, { teamId: "a", judgeId: "j2" }, { teamId: "b", judgeId: "j1" }, { teamId: "c", judgeId: "j1" }, { teamId: "d", judgeId: "j3" },
  ],
  scores: [score("a", "j1", 4), score("a", "j2", 3), score("b", "j1", 3.5), score("d", "j3", 1)],
};

describe("access", () => {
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

  it("accepts Google sessions and refuses password ones", () => {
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
    expect(view.judge.group).toBe("Health B");
    expect(view.teams[0].score?.total).toBe(15);
    expect(JSON.stringify(view)).not.toMatch(/j1|example\.org/);
    expect(buildJudgeView(board, "j3")).toBeNull();
  });

  it("counts teams per group and knows when they can be shared out", () => {
    expect(buildGroups(board).map((g) => [g.group.name, g.judges.length, g.teams.length])).toEqual([
      ["Health A", 1, 3], ["Health B", 1, 0], ["FinTech", 0, 1],
    ]);
    expect(canEvenOut(board)).toBe(true);
    expect(canEvenOut({ ...board, scores: [...board.scores, score("c", "j1", 1)] })).toBe(false);
  });

  it("averages judges, ranks per theme and lets ties share a place", () => {
    const rows = buildResults(board);
    expect(rows.map((r) => [r.project.teamId, r.average.total, r.rank, r.scored])).toEqual([
      ["a", 17.5, 1, 2], ["b", 17.5, 1, 1], ["d", 5, 1, 1],
    ]);
  });
});
