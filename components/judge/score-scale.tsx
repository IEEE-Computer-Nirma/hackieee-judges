"use client";

import { useState } from "react";
import { RollingNumber } from "@/components/ui";
import { cn } from "@/lib/cn";
import { MAX_PER_CRITERION } from "@/lib/types";

const VALUES = Array.from({ length: MAX_PER_CRITERION + 1 }, (_, i) => i);

/** One word per score, so a 4 means the same thing from the first team to the last. */
const WORDS = ["Missing", "Weak", "Fair", "Good", "Strong", "Outstanding"];

const COLUMNS = "grid grid-cols-[minmax(0,1fr)_auto_5.25rem] gap-x-3 max-sm:grid-cols-[1fr_auto]";
const STEP = "w-10 max-sm:w-full max-sm:flex-1";

/** The numbers 0 to 5 once, above all five scales. */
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

/**
 * A 0 to 5 scale that rises like a volume control. Click a bar, or press and drag across them.
 * Real radio buttons underneath, so arrow keys work.
 */
export function ScoreScale({
  name,
  label,
  hint,
  value,
  disabled,
  onChange,
}: {
  name: string;
  label: string;
  hint: string;
  value: number | null;
  disabled: boolean;
  onChange: (value: number) => void;
}) {
  const [hovered, setHovered] = useState<number | null>(null);
  const shown = hovered ?? value;

  return (
    <fieldset disabled={disabled} className={cn(COLUMNS, "items-center py-1.5 max-sm:gap-y-1 short:py-[3px]")}>
      <legend className="sr-only">{`${label}, 0 to ${MAX_PER_CRITERION}. ${hint}`}</legend>
      <div aria-hidden title={hint} className="min-w-0">
        <p className="leading-tight">{label}</p>
        <p className="mt-0.5 text-xs leading-snug text-pretty text-ink-3 tight:hidden">{hint}</p>
      </div>

      <div className="flex h-9 touch-manipulation items-end select-none max-sm:order-last max-sm:col-span-2 short:h-8" onPointerLeave={() => setHovered(null)}>
        {VALUES.map((n) => (
          <label
            key={n}
            title={`${n}, ${WORDS[n].toLowerCase()}`}
            onPointerDown={(e) => e.pointerType === "mouse" && e.button === 0 && !disabled && onChange(n)}
            onPointerEnter={(e) => {
              if (e.pointerType !== "mouse" || disabled) return;
              setHovered(n);
              if (e.buttons === 1) onChange(n);
            }}
            className={cn("flex h-full items-end px-0.5", !disabled && "cursor-pointer", STEP)}
          >
            <input
              type="radio"
              name={name}
              value={n}
              checked={value === n}
              onChange={() => onChange(n)}
              aria-label={`${n} out of ${MAX_PER_CRITERION}, ${WORDS[n].toLowerCase()}`}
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
              style={{ height: `${15 + n * 17}%`, "--i": hovered === null ? n : 0 } as React.CSSProperties}
            />
          </label>
        ))}
      </div>

      <div aria-hidden className="text-right">
        {/* One fixed height, so the bars don't move under the pointer when the first score is picked. */}
        <p className="flex h-4.5 justify-end text-lg leading-none text-ink-3">
          {shown === null ? "-" : <RollingNumber value={shown} className="leading-none text-ink" />}
        </p>
        <p className="mt-1 text-xs leading-none text-ink-3">{shown === null ? "Not set" : WORDS[shown]}</p>
      </div>
    </fieldset>
  );
}
