"use client";

import { useState } from "react";
import { Button, buttonClass, Notice, Placeholder } from "@/components/ui";
import { useRemote } from "@/hooks/use-remote";
import type { ProjectDetail } from "@/lib/types";

const REASONS = {
  blocked: ["This site only opens in its own tab", "The team's site doesn't allow other pages to show it. That is a common security setting."],
  insecure: ["This site only opens in its own tab", "It uses http, and browsers only show https sites inside this page."],
  unreachable: ["The site didn't answer", "It may be waking up, which can take a minute on free hosting, or it may be down."],
} as const;

export function SiteView({ project, url }: { project: ProjectDetail; url: string }) {
  const [forced, setForced] = useState(false);
  const { data, error, retry } = useRemote<{ status: "ok" | keyof typeof REASONS }>(
    `/api/projects/${project.teamId}/site?v=${encodeURIComponent(project.updatedAt)}`
  );

  if (data?.status === "ok" || forced) {
    return (
      <iframe
        src={url}
        title={`${project.title} website`}
        // The site can run normally but can't navigate or read this portal.
        sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals"
        allow="fullscreen; clipboard-write"
        className="size-full bg-white animate-rise"
      />
    );
  }

  const newTab = (
    <a href={url} target="_blank" rel="noreferrer" className={buttonClass("primary")}>
      Open in a new tab
    </a>
  );
  if (error) return <Notice title="Couldn't check this site" action={newTab}>{error}</Notice>;
  if (!data) {
    return (
      <div className="p-6">
        <p role="status" className="text-ink-2">Checking that the site is up</p>
        <Placeholder className="mt-4 h-40 w-full" />
      </div>
    );
  }

  const [title, reason] = REASONS[data.status as keyof typeof REASONS];
  return (
    <Notice
      title={title}
      action={
        <div className="flex flex-wrap justify-center gap-2">
          {newTab}
          {data.status === "unreachable" && (
            <>
              <Button onClick={retry}>Check again</Button>
              <Button variant="quiet" onClick={() => setForced(true)}>Show it anyway</Button>
            </>
          )}
        </div>
      }
    >
      {reason}
    </Notice>
  );
}
