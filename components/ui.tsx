import { cn } from "@/lib/cn";
import { CRITERIA, MAX_PER_CRITERION, type ScoreValues } from "@/lib/types";

const BUTTON = {
  primary: "bg-sand text-sand-ink font-medium hover:bg-ink disabled:bg-raised disabled:text-ink-3",
  outline: "border border-control text-ink hover:border-ink-3 hover:bg-raised disabled:text-ink-3 disabled:border-line",
  quiet: "text-ink-2 hover:text-ink hover:bg-raised disabled:text-ink-3",
};

export const buttonClass = (variant: keyof typeof BUTTON = "outline", className?: string) =>
  cn(
    "inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-md px-3.5 text-sm whitespace-nowrap",
    "transition-[transform,background-color,border-color,color] duration-150 ease-out enabled:active:scale-[0.97]",
    "disabled:cursor-not-allowed",
    BUTTON[variant],
    className
  );

export function Button({
  variant,
  className,
  type = "button",
  ...props
}: React.ComponentProps<"button"> & { variant?: keyof typeof BUTTON }) {
  return <button type={type} className={buttonClass(variant, className)} {...props} />;
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-baseline gap-1.5 select-none", className)}>
      <span className="text-[15px] leading-none font-medium tracking-[0.04em] text-[#fdecce]">HackIEEE</span>
      <sub className="bottom-0 text-[10px] leading-none font-normal tracking-normal text-ink-2">Judges Portal</sub>
    </span>
  );
}

/** A figure whose digits roll to their new value, so a change is seen and not just replaced. */
export function RollingNumber({ value, className }: { value: number | string; className?: string }) {
  const text = String(value);
  return (
    <span className={cn("inline-flex tabular-nums", className)}>
      <span className="sr-only">{text}</span>
      {/* Line height is set here because a text size passed in className would override it above. */}
      <span aria-hidden className="inline-flex leading-none select-none">
        {[...text].map((char, i) => {
          const key = text.length - i;
          if (!/\d/.test(char)) return <span key={`${key}${char}`}>{char}</span>;
          return (
            <span key={key} className="roll">
              {/* The current digit, unseen, gives the column its width. */}
              <i className="invisible not-italic">{char}</i>
              <span style={{ "--digit": char } as React.CSSProperties}>
                {Array.from({ length: 10 }, (_, n) => (
                  <span key={n}>{n}</span>
                ))}
              </span>
            </span>
          );
        })}
      </span>
    </span>
  );
}

/** Five bars, one per criterion: the shape of a score at a glance. */
export function ScoreShape({ score, className }: { score: ScoreValues | null; className?: string }) {
  return (
    <span aria-hidden className={cn("inline-flex h-4 items-end gap-[2px]", className)}>
      {CRITERIA.map(({ key }) => (
        <span
          key={key}
          className={cn("w-1 rounded-[1px] transition-[height] duration-500 ease-out", score ? "bg-spice" : "bg-control")}
          style={{ height: score ? `${Math.max(12, (score[key] / MAX_PER_CRITERION) * 100)}%` : "12%" }}
        />
      ))}
    </span>
  );
}

/** One block per team: filled once scored. Uneven panels are obvious without reading a number. */
export function TeamBlocks({ teams }: { teams: { teamId: string; teamName: string; scored: boolean }[] }) {
  return (
    <span aria-hidden className="flex flex-wrap gap-[3px]">
      {teams.map((t) => (
        <span
          key={t.teamId}
          title={`${t.teamName}: ${t.scored ? "scored" : "not scored yet"}`}
          className={cn(
            "h-3.5 w-2 rounded-[2px] border transition-colors duration-500",
            t.scored ? "border-spice bg-spice" : "border-control"
          )}
        />
      ))}
    </span>
  );
}

/** A message that takes the place of content: nothing here, or something went wrong. */
export function Notice({ title, children, action }: { title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex h-full min-h-60 flex-col items-center justify-center gap-4 px-6 py-10 text-center animate-rise">
      <div className="max-w-[44ch] space-y-1.5">
        <p className="text-base font-medium">{title}</p>
        {children && <p className="text-ink-2">{children}</p>}
      </div>
      {action}
    </div>
  );
}

/** A flat bar at the real size of the text it stands in for. */
export const Placeholder = ({ className }: { className?: string }) => (
  <span aria-hidden className={cn("block h-4 rounded-sm bg-raised", className)} />
);
