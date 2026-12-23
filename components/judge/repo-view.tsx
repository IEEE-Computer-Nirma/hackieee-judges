"use client";

import { CaretRight, File, Folder, FolderOpen } from "@phosphor-icons/react";
import hljs from "highlight.js/lib/common";
import { useMemo, useState } from "react";
import Markdown, { defaultUrlTransform } from "react-markdown";
import rehypeRaw from "rehype-raw";
import rehypeSanitize from "rehype-sanitize";
import remarkGfm from "remark-gfm";
import { Button, buttonClass, Notice, Placeholder } from "@/components/ui";
import { useRemote } from "@/hooks/use-remote";
import { cn } from "@/lib/cn";
import type { RepoFile, RepoTree } from "@/lib/github";
import { rawFileUrl, safeHttpUrl } from "@/lib/links";
import type { ProjectDetail } from "@/lib/types";

const IMAGE = /\.(png|jpe?g|gif|webp|avif|svg|ico|bmp)$/i;
const BINARY = /\.(zip|gz|tar|7z|rar|pdf|mp4|mov|webm|mp3|wav|ogg|woff2?|ttf|otf|eot|exe|dll|so|dylib|bin|pkl|pt|pth|onnx|h5|parquet|db|sqlite|jar|apk|psd|xlsx?|docx?|pptx?)$/i;
const MARKDOWN = /\.(md|mdx|markdown)$/i;
const MAX_PREVIEW_BYTES = 400_000;
const MAX_HIGHLIGHT_CHARS = 120_000;

interface Dir {
  path: string;
  name: string;
  dirs: Dir[];
  files: RepoFile[];
}

function buildTree(files: RepoFile[]): Dir {
  const root: Dir = { path: "", name: "", dirs: [], files: [] };
  const byPath = new Map([["", root]]);
  const dirFor = (path: string): Dir => {
    const known = byPath.get(path);
    if (known) return known;
    const cut = path.lastIndexOf("/");
    const dir: Dir = { path, name: path.slice(cut + 1), dirs: [], files: [] };
    byPath.set(path, dir);
    dirFor(cut < 0 ? "" : path.slice(0, cut)).dirs.push(dir);
    return dir;
  };
  for (const file of files) dirFor(file.path.includes("/") ? file.path.slice(0, file.path.lastIndexOf("/")) : "").files.push(file);
  for (const dir of byPath.values()) {
    dir.dirs.sort((a, b) => a.name.localeCompare(b.name));
    dir.files.sort((a, b) => a.path.localeCompare(b.path));
  }
  return root;
}

/** The README nearest the top (inside the linked folder, if the team linked one), else the first file. */
function firstFile(files: RepoFile[], folder: string): string | null {
  const inFolder = files.filter((f) => !folder || f.path.startsWith(`${folder}/`));
  const readmes = inFolder.filter((f) => /(^|\/)readme\.md$/i.test(f.path));
  readmes.sort((a, b) => a.path.split("/").length - b.path.split("/").length);
  return (readmes[0] ?? inFolder[0])?.path ?? null;
}

const parents = (path: string) => path.split("/").slice(0, -1).map((_, i, all) => all.slice(0, i + 1).join("/"));

function TreeLevel({ dir, depth, open, selected, onToggle, onSelect }: {
  dir: Dir;
  depth: number;
  open: Set<string>;
  selected: string | null;
  onToggle: (path: string) => void;
  onSelect: (path: string) => void;
}) {
  const row = "flex h-7 w-full items-center gap-1.5 rounded-sm pr-2 text-left text-[13px] transition-colors hover:bg-raised";
  const indent = { paddingLeft: 8 + depth * 12 };
  return (
    <ul>
      {dir.dirs.map((child) => {
        const isOpen = open.has(child.path);
        const Icon = isOpen ? FolderOpen : Folder;
        return (
          <li key={child.path}>
            <button type="button" aria-expanded={isOpen} onClick={() => onToggle(child.path)} className={cn(row, "text-ink-2 hover:text-ink")} style={indent}>
              <CaretRight size={10} aria-hidden className={cn("shrink-0 text-ink-3 transition-transform duration-200 ease-out", isOpen && "rotate-90")} />
              <Icon size={14} aria-hidden className="shrink-0 text-ink-3" />
              <span className="truncate">{child.name}</span>
            </button>
            {isOpen && <TreeLevel dir={child} depth={depth + 1} open={open} selected={selected} onToggle={onToggle} onSelect={onSelect} />}
          </li>
        );
      })}
      {dir.files.map((file) => (
        <li key={file.path}>
          <button
            type="button"
            aria-current={file.path === selected || undefined}
            onClick={() => onSelect(file.path)}
            className={cn(row, file.path === selected ? "bg-raised text-ink" : "text-ink-2 hover:text-ink")}
            style={{ paddingLeft: indent.paddingLeft + 16 }}
          >
            <File size={14} aria-hidden className="shrink-0 text-ink-3" />
            <span className="truncate">{file.path.slice(dir.path ? dir.path.length + 1 : 0)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function Readme({ source, owner, repo, gitRef, path }: { source: string; owner: string; repo: string; gitRef: string; path: string }) {
  const base = new URL(path, "https://repo.invalid/");
  const resolve = (url: string, key: string) => {
    if (/^([a-z][a-z+.-]*:|\/\/)/i.test(url)) return defaultUrlTransform(url);
    const target = new URL(url, base);
    const file = decodeURIComponent(target.pathname.slice(1));
    return key === "src" ? rawFileUrl(owner, repo, gitRef, file) : `https://github.com/${owner}/${repo}/blob/${gitRef}/${file}${target.hash}`;
  };
  return (
    <div className="readme max-w-[74ch] px-6 py-5 animate-rise">
      <Markdown
        remarkPlugins={[remarkGfm]}
        // Teams write this file, so HTML in it is cleaned before it is shown.
        rehypePlugins={[rehypeRaw, rehypeSanitize]}
        urlTransform={resolve}
        components={{ a: ({ href, title, children }) => <a href={href} title={title} target="_blank" rel="noreferrer">{children}</a> }}
      >
        {source}
      </Markdown>
    </div>
  );
}

function Code({ source, path }: { source: string; path: string }) {
  const html = useMemo(() => {
    const name = path.slice(path.lastIndexOf("/") + 1).toLowerCase();
    const language = name === "dockerfile" ? "bash" : name.slice(name.lastIndexOf(".") + 1);
    // highlight.js escapes the source, so this never runs a team's markup.
    return source.length <= MAX_HIGHLIGHT_CHARS && hljs.getLanguage(language)
      ? hljs.highlight(source, { language, ignoreIllegals: true }).value
      : null;
  }, [source, path]);
  const lines = useMemo(() => Array.from({ length: source.replace(/\n$/, "").split("\n").length }, (_, i) => i + 1).join("\n"), [source]);

  return (
    <div className="flex min-w-max py-4 font-mono text-[12.5px] leading-[1.6] animate-rise">
      <pre aria-hidden className="sticky left-0 bg-panel pr-4 pl-5 text-right text-ink-3 select-none">{lines}</pre>
      <pre className="pr-6">{html === null ? <code>{source}</code> : <code dangerouslySetInnerHTML={{ __html: html }} />}</pre>
    </div>
  );
}

function FileView({ file, tree }: { file: RepoFile; tree: Extract<RepoTree, { status: "ok" }> }) {
  const url = rawFileUrl(tree.owner, tree.repo, tree.ref, file.path);
  const isImage = IMAGE.test(file.path);
  const skip = BINARY.test(file.path) || file.size > MAX_PREVIEW_BYTES;
  const { data, error, retry } = useRemote<string>(isImage || skip ? null : url, "text");
  const onGitHub = (
    <a href={`https://github.com/${tree.owner}/${tree.repo}/blob/${tree.ref}/${file.path}`} target="_blank" rel="noreferrer" className={buttonClass()}>
      Open on GitHub
    </a>
  );

  if (isImage) {
    // eslint-disable-next-line @next/next/no-img-element
    return <div className="p-6 animate-rise"><img src={url} alt={file.path} className="max-w-full rounded-md" /></div>;
  }
  if (skip) return <Notice title="No preview for this file" action={onGitHub}>It is either not text or too large to show here.</Notice>;
  if (error) return <Notice title="This file couldn't be loaded" action={<Button onClick={retry}>Try again</Button>}>{error}</Notice>;
  if (data === null) {
    return <div className="space-y-3 p-6">{["w-2/5", "w-4/5", "w-3/5"].map((w) => <Placeholder key={w} className={w} />)}</div>;
  }
  return MARKDOWN.test(file.path) ? (
    <Readme source={data} owner={tree.owner} repo={tree.repo} gitRef={tree.ref} path={file.path} />
  ) : (
    <Code source={data} path={file.path} />
  );
}

function RepoBrowser({ tree }: { tree: Extract<RepoTree, { status: "ok" }> }) {
  const root = useMemo(() => buildTree(tree.files), [tree.files]);
  const [selected, setSelected] = useState(() => firstFile(tree.files, tree.folder));
  const [open, setOpen] = useState(() => new Set(selected ? parents(selected) : []));
  const file = tree.files.find((f) => f.path === selected);

  const toggle = (path: string) =>
    setOpen((current) => {
      const next = new Set(current);
      if (!next.delete(path)) next.add(path);
      return next;
    });

  if (!file) return <Notice title="This repository is empty">Nothing has been pushed to it yet.</Notice>;

  return (
    <div className="grid h-full grid-cols-[210px_minmax(0,1fr)] max-sm:grid-cols-1 max-sm:grid-rows-[180px_minmax(0,1fr)]">
      <nav aria-label="Files" className="min-h-0 overflow-auto border-r border-line p-2 max-sm:border-r-0 max-sm:border-b">
        <p className="truncate px-2 pt-1 pb-2 text-[13px]" title={`${tree.owner}/${tree.repo}`}>
          <span className="text-ink-3">{tree.owner}/</span>
          {tree.repo}
        </p>
        <TreeLevel dir={root} depth={0} open={open} selected={selected} onToggle={toggle} onSelect={setSelected} />
        {tree.truncated && <p className="px-2 pt-3 text-xs text-ink-3">Very large repository. The rest of the files are on GitHub.</p>}
      </nav>
      <div className="flex min-h-0 min-w-0 flex-col">
        <p className="shrink-0 truncate border-b border-line px-6 py-2 font-mono text-xs text-ink-2" title={file.path}>{file.path}</p>
        <div key={file.path} className="min-h-0 flex-1 overflow-auto">
          <FileView file={file} tree={tree} />
        </div>
      </div>
    </div>
  );
}

const PROBLEMS = {
  missing: ["Repository not found", "It is private, was renamed or was deleted. Ask an organizer to check with the team."],
  limited: ["GitHub is limiting requests right now", "Open the repository in a new tab, or try again in a few minutes."],
  error: ["GitHub didn't answer", "Try again in a moment, or open the repository in a new tab."],
  invalid: ["This isn't a repository link", "The team's link doesn't point to a GitHub repository."],
} as const;

export default function RepoView({ project }: { project: ProjectDetail }) {
  const { data, error, retry } = useRemote<RepoTree>(`/api/projects/${project.teamId}/repo?v=${encodeURIComponent(project.updatedAt)}`);
  const link = safeHttpUrl(project.githubUrl);

  if (!data && !error) {
    return (
      <div className="grid h-full grid-cols-[210px_1fr]">
        <div className="space-y-3 border-r border-line p-4">{["w-4/5", "w-3/5", "w-2/3", "w-1/2"].map((w) => <Placeholder key={w} className={w} />)}</div>
        <div className="space-y-3 p-6">{["w-2/5", "w-4/5", "w-3/5"].map((w) => <Placeholder key={w} className={w} />)}</div>
      </div>
    );
  }
  if (data?.status === "ok") return <RepoBrowser tree={data} />;

  const [title, reason] = data ? PROBLEMS[data.status] : ["Couldn't load the repository", error];
  return (
    <Notice
      title={title}
      action={
        <div className="flex flex-wrap justify-center gap-2">
          {link && <a href={link} target="_blank" rel="noreferrer" className={buttonClass("primary")}>Open in a new tab</a>}
          {data?.status !== "invalid" && <Button onClick={retry}>Try again</Button>}
        </div>
      }
    >
      {reason}
    </Notice>
  );
}
