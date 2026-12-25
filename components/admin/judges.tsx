"use client";

import { Eye, PencilSimple, Plus, Trash } from "@phosphor-icons/react";
import { motion } from "motion/react";
import Link from "next/link";
import { useState } from "react";
import type { Act } from "@/components/admin/portal";
import { Dialog } from "@/components/dialog";
import { Alert, Blocks, Button, buttonClass, fieldClass, plural } from "@/components/ui";
import { cn } from "@/lib/cn";
import { MAX_JUDGES, MIN_JUDGES, THEME_LABELS, THEMES, type Board, type Group, type Person, type Theme } from "@/lib/types";
import { buildGroups, buildLoads, type GroupLoad, type JudgeLoad } from "@/lib/views";

interface PersonFields {
  id: string | null;
  name: string;
  email: string;
  groupId: string | null;
  isAdmin: boolean;
}

type Open =
  | { kind: "person"; person: PersonFields }
  | { kind: "group"; group: Group | null }
  | { kind: "removePerson"; load: JudgeLoad }
  | { kind: "deleteGroup"; group: Group }
  | null;

const newPerson = (groupId: string | null): PersonFields => ({ id: null, name: "", email: "", groupId, isAdmin: false });

/** Groups, the people in them, and who may open which portal. */
export function Judges({ board, act, me }: { board: Board; act: Act; me: Person }) {
  const [open, setOpen] = useState<Open>(null);
  const [error, setError] = useState<string | null>(null);

  const loads = buildLoads(board);
  const loose = loads.filter((l) => l.judge.isActive && !l.judge.groupId);
  const removed = loads.filter((l) => !l.judge.isActive);
  const close = () => setOpen(null);
  const run: Act = async (action) => {
    const failure = await act(action);
    setError(failure);
    return failure;
  };
  const row = (load: JudgeLoad) => <PersonRow key={load.judge.id} load={load} board={board} act={run} me={me} onOpen={setOpen} />;

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-[22px] leading-tight font-medium">Judges</h1>
          <p className="mt-1.5 text-pretty text-ink-2">
            Everyone in a group scores all of its teams. They sign in with the Google email you add here.
          </p>
        </div>
        <div className="flex gap-2">
          <Button onClick={() => setOpen({ kind: "group", group: null })}>Add group</Button>
          <Button variant="primary" onClick={() => setOpen({ kind: "person", person: newPerson(null) })}>
            <Plus size={14} weight="bold" aria-hidden />
            Add person
          </Button>
        </div>
      </div>
      {error && <Alert className="mt-6">{error}</Alert>}

      <div className="mt-9 space-y-11">
        {buildGroups(board).map((load) => (
          <section key={load.group.id} aria-label={load.group.name}>
            <GroupHeader load={load} onOpen={setOpen} />
            {load.judges.length === 0 ? <p className="py-4 text-ink-2">Nobody yet. Add 3 or 4 judges, and they get this group&apos;s teams.</p> : <ul>{load.judges.map(row)}</ul>}
          </section>
        ))}

        {loose.length > 0 && (
          <section aria-labelledby="loose">
            <h2 id="loose" className="border-b border-line pb-3 text-lg font-medium">Not in a group</h2>
            <ul>{loose.map(row)}</ul>
          </section>
        )}

        <section aria-labelledby="organizers">
          <h2 id="organizers" className="border-b border-line pb-3 text-lg font-medium">Main site organizers</h2>
          <p className="mt-3 text-[13px] text-ink-2">They can always open this admin portal. Change this list on hack.ieeenirma.org.</p>
          <ul className="mt-2 grid gap-x-10 sm:grid-cols-2 xl:grid-cols-3">
            {board.organizers.map(({ email, name }) => (
              <li key={email} className="min-w-0 py-1.5">
                <span className="block truncate">{name ?? email}</span>
                {name && <span className="block truncate text-[13px] text-ink-3">{email}</span>}
              </li>
            ))}
          </ul>
        </section>

        {removed.length > 0 && (
          <section aria-labelledby="removed">
            <h2 id="removed" className="border-b border-line pb-3 text-lg font-medium">Removed</h2>
            <ul className="pt-1">
              {removed.map(({ judge, scored }) => (
                <li key={judge.id} className="flex items-center gap-4 py-1.5">
                  <span className="min-w-0 flex-1 truncate text-ink-2">{judge.name}</span>
                  <span className="text-[13px] text-ink-2">{plural(scored, "score")} still counted</span>
                  <Button
                    variant="quiet"
                    className="-mr-3"
                    aria-label={`Bring back ${judge.name}`}
                    onClick={() => void run({ type: "setJudgeActive", judgeId: judge.id, active: true })}
                  >
                    Bring back
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      {open?.kind === "person" && (
        <PersonDialog board={board} act={act} person={open.person} title={open.person.id ? `Edit ${open.person.name}` : "Add a person"} onClose={close} />
      )}
      {open?.kind === "group" && <GroupDialog group={open.group} act={act} onClose={close} />}
      {open?.kind === "deleteGroup" && (
        <Confirm
          title={`Delete the ${open.group.name} group?`}
          action="Delete group"
          onConfirm={() => act({ type: "deleteGroup", groupId: open.group.id })}
          onClose={close}
        >
          Its judges stay in the list, without a group.
        </Confirm>
      )}
      {open?.kind === "removePerson" && (
        <Confirm
          title={`Remove ${open.load.judge.name}?`}
          action="Remove person"
          onConfirm={() => act({ type: "setJudgeActive", judgeId: open.load.judge.id, active: false })}
          onClose={close}
        >
          They can&apos;t sign in any more.{" "}
          {open.load.scored > 0
            ? "Scores they already gave still count, and you can bring them back later."
            : "They haven't scored anyone, so nothing is lost."}
        </Confirm>
      )}
    </>
  );
}

function GroupHeader({ load: { group, judges, teams }, onOpen }: { load: GroupLoad; onOpen: (open: Open) => void }) {
  const count = judges.length;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line pb-2">
      <h2 className="text-lg font-medium">{group.name}</h2>
      <p className="text-[13px] text-ink-2 tabular-nums">
        {plural(teams.length, "team")}, <span className={cn(count < MIN_JUDGES && "text-alert")}>{plural(count, "judge")}</span>
        <span className="text-ink-3">{group.theme ? `, takes ${THEME_LABELS[group.theme]}` : ", takes any theme"}</span>
      </p>
      <div className="-mr-2.5 ml-auto flex">
        {count < MAX_JUDGES && (
          <Button variant="quiet" className="px-2.5" aria-label={`Add a judge to ${group.name}`} onClick={() => onOpen({ kind: "person", person: newPerson(group.id) })}>
            <Plus size={14} aria-hidden />
            Add judge
          </Button>
        )}
        <IconButton label={`Edit the ${group.name} group`} onClick={() => onOpen({ kind: "group", group })}><PencilSimple size={16} /></IconButton>
        <IconButton
          label={teams.length > 0 ? "Give its teams to another group before deleting it" : `Delete the ${group.name} group`}
          disabled={teams.length > 0}
          onClick={() => onOpen({ kind: "deleteGroup", group })}
        >
          <Trash size={16} />
        </IconButton>
      </div>
    </div>
  );
}

const IconButton = ({ label, ...props }: { label: string } & React.ComponentProps<"button">) => (
  <Button variant="quiet" className="w-9 px-0" aria-label={label} title={label} {...props} />
);

/** Group and role change right in the row. Moving someone slides the row to its new group. */
function PersonRow({ load, board, act, me, onOpen }: { load: JudgeLoad; board: Board; act: Act; me: Person; onOpen: (open: Open) => void }) {
  const { judge, teams, scored } = load;
  const [busy, setBusy] = useState(false);
  const person: PersonFields = { id: judge.id, name: judge.name, email: judge.email ?? "", groupId: judge.groupId, isAdmin: judge.isAdmin };

  async function change(fields: Partial<PersonFields>) {
    setBusy(true);
    const { id, ...rest } = { ...person, ...fields };
    await act({ type: "savePerson", judgeId: id, ...rest });
    setBusy(false);
  }

  return (
    <motion.li
      layout="position"
      layoutId={`person-${judge.id}`}
      className="grid grid-cols-2 items-center gap-x-6 gap-y-1.5 py-2.5 max-lg:gap-x-2 max-lg:border-b max-lg:border-line max-lg:py-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_11rem_7rem_auto]"
    >
      <div className="min-w-0 max-lg:col-span-2">
        <p className="truncate">
          {judge.name}
          {judge.email === me.email && <span className="text-ink-3"> (you)</span>}
        </p>
        {judge.email ? (
          <p className="truncate text-[13px] text-ink-3">{judge.email}</p>
        ) : (
          <button type="button" className="text-[13px] text-alert underline-offset-4 hover:underline" onClick={() => onOpen({ kind: "person", person })}>
            Add an email so they can sign in
          </button>
        )}
      </div>
      <div className="flex items-center gap-3">
        <Blocks items={teams.map((t) => ({ id: t.teamId, label: t.teamName, done: t.scored }))} />
        <span className="text-[13px] whitespace-nowrap text-ink-2 tabular-nums">
          {teams.length === 0 ? "No teams" : `${scored} of ${teams.length} scored`}
        </span>
      </div>
      <GroupSelect board={board} personId={judge.id} aria-label={`Group of ${judge.name}`} value={judge.groupId ?? ""} disabled={busy} onChange={(e) => void change({ groupId: e.target.value || null })} className="w-full px-2 max-lg:order-1" />
      <select
        aria-label={`Role of ${judge.name}`}
        value={judge.isAdmin ? "admin" : "judge"}
        disabled={busy}
        onChange={(e) => void change({ isAdmin: e.target.value === "admin" })}
        className={cn(fieldClass, "w-full px-2 max-lg:order-1")}
      >
        <option value="judge">Judge</option>
        <option value="admin">Admin</option>
      </select>
      <div className="-mr-2.5 flex justify-end">
        <Link href={`/judge/${judge.id}`} prefetch={false} aria-label={`See ${judge.name}'s panel`} title={`See ${judge.name}'s panel`} className={buttonClass("quiet", "w-9 px-0")}>
          <Eye size={16} />
        </Link>
        <IconButton label={`Edit ${judge.name}`} onClick={() => onOpen({ kind: "person", person })}><PencilSimple size={16} /></IconButton>
        <IconButton label={`Remove ${judge.name}`} onClick={() => onOpen({ kind: "removePerson", load })}><Trash size={16} /></IconButton>
      </div>
    </motion.li>
  );
}

/** Every group with its size. Full ones can't be picked, except by someone already in it. */
function GroupSelect({ board, personId, className, ...props }: { board: Board; personId: string | null } & React.ComponentProps<"select">) {
  return (
    <select className={cn(fieldClass, className)} {...props}>
      <option value="">No group</option>
      {board.groups.map((g) => {
        const members = board.judges.filter((j) => j.isActive && j.groupId === g.id);
        const full = members.length >= MAX_JUDGES && !members.some((j) => j.id === personId);
        return (
          <option key={g.id} value={g.id} disabled={full}>
            {g.name}{full ? " (full)" : ""}
          </option>
        );
      })}
    </select>
  );
}

/** Label above, help below, and the form handles sending, errors and closing. */
function FormDialog({
  title,
  submit,
  onSubmit,
  onClose,
  children,
}: {
  title: string;
  submit: string;
  onSubmit: (form: FormData) => Promise<string | null>;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <Dialog title={title} onClose={onClose}>
      <form
        className="mt-5 space-y-4"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          const failure = await onSubmit(new FormData(event.currentTarget));
          setBusy(false);
          if (failure) setError(failure);
          else onClose();
        }}
      >
        {children}
        {error && <p role="alert" className="text-alert">{error}</p>}
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="quiet" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={busy}>{busy ? "Saving" : submit}</Button>
        </div>
      </form>
    </Dialog>
  );
}

const Field = ({ label, help, children }: { label: string; help?: string; children: React.ReactNode }) => (
  <div>
    <label className="block text-[13px] text-ink-2">
      {label}
      <span className="mt-1.5 block text-sm">{children}</span>
    </label>
    {help && <p className="mt-1.5 text-[13px] text-ink-3">{help}</p>}
  </div>
);

export function PersonDialog({ board, act, person, title, onClose }: { board: Board; act: Act; person: PersonFields; title: string; onClose: () => void }) {
  return (
    <FormDialog
      title={title}
      submit={person.id ? "Save changes" : "Add person"}
      onClose={onClose}
      onSubmit={(form) =>
        act({
          type: "savePerson",
          judgeId: person.id,
          name: String(form.get("name")),
          email: String(form.get("email")).trim(),
          groupId: String(form.get("group")) || null,
          isAdmin: form.get("role") === "admin",
        })
      }
    >
      <Field label="Name">
        <input name="name" defaultValue={person.name} required minLength={2} maxLength={80} autoComplete="off" className={cn(fieldClass, "h-10 w-full")} />
      </Field>
      <Field label="Google email" help="They sign in with this account. You can add it later.">
        <input name="email" type="email" defaultValue={person.email} data-focus={(person.name && !person.email) || undefined} autoComplete="off" className={cn(fieldClass, "h-10 w-full")} />
      </Field>
      <Field label="Group" help="They score every team in the group.">
        <GroupSelect board={board} personId={person.id} name="group" defaultValue={person.groupId ?? ""} className="h-10 w-full" />
      </Field>
      <Field label="Role" help="Admins can open this portal. They also judge when they are in a group.">
        <select name="role" defaultValue={person.isAdmin ? "admin" : "judge"} className={cn(fieldClass, "h-10 w-full")}>
          <option value="judge">Judge</option>
          <option value="admin">Admin</option>
        </select>
      </Field>
    </FormDialog>
  );
}

function GroupDialog({ group, act, onClose }: { group: Group | null; act: Act; onClose: () => void }) {
  return (
    <FormDialog
      title={group ? `Edit ${group.name}` : "Add a group"}
      submit={group ? "Save changes" : "Add group"}
      onClose={onClose}
      onSubmit={(form) =>
        act({
          type: "saveGroup",
          groupId: group?.id ?? null,
          name: String(form.get("name")),
          theme: (String(form.get("theme")) || null) as Theme | null,
        })
      }
    >
      <Field label="Name">
        <input name="name" defaultValue={group?.name} required minLength={2} maxLength={60} autoComplete="off" className={cn(fieldClass, "h-10 w-full")} />
      </Field>
      <Field label="New teams it takes" help="Teams that already have a group stay where they are.">
        <select name="theme" defaultValue={group?.theme ?? ""} className={cn(fieldClass, "h-10 w-full")}>
          {THEMES.map((t) => <option key={t} value={t}>{THEME_LABELS[t]}</option>)}
          <option value="">Any theme without its own group</option>
        </select>
      </Field>
    </FormDialog>
  );
}

function Confirm({
  title,
  action,
  onConfirm,
  onClose,
  children,
}: {
  title: string;
  action: string;
  onConfirm: () => Promise<string | null>;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <FormDialog title={title} submit={action} onSubmit={onConfirm} onClose={onClose}>
      <p className="-mt-3 text-ink-2">{children}</p>
    </FormDialog>
  );
}
