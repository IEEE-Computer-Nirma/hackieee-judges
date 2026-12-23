/** Parsing for the three links a team submits. Pure, so it runs on both sides. */

export interface RepoRef {
  owner: string;
  repo: string;
  /** What follows /tree/ or /blob/ in the link: a branch, maybe with a folder. */
  rest: string[];
}

export function parseGitHubUrl(raw: string): RepoRef | null {
  try {
    const url = new URL(raw.trim());
    if (!/^(www\.)?github\.com$/i.test(url.hostname)) return null;
    const [owner, repo, kind, ...rest] = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
    const name = repo?.replace(/\.git$/i, "");
    if (!owner || !name || !/^[\w.-]+$/.test(owner) || !/^[\w.-]+$/.test(name)) return null;
    return { owner, repo: name, rest: kind === "tree" || kind === "blob" ? rest : [] };
  } catch {
    return null;
  }
}

export function parseYouTubeId(raw: string): string | null {
  try {
    const url = new URL(raw.trim());
    const host = url.hostname.toLowerCase().replace(/^(www|m|music)\./, "");
    const [first, second] = url.pathname.split("/").filter(Boolean);
    const id =
      host === "youtu.be"
        ? first
        : host === "youtube.com" || host === "youtube-nocookie.com"
          ? first === "watch"
            ? url.searchParams.get("v")
            : ["shorts", "live", "embed"].includes(first)
              ? second
              : null
          : null;
    return id && /^[\w-]{6,20}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

/** Only http(s) links are ever rendered, so a stored `javascript:` link can't run. */
export function safeHttpUrl(raw: string | null | undefined): string | null {
  try {
    const url = new URL((raw ?? "").trim());
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}

const encodePath = (path: string) => path.split("/").map(encodeURIComponent).join("/");

export const rawFileUrl = (owner: string, repo: string, ref: string, path: string) =>
  `https://raw.githubusercontent.com/${owner}/${repo}/${encodePath(ref)}/${encodePath(path)}`;

/** Headers that decide whether a site lets itself be shown inside this portal. */
export function allowsEmbedding(headers: Headers): boolean {
  const ancestors = headers
    .get("content-security-policy")
    ?.split(/[;,]/)
    .map((d) => d.trim().toLowerCase())
    .find((d) => d.startsWith("frame-ancestors"));
  // Browsers ignore X-Frame-Options when frame-ancestors is present.
  if (ancestors) return ancestors.split(/\s+/).slice(1).some((s) => s === "*" || s === "https:");
  return !headers.get("x-frame-options");
}
