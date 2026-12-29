"use client";

import { ArrowRight, Check } from "@phosphor-icons/react";
import { useMemo, useState } from "react";
import { ScaleNumbers, ScoreScale } from "@/components/judge/score-scale";
import { Button, fieldClass, RollingNumber } from "@/components/ui";
import { readLocal, useLocalValue } from "@/hooks/use-local-value";
import { cn } from "@/lib/cn";
import { CRITERIA, MAX_PER_CRITERION, MAX_REVIEW, MAX_TOTAL, MIN_REVIEW, type CriterionKey, type Score, type ScoreValues } from "@/lib/types";
import type { JudgeTeam } from "@/lib/views";

type Draft = Partial<Record<CriterionKey, number>> & { review?: string };

function parseDraft(raw: string | null): Draft {
  try {
    const parsed = JSON.parse(raw ?? "{}") as Record<string, unknown>;
    const scores = Object.fromEntries(
      CRITERIA.flatMap(({ key }) => {
        const value = parsed[key];
        return Number.isInteger(value) && (value as number) >= 0 && (value as number) <= MAX_PER_CRITERION ? [[key, value]] : [];
      })
    );
    return typeof parsed.review === "string" ? { ...scores, review: parsed.review } : scores;
  } catch {
    return {};
  }
}

const savedValues = (score: Score | null): Draft =>
  score ? { ...Object.fromEntries(CRITERIA.map(({ key }) => [key, score[key]])), review: score.review ?? "" } : {};

const hasAllCriteria = (values: Draft): values is ScoreValues & { review?: string } =>
  CRITERIA.every(({ key }) => values[key] !== undefined);

export function ScorePanel({
  judgeId,
  team,
  next,
  readOnly,
  practice,
  onSave,
  onOpen,
  onHome,
}: {
  judgeId: string;
  team: JudgeTeam;
  next: JudgeTeam | null;
  readOnly: boolean;
  /** The example project: nothing is sent, and the panel says so. */
  practice: boolean;
  onSave: (teamId: string, scores: ScoreValues, review: string) => Promise<string | null>;
  onOpen: (teamId: string) => void;
  onHome: () => void;
}) {
  // Every pick and word is kept in this browser until it is saved, so a refresh loses nothing.
  const draftKey = `judging:draft:v2:${judgeId}:${team.teamId}`;
  const [rawDraft, setDraft] = useLocalValue(draftKey);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const saved = useMemo(() => savedValues(team.score), [team.score]);
  const draft = useMemo(() => (readOnly ? {} : parseDraft(rawDraft)), [rawDraft, readOnly]);
  const values = useMemo(() => ({ ...saved, ...draft }), [saved, draft]);
  const review = values.review ?? "";
  const trimmedReview = review.trim();

  const left = CRITERIA.filter(({ key }) => values[key] === undefined).length;
  const reviewLeft = Math.max(0, MIN_REVIEW - trimmedReview.length);
  const changed = CRITERIA.some(({ key }) => values[key] !== saved[key]) || trimmedReview !== (saved.review ?? "");
  const total = CRITERIA.reduce((sum, { key }) => sum + (values[key] ?? 0), 0);
  const settled = Boolean(team.score) && !changed && reviewLeft === 0;

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!hasAllCriteria(values) || reviewLeft > 0 || saving) return;
    setSaving(true);
    setError(null);
    const failure = await onSave(team.teamId, values, trimmedReview);
    setSaving(false);
    if (failure) setError(failure);
    // Whatever was typed while this was saving stays, as the next change to save.
    else if (readLocal(draftKey) === rawDraft) setDraft(null);
  }

  const status =
    error ??
    (readOnly
      ? team.score ? "Saved" : "Not scored yet"
      : saving
        ? "Saving"
        : settled
          ? practice ? "Practice only, nothing was sent" : "Saved"
          : left > 0
            ? `${left} left`
            : reviewLeft > 0
              ? trimmedReview ? `${reviewLeft} more characters in the review` : "Write a review to save"
              : "Ready to save");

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

      {/* One line until there is something in it, then as tall as the text: the submission above keeps its room. */}
      <label className="mt-2 flex items-start gap-x-4 border-t border-line pt-2.5 short:mt-1 short:pt-2">
        <span className="pt-1.5">
          Review {!readOnly && <span className="text-alert" aria-hidden>*</span>}
        </span>
        <textarea
          name="review"
          required
          rows={2}
          maxLength={MAX_REVIEW}
          readOnly={readOnly}
          value={review}
          placeholder={readOnly ? "No review" : "What works, and what doesn't"}
          onChange={(e) => {
            setError(null);
            setDraft(JSON.stringify({ ...parseDraft(rawDraft), review: e.target.value }));
          }}
          className={cn(fieldClass, "field-sizing-content h-auto max-h-32 min-h-9 min-w-0 flex-1 resize-none py-2 text-sm leading-snug")}
        />
      </label>

      <div className="mt-2 flex min-h-9 flex-wrap items-center gap-x-4 gap-y-2">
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
        ) : settled ? (
          <Button key="home" variant="primary" onClick={onHome} className="animate-rise">All teams</Button>
        ) : (
          <Button key="save" type="submit" variant="primary" disabled={left > 0 || reviewLeft > 0 || saving}>
            {saving ? "Saving" : team.score ? "Update scores" : "Save scores"}
          </Button>
        )}
      </div>
    </form>
  );
}
