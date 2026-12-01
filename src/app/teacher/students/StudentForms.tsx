"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { ExportButton } from "@/components/ExportButton";
import { useHydrated } from "@/lib/ui/useHydrated";
import {
  createStudentAction,
  deleteStudentAction,
  renameStudentAction,
  resetStudentPasswordAction,
  setStudentActiveAction,
  type ActionState,
} from "@/actions/teacher-students";

const input = "rounded border border-black/20 px-2 py-1 dark:border-white/25 dark:bg-transparent";
const btn = "rounded border border-black/20 px-3 py-1 hover:bg-black/5 dark:border-white/25 dark:hover:bg-white/10";

function TempPassword({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="mt-2 rounded border border-green-600/40 bg-green-600/10 p-3 text-sm">
      <div>
        Temporary password (shown once):{" "}
        <code data-testid="temp-password" className="font-mono font-semibold">{value}</code>{" "}
        <button
          type="button"
          className={btn}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(value);
              setCopied(true);
            } catch {
              setCopied(false);
            }
          }}
        >
          Copy
        </button>
        {copied && <span className="ml-2">Copied</span>}
      </div>
      <p className="mt-1 text-black/70 dark:text-white/70">Send this to the family on WhatsApp.</p>
    </div>
  );
}

function Err({ state }: { state: ActionState }) {
  return state && !state.ok && state.message ? (
    <p role="alert" className="mt-1 text-sm text-red-600">{state.message}</p>
  ) : null;
}

export function AddStudentForm() {
  const [state, action, pending] = useActionState(createStudentAction, null);
  return (
    <form action={action} className="mt-6 flex flex-wrap items-end gap-3">
      <label className="flex flex-col text-sm">
        Username
        <input name="username" required className={input} autoComplete="off" />
      </label>
      <label className="flex flex-col text-sm">
        Display name
        <input name="displayName" required maxLength={60} className={input} autoComplete="off" />
      </label>
      <label className="flex flex-col text-sm">
        Temporary password
        <input name="tempPassword" required minLength={8} className={input} autoComplete="off" />
      </label>
      <button type="submit" disabled={pending} className={btn}>Add student</button>
      <div className="w-full">
        <Err state={state} />
        {state?.ok && state.tempPassword && <TempPassword value={state.tempPassword} />}
      </div>
    </form>
  );
}

const DELETED_EVENT = "student-deleted";

/** Shows the success line after a delete (the deleted row disappears with its own panel). */
export function DeletedNotice() {
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => {
    const on = (e: Event) => setMessage((e as CustomEvent<string>).detail);
    window.addEventListener(DELETED_EVENT, on);
    return () => window.removeEventListener(DELETED_EVENT, on);
  }, []);
  return message ? (
    <p role="status" className="mt-4 text-sm text-green-700 dark:text-green-400">{message}</p>
  ) : null;
}

function DeletePanel({ id, username, displayName }: { id: string; username: string; displayName: string }) {
  const hydrated = useHydrated();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [pending, startTransition] = useTransition();

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (exporting) return;
    const fd = new FormData(e.currentTarget);
    setError(null);
    startTransition(async () => {
      const r = await deleteStudentAction(fd);
      if (r.ok) {
        window.dispatchEvent(new CustomEvent(DELETED_EVENT, { detail: `${r.username} was deleted.` }));
      } else setError(r.message);
    });
  }

  if (!open) {
    return (
      <button type="button" disabled={!hydrated} className={btn} onClick={() => setOpen(true)}>
        Delete…
      </button>
    );
  }
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-2 rounded border border-red-600/40 p-3 text-sm">
      <input type="hidden" name="studentId" value={id} />
      <p>
        {`This permanently erases ${displayName}'s login, work, marks, feedback and files. It can't be undone. Weekly backups keep a copy for up to 3 months.`}
      </p>
      <div>
        <ExportButton studentId={id} username={username} label="Export their data first" className="underline" onBusyChange={setExporting} />
      </div>
      <label className="flex flex-col">
        {`Type ${username} to confirm`}
        <input
          name="typedUsername"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          className={input}
          autoComplete="off"
        />
      </label>
      <div className="flex gap-2">
        <button type="submit" disabled={!hydrated || pending || exporting} className={btn}>Delete permanently</button>
        <button
          type="button"
          className={btn}
          onClick={() => {
            setOpen(false);
            setTyped("");
            setError(null);
          }}
        >
          Cancel
        </button>
      </div>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    </form>
  );
}

export function RowActions({
  id,
  username,
  displayName,
  active,
}: {
  id: string;
  username: string;
  displayName: string;
  active: boolean;
}) {
  const [reset, resetAction] = useActionState(resetStudentPasswordAction, null);
  const [rename, renameAction] = useActionState(renameStudentAction, null);
  const [toggle, toggleAction] = useActionState(setStudentActiveAction, null);
  // Confirmation is tied to the active state it was requested in, so it resets when the state flips.
  const [confirmFor, setConfirmFor] = useState<boolean | null>(null);
  // The row stays mounted across Deactivate -> Reactivate, so clear any pending confirmation once inactive.
  if (!active && confirmFor !== null) setConfirmFor(null);
  const confirming = confirmFor === active;
  const setConfirming = (v: boolean) => setConfirmFor(v ? active : null);
  return (
    <div className="flex flex-col gap-2">
      <form action={resetAction} className="flex gap-2">
        <input type="hidden" name="studentId" value={id} />
        <input
          name="tempPassword"
          required
          minLength={8}
          aria-label={`Reset password for ${username}`}
          placeholder="New temporary password"
          className={input}
          autoComplete="off"
        />
        <button type="submit" className={btn}>Reset password</button>
      </form>
      <Err state={reset} />
      {reset?.ok && reset.tempPassword && <TempPassword value={reset.tempPassword} />}
      <form action={renameAction} className="flex gap-2">
        <input type="hidden" name="studentId" value={id} />
        <input
          name="username"
          required
          aria-label={`Rename ${username}`}
          placeholder="New name"
          className={input}
          autoComplete="off"
        />
        <button type="submit" className={btn}>Rename</button>
      </form>
      <Err state={rename} />
      <form action={toggleAction} className="flex gap-2">
        <input type="hidden" name="studentId" value={id} />
        <input type="hidden" name="active" value={active ? "false" : "true"} />
        {active && !confirming ? (
          <button type="button" className={btn} onClick={() => setConfirming(true)}>Deactivate</button>
        ) : (
          <>
            <button type="submit" className={btn}>
              {active ? "Confirm deactivate" : "Reactivate"}
            </button>
            {active && (
              <button type="button" className={btn} onClick={() => setConfirming(false)}>Cancel</button>
            )}
          </>
        )}
      </form>
      <Err state={toggle} />
      <div className="flex gap-2">
        <ExportButton studentId={id} username={username} className={btn} />
      </div>
      {!active && <DeletePanel id={id} username={username} displayName={displayName} />}
    </div>
  );
}
