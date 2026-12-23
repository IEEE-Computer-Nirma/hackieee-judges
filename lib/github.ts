import "server-only";
import { parseGitHubUrl } from "@/lib/links";

export interface RepoFile {
  path: string;
  size: number;
}

export type RepoTree =
  | { status: "ok"; owner: string; repo: string; ref: string; folder: string; files: RepoFile[]; truncated: boolean }
  | { status: "missing" | "limited" | "error"; owner: string; repo: string }
  | { status: "invalid" };

const MAX_FILES = 3000;

async function fetchTree(owner: string, repo: string, ref: string): Promise<Response> {
  const token = process.env.GITHUB_TOKEN?.trim();
  return fetch(
    `https://api.github.com/repos/${owner}/${repo}/git/trees/${encodeURIComponent(ref)}?recursive=1`,
    {
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": "judges-portal",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    }
  );
}

/** One GitHub API call lists the whole repository. File contents load straight from GitHub in the browser. */
export async function loadRepoTree(githubUrl: string): Promise<RepoTree> {
  const parsed = parseGitHubUrl(githubUrl);
  if (!parsed) return { status: "invalid" };
  const { owner, repo, rest } = parsed;

  // A branch name can contain "/", so /tree/feature/ui may mean either split.
  const candidates = rest.length
    ? rest.slice(0, 3).map((_, i) => ({ ref: rest.slice(0, i + 1).join("/"), folder: rest.slice(i + 1).join("/") }))
    : [{ ref: "HEAD", folder: "" }];

  try {
    for (const { ref, folder } of candidates) {
      const res = await fetchTree(owner, repo, ref);
      if (res.status === 404) continue;
      if (res.status === 403 || res.status === 429) return { status: "limited", owner, repo };
      if (res.status === 409) return { status: "ok", owner, repo, ref, folder: "", files: [], truncated: false };
      if (!res.ok) return { status: "error", owner, repo };

      const body = (await res.json()) as {
        truncated: boolean;
        tree: { path: string; type: string; mode: string; size?: number }[];
      };
      // Mode 120000 is a symlink: its target is already in the list.
      const files = body.tree
        .filter((f) => f.type === "blob" && f.mode !== "120000")
        .map((f) => ({ path: f.path, size: f.size ?? 0 }));
      return {
        status: "ok",
        owner,
        repo,
        ref,
        folder: files.some((f) => f.path.startsWith(`${folder}/`)) ? folder : "",
        files: files.slice(0, MAX_FILES),
        truncated: body.truncated || files.length > MAX_FILES,
      };
    }
    return { status: "missing", owner, repo };
  } catch {
    return { status: "error", owner, repo };
  }
}

export const repoTtlSeconds = (tree: RepoTree) =>
  tree.status === "ok" ? 15 * 60 : tree.status === "error" ? 0 : 60;
