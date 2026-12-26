import Image from "next/image";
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
  return <Image src="/wordmark.svg" alt="HackIEEE" width={146} height={11} unoptimized priority className={cn("h-[11px] w-auto", className)} />;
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

/** One block per team or judge, scored ones first. Progress is obvious without reading a number. */
export function Blocks({ items }: { items: { id: string; label: string; done: boolean; waiting?: boolean }[] }) {
  const place = (item: (typeof items)[number]) => (item.done ? 0 : item.waiting ? 2 : 1);
  return (
    <span aria-hidden className="flex flex-wrap gap-[3px]">
      {items.toSorted((a, b) => place(a) - place(b)).map(({ id, label, done, waiting }) => (
        <span
          key={id}
          title={`${label}: ${done ? "scored" : waiting ? "not submitted yet" : "not scored yet"}`}
          className={cn("h-3 w-1.5 rounded-[2px] transition-colors duration-500", done ? "bg-spice" : waiting ? "border border-control/45" : "bg-control/45")}
        />
      ))}
    </span>
  );
}

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

const clock = new Intl.DateTimeFormat("en-GB", {
  day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata",
});
/** "3 Jan, 21:40", always in Indian time. */
export const when = (iso: string) => clock.format(new Date(iso));

/** Averages show one decimal only when they need it. */
export const points = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/** Text fields and native selects share one look. */
export const fieldClass =
  "h-9 rounded-md border border-control bg-ground px-3 text-ink transition-colors placeholder:text-ink-3 hover:border-ink-3 disabled:border-line disabled:text-ink-3";

export const Alert = ({ children, className }: { children: React.ReactNode; className?: string }) => (
  <p role="alert" className={cn("rounded-md bg-alert-dim px-4 py-3 text-alert", className)}>{children}</p>
);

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
