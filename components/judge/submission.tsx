import { Button, Placeholder } from "@/components/ui";
import type { ProjectDetail } from "@/lib/types";
import type { JudgeTeam } from "@/lib/views";

const members = (n: number) => (n === 1 ? "1 member" : `${n} members`);

/** What the team wrote in the main site's submission form, unedited. */
export function Submission({
  team,
  project,
  error,
  onRetry,
}: {
  team: Pick<JudgeTeam, "title" | "tagline">;
  project: ProjectDetail | null;
  error: string | null;
  onRetry: () => void;
}) {
  const stack = project?.techStack.split(/[,;\n]/).map((s) => s.trim()).filter(Boolean) ?? [];

  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-5 py-6 short:py-4">
      <div className="max-w-[68ch] animate-rise">
        <h1 className="text-2xl leading-tight font-medium tracking-[-0.01em] text-balance">{team.title}</h1>
        {team.tagline && <p className="mt-1.5 text-[15px] text-ink-2">{team.tagline}</p>}

        {error ? (
          <div className="mt-6 flex flex-wrap items-center gap-3 rounded-md bg-alert-dim px-4 py-3 text-alert">
            <p className="flex-1">{error}</p>
            <Button onClick={onRetry}>Try again</Button>
          </div>
        ) : (
          <>
            {project ? (
              <p className="mt-3 text-[13px] text-ink-3">
                {members(project.memberCount)} from {project.leaderUniversity}, led by {project.leaderName}
              </p>
            ) : (
              <Placeholder className="mt-3.5 w-72" />
            )}

            <h2 className="mt-7 text-[13px] text-ink-3">Overview and problem solved</h2>
            {project ? (
              <p className="mt-2 text-[15px] leading-relaxed break-words whitespace-pre-line">{project.description}</p>
            ) : (
              <div className="mt-3 space-y-2.5">
                {["w-full", "w-11/12", "w-full", "w-3/5"].map((w, i) => (
                  <Placeholder key={i} className={w} />
                ))}
              </div>
            )}

            <h2 className="mt-7 text-[13px] text-ink-3">Technology used</h2>
            {project ? (
              <ul className="mt-2.5 flex flex-wrap gap-1.5">
                {stack.map((item, i) => (
                  <li key={i} className="rounded-sm border border-line px-2 py-0.5 text-[13px] text-ink-2">
                    {item}
                  </li>
                ))}
              </ul>
            ) : (
              <Placeholder className="mt-3 w-64" />
            )}
          </>
        )}
      </div>
    </div>
  );
}
