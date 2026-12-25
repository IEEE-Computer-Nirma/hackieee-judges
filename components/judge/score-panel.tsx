"use client";

import { ArrowRight, Check } from "@phosphor-icons/react";
import { useMemo, useState } from "react";
import { ScaleNumbers, ScoreScale } from "@/components/judge/score-scale";
import { Button, RollingNumber } from "@/components/ui";
import { useLocalValue } from "@/hooks/use-local-value";
import { CRITERIA, MAX_PER_CRITERION, MAX_TOTAL, type CriterionKey, type Score, type ScoreValues } from "@/lib/types";
import type { JudgeTeam } from "@/lib/views";

type Draft = Partial<Record<CriterionKey, number>>;

function parseDraft(raw: string | null): Draft {
  try {
    const parsed = JSON.parse(raw ?? "{}") as Record<string, unknown>;
    return Object.fromEntries(
      CRITERIA.flatMap(({ key }) => {
        const value = parsed[key];
        return Number.isInteger(value) && (value as number) >= 0 && (value as number) <= MAX_PER_CRITERION ? [[key, value]] : [];
      })
    );
  } catch {
    return {};
  }
}

const savedValues = (score: Score | null): Draft =>
  score ? Object.fromEntries(CRITERIA.map(({ key }) => [key, score[key]])) : {};

const isComplete = (values: Draft): values is ScoreValues => CRITERIA.every(({ key }) => values[key] !== undefined);

export function ScorePanel({
  judgeId,
  team,
  next,
  readOnly,
  onSave,
  onOpen,
}: {
  judgeId: string;
  team: JudgeTeam;
  next: JudgeTeam | null;
  readOnly: boolean;
  onSave: (teamId: string, scores: ScoreValues) => Promise<string | null>;
  onOpen: (teamId: string) => void;
}) {
  // Every pick is kept in this browser until it is saved, so a refresh loses nothing.
  const [rawDraft, setDraft] = useLocalValue(`judging:draft:v2:${judgeId}:${team.teamId}`);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const saved = useMemo(() => savedValues(team.score), [team.score]);
  const values = useMemo(() => ({ ...saved, ...(readOnly ? {} : parseDraft(rawDraft)) }), [saved, rawDraft, readOnly]);

  const left = CRITERIA.filter(({ key }) => values[key] === undefined).length;
  const changed = CRITERIA.some(({ key }) => values[key] !== saved[key]);
  const total = CRITERIA.reduce((sum, { key }) => sum + (values[key] ?? 0), 0);
  const settled = Boolean(team.score) && !changed;

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!isComplete(values) || saving) return;
    setSaving(true);
    setError(null);
    const failure = await onSave(team.teamId, values);
    setSaving(false);
    if (failure) setError(failure);
    else setDraft(null);
  }

  const status =
    error ??
    (readOnly
      ? team.score ? "Saved scores" : "Not scored yet"
      : saving
      ? "Saving your scores"
      : settled
        ? next
          ? "Scores saved. You can still change them."
          : "Scores saved. That was your last team, thank you."
        : left === CRITERIA.length
          ? "Pick a score for each of the five."
          : left > 0
            ? `${left} left. Your picks are kept on this device.`
            : team.score
              ? "You changed saved scores. Save to update them."
              : "All five set. Save to send them in.");

  return (
    <form onSubmit={save} aria-label={`Scores for ${team.teamName}`} className="shrink-0 border-t border-line bg-panel px-5 pt-2.5 pb-4 short:pt-1.5 short:pb-3">
      <ScaleNumbers />
      {CRITERIA.map(({ key, label, hint }) => (
        <ScoreScale
          key={key}
          name={`${team.teamId}-${key}`}
          label={label}
          hint={hint}
          value={values[key] ?? null}
          disabled={readOnly}
          onChange={(value) => {
            setError(null);
            setDraft(JSON.stringify({ ...parseDraft(rawDraft), [key]: value }));
          }}
        />
      ))}

      <div className="mt-2 flex min-h-11 flex-wrap items-center gap-x-4 gap-y-2 border-t border-line pt-3 short:mt-1 short:pt-2">
        <p className="flex items-baseline gap-1">
          <span className="sr-only">Total</span>
          <RollingNumber value={total} className="text-[26px] font-medium" />
          <span className="text-ink-3">/{MAX_TOTAL}</span>
        </p>
        <p role="status" className={`min-w-0 flex-1 text-[13px] ${error ? "text-alert" : "text-ink-2"}`}>
          {settled && !readOnly && <Check size={14} weight="bold" aria-hidden className="mr-1.5 inline animate-check text-sand" />}
          {status}
        </p>
        {readOnly ? null : settled && next ? (
          <Button key="next" variant="primary" onClick={() => onOpen(next.teamId)} className="group animate-rise">
            Next team
            <ArrowRight size={16} aria-hidden className="transition-transform duration-200 ease-out group-hover:translate-x-0.5" />
          </Button>
        ) : (
          <Button key="save" type="submit" variant="primary" disabled={left > 0 || saving || settled}>
            {saving ? "Saving" : settled ? "Saved" : team.score ? "Update scores" : "Save scores"}
          </Button>
        )}
      </div>
    </form>
  );
}
