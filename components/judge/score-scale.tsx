"use client";

import { useState } from "react";
import { RollingNumber } from "@/components/ui";
import { cn } from "@/lib/cn";
import { MAX_PER_CRITERION, MIN_PER_CRITERION } from "@/lib/types";

const VALUES = Array.from({ length: MAX_PER_CRITERION - MIN_PER_CRITERION + 1 }, (_, i) => i + MIN_PER_CRITERION);

/** One word per value, so a 3 means the same thing from the first team to the last. */
export function scoreWord(value: number): string {
  if (value <= 1) return "Weak";
  if (value === 2) return "Fair";
  if (value === 3) return "Good";
  if (value === 4) return "Strong";
  return "Outstanding";
}

const COLUMNS = "grid grid-cols-[minmax(0,1fr)_auto_5.25rem] gap-x-3 max-sm:grid-cols-[1fr_auto]";
const STEP = "w-[21px] max-sm:w-full max-sm:flex-1";

/** The numbers 1 to 5 once, above all five scales. */
export function ScaleNumbers() {
  return (
    <div aria-hidden className={COLUMNS}>
      <div className="col-start-2 flex text-center text-[11px] text-ink-3 tabular-nums max-sm:col-span-2 max-sm:col-start-1">
        {VALUES.map((n) => (
          <span key={n} className={STEP}>{n}</span>
        ))}
      </div>
    </div>
  );
}

/** A 1 to 5 scale that rises like a dune. Real radio buttons underneath, so arrow keys work. */
export function ScoreScale({
  name,
  label,
  hint,
  value,
  onChange,
}: {
  name: string;
  label: string;
  hint: string;
  value: number | null;
  onChange: (value: number) => void;
}) {
  const [hovered, setHovered] = useState<number | null>(null);
  const shown = hovered ?? value;

  return (
    <fieldset className={cn(COLUMNS, "items-center py-1.5 max-sm:gap-y-1 short:py-[3px]")}>
      <legend className="sr-only">{`${label}, ${MIN_PER_CRITERION} to ${MAX_PER_CRITERION}. ${hint}`}</legend>
      <div aria-hidden title={hint} className="min-w-0">
        <p className="leading-tight">{label}</p>
        <p className="mt-0.5 text-xs leading-snug text-pretty text-ink-3 tight:hidden">{hint}</p>
      </div>

      <div className="flex h-9 items-end max-sm:order-last max-sm:col-span-2 short:h-8" onPointerLeave={() => setHovered(null)}>
        {VALUES.map((n) => (
          <label
            key={n}
            title={`${n}, ${scoreWord(n).toLowerCase()}`}
            onPointerEnter={(e) => e.pointerType === "mouse" && setHovered(n)}
            className={cn("flex h-full cursor-pointer items-end px-[1.5px]", STEP)}
          >
            <input
              type="radio"
              name={name}
              value={n}
              checked={value === n}
              onChange={() => onChange(n)}
              aria-label={`${n} out of ${MAX_PER_CRITERION}, ${scoreWord(n).toLowerCase()}`}
              className="peer sr-only"
            />
            <span
              className="scale-bar block w-full origin-bottom rounded-[2px]"
              data-state={
                hovered !== null
                  ? n <= hovered
                    ? value !== null && n <= Math.min(value, hovered)
                      ? "on"
                      : "preview"
                    : undefined
                  : value !== null && n <= value
                    ? "on"
                    : undefined
              }
              style={{ height: `${22 + (n - MIN_PER_CRITERION) * 19.5}%`, "--i": hovered === null ? n - MIN_PER_CRITERION : 0 } as React.CSSProperties}
            />
          </label>
        ))}
      </div>

      <div aria-hidden className="text-right">
        {shown === null ? (
          <p className="text-lg leading-none text-ink-3">-</p>
        ) : (
          <RollingNumber value={shown} className="text-lg" />
        )}
        <p className="mt-1 text-xs leading-none text-ink-3">{shown === null ? "Not set" : scoreWord(shown)}</p>
      </div>
    </fieldset>
  );
}
