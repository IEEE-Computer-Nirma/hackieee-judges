"use client";

import { Plus } from "@phosphor-icons/react";
import { useState } from "react";
import type { Act } from "@/components/admin/portal";
import { plural } from "@/components/admin/overview";
import { Dialog } from "@/components/dialog";
import { Button } from "@/components/ui";
import { THEME_LABELS, THEMES, type Board, type Judge, type Theme } from "@/lib/types";
import { buildLoads, type JudgeLoad } from "@/lib/views";

type Open = { kind: "edit"; judge: Judge | null; theme: Theme } | { kind: "remove"; load: JudgeLoad } | null;

/** The panel: add, rename, move between themes, remove and bring back. */
export function Judges({ board, act }: { board: Board; act: Act }) {
  const [open, setOpen] = useState<Open>(null);
  const [error, setError] = useState<string | null>(null);
  const loads = buildLoads(board);
  const removed = loads.filter((l) => !l.judge.isActive);

  return (
    <div className="max-w-4xl">
      <h1 className="sr-only">Judges</h1>
      {error && <p role="alert" className="mb-6 rounded-md bg-alert-dim px-4 py-3 text-alert">{error}</p>}
      <div className="space-y-10">
        {THEMES.map((theme) => {
          const panel = loads.filter((l) => l.judge.isActive && l.judge.theme === theme);
          return (
            <section key={theme} aria-labelledby={`panel-${theme}`}>
              <div className="flex items-center justify-between gap-4 border-b border-line pb-2">
                <h2 id={`panel-${theme}`} className="text-lg font-medium">{THEME_LABELS[theme]}</h2>
                <Button variant="quiet" className="-mr-3" onClick={() => setOpen({ kind: "edit", judge: null, theme })}>
                  <Plus size={14} aria-hidden />
                  Add judge
                </Button>
              </div>
              {panel.length === 0 ? (
                <p className="py-4 text-ink-2">Nobody judges this theme yet, so its teams have no judge.</p>
              ) : (
                <ul className="pt-1">
                  {panel.map((load) => (
                    <li key={load.judge.id} className="flex flex-wrap items-center gap-x-4 rounded-md py-1.5 animate-rise">
                      <span className="min-w-0 flex-1 truncate text-[15px]">{load.judge.name}</span>
                      <span className="text-[13px] text-ink-2 tabular-nums">{plural(load.teams.length, "team")}, {load.scored} scored</span>
                      <span className="flex">
                        <Button variant="quiet" aria-label={`Edit ${load.judge.name}`} onClick={() => setOpen({ kind: "edit", judge: load.judge, theme })}>Edit</Button>
                        <Button variant="quiet" className="-mr-3" aria-label={`Remove ${load.judge.name}`} onClick={() => setOpen({ kind: "remove", load })}>Remove</Button>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}

        {removed.length > 0 && (
          <section aria-labelledby="removed">
            <h2 id="removed" className="border-b border-line pb-2 text-lg font-medium">Removed</h2>
            <ul className="pt-1">
              {removed.map(({ judge, scored }) => (
                <li key={judge.id} className="flex items-center gap-4 py-1.5">
                  <span className="min-w-0 flex-1 truncate text-[15px] text-ink-2">{judge.name}</span>
                  <span className="text-[13px] text-ink-2">{plural(scored, "score")} still counted</span>
                  <Button
                    variant="quiet"
                    className="-mr-3"
                    aria-label={`Bring back ${judge.name}`}
                    onClick={async () => setError(await act({ type: "setJudgeActive", judgeId: judge.id, active: true }))}
                  >
                    Bring back
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      {open?.kind === "edit" && <EditJudge judge={open.judge} theme={open.theme} act={act} onClose={() => setOpen(null)} />}
      {open?.kind === "remove" && <RemoveJudge load={open.load} act={act} onClose={() => setOpen(null)} />}
    </div>
  );
}

function EditJudge({ judge, theme, act, onClose }: { judge: Judge | null; theme: Theme; act: Act; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const fields = { name: String(form.get("name")), theme: String(form.get("theme")) as Theme };
    setBusy(true);
    const failure = await act(judge ? { type: "editJudge", judgeId: judge.id, ...fields } : { type: "addJudge", ...fields });
    setBusy(false);
    if (failure) setError(failure);
    else onClose();
  }

  const field = "mt-1.5 h-10 w-full rounded-md border border-control bg-ground px-3 transition-colors hover:border-ink-3";
  return (
    <Dialog title={judge ? `Edit ${judge.name}` : "Add a judge"} onClose={onClose}>
      <form onSubmit={submit} className="mt-5">
        <label htmlFor="judge-name" className="block text-[13px] text-ink-2">Name</label>
        <input
          id="judge-name"
          name="name"
          defaultValue={judge?.name}
          required
          minLength={2}
          maxLength={80}
          autoFocus
          autoComplete="off"
          aria-describedby={error ? "judge-error" : undefined}
          className={field}
        />
        <label htmlFor="judge-theme" className="mt-4 block text-[13px] text-ink-2">Theme</label>
        <select id="judge-theme" name="theme" defaultValue={theme} className={field}>
          {THEMES.map((t) => <option key={t} value={t}>{THEME_LABELS[t]}</option>)}
        </select>
        {error && <p id="judge-error" role="alert" className="mt-3 text-alert">{error}</p>}
        {!judge && <p className="mt-3 text-[13px] text-ink-2">New teams go to them first. To share out current teams, use Even out teams.</p>}
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="quiet" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={busy}>{busy ? "Saving" : judge ? "Save changes" : "Add judge"}</Button>
        </div>
      </form>
    </Dialog>
  );
}

function RemoveJudge({ load, act, onClose }: { load: JudgeLoad; act: Act; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const waiting = load.teams.length - load.scored;

  async function remove() {
    setBusy(true);
    const failure = await act({ type: "setJudgeActive", judgeId: load.judge.id, active: false });
    setBusy(false);
    if (failure) setError(failure);
    else onClose();
  }

  return (
    <Dialog title={`Remove ${load.judge.name}?`} onClose={onClose}>
      <p className="mt-2 text-ink-2">
        {waiting > 0 && `${plural(waiting, "unscored team")} will go to the other judges in the theme. `}
        {load.scored > 0 ? "Scores they already gave still count, and you can bring them back later." : "They haven't scored anyone, so nothing is lost."}
      </p>
      {error && <p role="alert" className="mt-3 text-alert">{error}</p>}
      <div className="mt-6 flex justify-end gap-2">
        <Button variant="quiet" onClick={onClose}>Cancel</Button>
        <Button variant="primary" disabled={busy} onClick={remove}>{busy ? "Removing" : "Remove judge"}</Button>
      </div>
    </Dialog>
  );
}
