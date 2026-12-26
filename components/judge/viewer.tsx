"use client";

import { ArrowSquareOut, ArrowsInSimple, ArrowsOutSimple, GithubLogo, Globe, YoutubeLogo } from "@phosphor-icons/react";
import { motion } from "motion/react";
import dynamic from "next/dynamic";
import { useRef, useState } from "react";
import { SiteView } from "@/components/judge/site-view";
import { VideoView } from "@/components/judge/video-view";
import { Button, buttonClass, Placeholder } from "@/components/ui";
import { cn } from "@/lib/cn";
import { safeHttpUrl } from "@/lib/links";
import type { ProjectDetail } from "@/lib/types";

const Loading = () => (
  <div className="space-y-3 p-6">
    <Placeholder className="w-1/3" />
    <Placeholder className="w-2/3" />
    <Placeholder className="w-1/2" />
  </div>
);
const RepoView = dynamic(() => import("@/components/judge/repo-view"), { loading: Loading });

const TABS = [
  { key: "video", label: "Video", icon: YoutubeLogo },
  { key: "site", label: "Website", icon: Globe },
  { key: "repo", label: "GitHub", icon: GithubLogo },
] as const;
type Tab = (typeof TABS)[number]["key"];

/** The right pane: the team's video, website and repository, one at a time. */
export function Viewer({
  project,
  expanded,
  onExpand,
}: {
  project: ProjectDetail | null;
  expanded: boolean;
  onExpand: (expanded: boolean) => void;
}) {
  const [tab, setTab] = useState<Tab>("video");
  // A tab stays loaded once opened: the video keeps its place, the repository its open file.
  const [visited, setVisited] = useState<Tab[]>(["video"]);
  const buttons = useRef<Partial<Record<Tab, HTMLButtonElement | null>>>({});

  const links: Record<Tab, string | null> = {
    repo: safeHttpUrl(project?.githubUrl),
    site: safeHttpUrl(project?.liveDemoUrl),
    video: safeHttpUrl(project?.youtubeUrl),
  };
  const available = TABS.filter(({ key }) => !project || links[key]);

  function select(next: Tab) {
    setTab(next);
    setVisited((seen) => (seen.includes(next) ? seen : [...seen, next]));
  }

  function onKeyDown(event: React.KeyboardEvent) {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const at = available.findIndex(({ key }) => key === tab);
    const next = available[(at + step + available.length) % available.length]?.key;
    if (!next) return;
    select(next);
    buttons.current[next]?.focus();
  }

  return (
    <section aria-label="Project links" className="flex min-h-[70dvh] min-w-0 flex-col max-lg:border-t max-lg:border-line lg:min-h-0">
      <div className="flex h-12 shrink-0 items-center gap-1 border-b border-line pr-4 pl-1.5">
        <div role="tablist" aria-label="Project links" onKeyDown={onKeyDown} className="flex h-full">
          {TABS.map(({ key, label, icon: Icon }) => {
            const missing = Boolean(project) && !links[key];
            return (
              <button
                key={key}
                ref={(el) => {
                  buttons.current[key] = el;
                }}
                type="button"
                role="tab"
                id={`tab-${key}`}
                aria-controls={`panel-${key}`}
                aria-selected={tab === key}
                tabIndex={tab === key ? 0 : -1}
                disabled={missing}
                onClick={() => select(key)}
                className={cn(
                  "relative flex h-full items-center gap-2 px-3.5 transition-colors -outline-offset-4!",
                  tab === key ? "text-ink" : "text-ink-2 enabled:hover:text-ink",
                  missing && "text-ink-3"
                )}
              >
                <Icon size={18} aria-hidden />
                {label}
                {missing && <span className="text-xs max-xl:sr-only">not provided</span>}
                {tab === key && <motion.span layoutId="viewer-tab" className="absolute inset-x-3.5 bottom-0 h-0.5 bg-ink" />}
              </button>
            );
          })}
        </div>
        <Button
          variant="quiet"
          className="ml-auto max-lg:hidden"
          aria-pressed={expanded}
          title={expanded ? "Show the submission and scores again" : "Give the project the full window"}
          onClick={() => onExpand(!expanded)}
        >
          {expanded ? <ArrowsInSimple size={16} aria-hidden /> : <ArrowsOutSimple size={16} aria-hidden />}
          {expanded ? "Back to scoring" : "Expand"}
        </Button>
        {links[tab] && (
          <a href={links[tab]} target="_blank" rel="noreferrer" className={buttonClass("quiet", "max-lg:ml-auto")}>
            <ArrowSquareOut size={16} aria-hidden />
            <span className="max-xl:sr-only">New tab</span>
          </a>
        )}
      </div>

      <div className="relative min-h-0 flex-1 bg-panel">
        {!project ? (
          <Loading />
        ) : (
          TABS.filter(({ key }) => visited.includes(key)).map(({ key }) => (
            <div key={key} role="tabpanel" id={`panel-${key}`} aria-labelledby={`tab-${key}`} hidden={tab !== key} className="absolute inset-0">
              {key === "repo" && <RepoView project={project} />}
              {key === "site" && <SiteView project={project} url={links.site!} />}
              {key === "video" && <VideoView url={project.youtubeUrl} title={project.title} visible={tab === "video"} />}
            </div>
          ))
        )}
      </div>
    </section>
  );
}
