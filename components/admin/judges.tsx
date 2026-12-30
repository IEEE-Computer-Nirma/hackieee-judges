"use client";

import { Eye, PencilSimple, Plus, Trash } from "@phosphor-icons/react";
import { useState } from "react";
import { PortalLink } from "@/components/account";
import type { Act } from "@/components/admin/portal";
import { Dialog } from "@/components/dialog";
import { Alert, Button, buttonClass, fieldClass, plural } from "@/components/ui";
import { useRemote } from "@/hooks/use-remote";
import { cn } from "@/lib/cn";
import type { Board, Person } from "@/lib/types";
import { buildLoads, type JudgeLoad } from "@/lib/views";

interface PersonFields {
  id: string | null;
  name: string;
  email: string;
  isAdmin: boolean;
  passwordSetAt: number | null;
}

type Open = { kind: "person"; person: PersonFields } | { kind: "remove"; load: JudgeLoad } | null;

export const NEW_PERSON: PersonFields = { id: null, name: "", email: "", isAdmin: false, passwordSetAt: null };

/** Loads the password an admin gave this person. A new one has another address, so it is never an old copy. */
const usePassword = ({ id, passwordSetAt }: Pick<PersonFields, "id" | "passwordSetAt">, wanted = true) =>
  useRemote<{ password: string | null }>(wanted && id && passwordSetAt ? `/api/admin/password/${id}?v=${passwordSetAt}` : null);

/** Who can sign in, and which portal they open. */
export function Judges({ board, act, me }: { board: Board; act: Act; me: Person }) {
  const [open, setOpen] = useState<Open>(null);
  const [error, setError] = useState<string | null>(null);

  const loads = buildLoads(board);
  const active = loads.filter((l) => l.judge.isActive);
  const removed = loads.filter((l) => !l.judge.isActive);
  const close = () => setOpen(null);
  const run: Act = async (action) => {
    const failure = await act(action);
    setError(failure);
    return failure;
  };

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <h1 className="text-[22px] leading-tight font-medium">Judges</h1>
        <Button variant="primary" onClick={() => setOpen({ kind: "person", person: NEW_PERSON })}>
          <Plus size={14} weight="bold" aria-hidden />
          Add judge
        </Button>
      </div>
      {error && <Alert className="mt-6">{error}</Alert>}

      <div className="mt-5 space-y-10">
        {active.length === 0 ? (
          <p className="border-t border-line pt-4 text-ink-2">Nobody yet. Add the first judge with their name and email.</p>
        ) : (
          <div className="@container -mx-3">
            <div aria-hidden className={cn("hidden gap-x-4 px-3 py-1.5 text-[13px] text-ink-3 @4xl:grid", COLUMNS)}>
              <span>Name</span>
              <span>Email</span>
              <span>Password</span>
              <span>Teams</span>
              <span className="pl-3">Role</span>
            </div>
            <ul className="divide-y divide-line border-y border-line">
              {active.map((load) => <PersonRow key={load.judge.id} load={load} act={run} me={me} onOpen={setOpen} />)}
            </ul>
          </div>
        )}

        <section aria-labelledby="organizers">
          <h2 id="organizers" className="border-b border-line pb-3 text-lg font-medium">Main site organizers</h2>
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
        <PersonDialog act={act} person={open.person} title={open.person.id ? `Edit ${open.person.name}` : "Add a judge"} onClose={close} />
      )}
      {open?.kind === "remove" && (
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

const COLUMNS = "@4xl:grid-cols-[minmax(0,4fr)_minmax(0,5fr)_12rem_7rem_6.5rem_6.75rem]";

const IconButton = ({ label, ...props }: { label: string } & React.ComponentProps<"button">) => (
  <Button variant="quiet" className="w-9 px-0" aria-label={label} title={label} {...props} />
);

function PersonRow({ load, act, me, onOpen }: { load: JudgeLoad; act: Act; me: Person; onOpen: (open: Open) => void }) {
  const { judge } = load;
  const [busy, setBusy] = useState(false);
  const person: PersonFields = { id: judge.id, name: judge.name, email: judge.email ?? "", isAdmin: judge.isAdmin, passwordSetAt: judge.passwordSetAt };

  async function setRole(isAdmin: boolean) {
    setBusy(true);
    await act({ type: "savePerson", judgeId: judge.id, name: person.name, email: person.email, isAdmin, password: "" });
    setBusy(false);
  }

  return (
    <li className={cn("grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 px-3 py-1.5 text-[13px] text-ink-2 transition-colors hover:bg-panel", COLUMNS)}>
      <p className="truncate text-sm text-ink @max-3xl:col-span-2">
        {judge.name}
        {judge.email === me.email && <span className="text-ink-3"> (you)</span>}
      </p>
      {judge.email ? (
        <p className="truncate @max-3xl:col-span-2" title={judge.email}>{judge.email}</p>
      ) : (
        <button type="button" className="text-left text-alert underline-offset-4 hover:underline @max-3xl:col-span-2" onClick={() => onOpen({ kind: "person", person })}>
          Add an email so they can sign in
        </button>
      )}
      {judge.email && judge.passwordSetAt ? <Password person={person} /> : <p>{judge.email ? "None, Google only" : "Can't sign in yet"}</p>}
      <p className="tabular-nums">{load.teams.length === 0 ? "No teams" : `${load.scored} of ${load.teams.length} scored`}</p>
      <select
        aria-label={`Role of ${judge.name}`}
        value={judge.isAdmin ? "admin" : "judge"}
        disabled={busy}
        onChange={(e) => void setRole(e.target.value === "admin")}
        className={cn(fieldClass, "w-26 @max-3xl:-ml-3 border-transparent bg-transparent px-2 text-sm hover:border-control")}
      >
        <option value="judge">Judge</option>
        <option value="admin">Admin</option>
      </select>
      <div className="-mr-2.5 flex justify-end">
        <PortalLink href={`/judge/${judge.id}`} aria-label={`See ${judge.name}'s panel`} title={`See ${judge.name}'s panel`} className={buttonClass("quiet", "w-9 px-0")}>
          <Eye size={16} />
        </PortalLink>
        <IconButton label={`Edit ${judge.name}`} onClick={() => onOpen({ kind: "person", person })}><PencilSimple size={16} /></IconButton>
        <IconButton label={`Remove ${judge.name}`} onClick={() => onOpen({ kind: "remove", load })}><Trash size={16} /></IconButton>
      </div>
    </li>
  );
}

/** Hidden until an admin asks for it. One click on the password selects all of it. */
function Password({ person }: { person: PersonFields }) {
  const [shown, setShown] = useState(false);
  const { data, error, retry } = usePassword(person, shown);
  return (
    <p className="flex min-w-0 items-center gap-2.5">
      {data?.password ? (
        <code title={data.password} className="truncate font-mono text-ink select-all">{data.password}</code>
      ) : (
        <span className="truncate">{!shown ? "••••••••" : data ? "Set it again" : (error ?? "Loading")}</span>
      )}
      <button
        type="button"
        aria-label={`${shown ? "Hide" : "Show"} the password of ${person.name}`}
        className="shrink-0 text-sand underline-offset-4 hover:underline"
        onClick={() => {
          if (error) retry();
          setShown(!shown);
        }}
      >
        {shown ? "Hide" : "Show"}
      </button>
    </p>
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

export function PersonDialog({ act, person, title, onClose }: { act: Act; person: PersonFields; title: string; onClose: () => void }) {
  const { data, error } = usePassword(person);
  const current = data?.password ?? "";
  const loading = person.passwordSetAt !== null && !data && !error;
  // A new judge gets both. An organizer who joins as a judge already has Google.
  const isNew = !person.id && !person.email;
  return (
    <FormDialog
      title={title}
      submit={person.id ? "Save changes" : "Add judge"}
      onClose={onClose}
      onSubmit={(form) => {
        const password = String(form.get("password") ?? "");
        return act({
          type: "savePerson",
          judgeId: person.id,
          name: String(form.get("name")),
          email: String(form.get("email")).trim(),
          isAdmin: form.get("role") === "admin",
          // Sent only when it changed, because a new password signs them out.
          password: password === current ? "" : password,
        });
      }}
    >
      <Field label="Name">
        <input name="name" defaultValue={person.name} required minLength={2} maxLength={80} autoComplete="off" className={cn(fieldClass, "h-10 w-full")} />
      </Field>
      <Field label="Email">
        <input name="email" type="email" required={isNew} defaultValue={person.email} data-focus={(person.name && !person.email) || undefined} autoComplete="off" className={cn(fieldClass, "h-10 w-full")} />
      </Field>
      <Field
        label="Password"
        help="At least 8 characters. Admins can look it up here, judges can't change it."
      >
        {/* Plain text, so the admin can read what they are about to pass on. */}
        <input key={current} name="password" defaultValue={current} disabled={loading} required={isNew || person.passwordSetAt !== null} minLength={8} maxLength={200} autoComplete="off" autoCapitalize="none" spellCheck={false} className={cn(fieldClass, "h-10 w-full font-mono text-[13px]")} />
      </Field>
      <Field label="Role">
        <select name="role" defaultValue={person.isAdmin ? "admin" : "judge"} className={cn(fieldClass, "h-10 w-full")}>
          <option value="judge">Judge</option>
          <option value="admin">Admin</option>
        </select>
      </Field>
    </FormDialog>
  );
}

export function Confirm({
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
