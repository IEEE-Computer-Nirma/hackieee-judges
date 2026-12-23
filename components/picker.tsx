"use client";

import { ArrowRight } from "@phosphor-icons/react";
import Link from "next/link";
import { useLocalValue } from "@/hooks/use-local-value";
import { THEME_LABELS, THEMES } from "@/lib/types";
import type { PickerJudge } from "@/lib/views";

export const LAST_JUDGE_KEY = "judging:last-judge";

function progress({ assigned, scored }: PickerJudge) {
  if (assigned === 0) return "No teams yet";
  if (scored === assigned) return "All scored";
  return `${scored} of ${assigned} scored`;
}

function JudgeLink({ judge, remembered }: { judge: PickerJudge; remembered: boolean }) {
  return (
    <Link
      href={`/judge/${judge.id}`}
      className="group flex min-h-13 items-center gap-4 rounded-md border border-transparent px-4 py-2.5 transition-[background-color,border-color,transform] duration-150 ease-out hover:border-control hover:bg-panel active:scale-[0.99]"
    >
      <span className="min-w-0 flex-1">
        <span className="block truncate text-base transition-transform duration-300 ease-out group-hover:translate-x-1">{judge.name}</span>
        {remembered && <span className="block text-xs text-ink-3">Last used on this device</span>}
      </span>
      <span className="text-[13px] text-ink-2 tabular-nums">{progress(judge)}</span>
      <ArrowRight
        size={16}
        aria-hidden
        className="-translate-x-2 text-sand opacity-0 max-sm:hidden transition-[opacity,transform] duration-300 ease-out group-hover:translate-x-0 group-hover:opacity-100 group-focus-visible:translate-x-0 group-focus-visible:opacity-100"
      />
    </Link>
  );
}

export function Picker({ judges }: { judges: PickerJudge[] }) {
  const [lastJudge] = useLocalValue(LAST_JUDGE_KEY);

  return (
    <div className="mx-auto w-full max-w-2xl space-y-8">
      {THEMES.map((theme, i) => {
        const panel = judges.filter((j) => j.theme === theme);
        if (panel.length === 0) return null;
        return (
          <section key={theme} aria-labelledby={theme} className="animate-rise" style={{ animationDelay: `${i * 70}ms` }}>
            <h2 id={theme} className="border-b border-line px-4 pb-2.5 text-[13px] text-ink-2">
              {THEME_LABELS[theme]}
            </h2>
            <ul className="mt-1.5">
              {panel.map((judge) => (
                <li key={judge.id}>
                  <JudgeLink judge={judge} remembered={judge.id === lastJudge} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
