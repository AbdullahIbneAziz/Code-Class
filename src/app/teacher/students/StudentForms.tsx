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
import { Button, buttonClasses } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Notice } from "@/components/ui/Notice";
import { StatusTag } from "@/components/ui/StatusTag";
import {
  alertError,
  breakText,
  inputClass as input,
  statusOk,
} from "@/lib/ui/styles";
import { settle } from "@/lib/ui/messages";

const afterNote = (name: string) =>
  `You won't see this password again. ${name} picks a new one at first login.`;

/** The "shown once" panel: username and temporary password tiles, same data flow as before. */
function TempPassword({
  title,
  username,
  value,
  note,
}: {
  title: string;
  username?: string;
  value: string;
  note: string;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <Notice tone="once" role="status" title={title}>
      <p className="mt-1">
        <StatusTag kind="info">SHOWN ONCE</StatusTag>
      </p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {username ? (
          <div className="rounded-xl border-2 border-outline bg-surface p-3">
            <p className="font-mono text-xs font-bold uppercase text-muted">
              Username
            </p>
            <p className={`font-mono font-bold ${breakText}`}>{username}</p>
          </div>
        ) : null}
        <div className="rounded-xl border-2 border-outline bg-surface p-3">
          <p className="font-mono text-xs font-bold uppercase text-muted">
            Temporary password
          </p>
          <code
            data-testid="temp-password"
            className="break-all font-mono font-bold"
          >
            {value}
          </code>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button
          variant="secondary"
          size="sm"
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
        </Button>
        {copied && <span className="text-sm">Copied</span>}
      </div>
      <p className="mt-2 text-sm">{note}</p>
    </Notice>
  );
}

function Err({ state }: { state: ActionState }) {
  return state && !state.ok && state.message ? (
    <p role="alert" className={`mt-1 text-sm ${alertError}`}>
      {state.message}
    </p>
  ) : null;
}

export function AddStudentForm() {
  // Controlled, so an error does not wipe what was typed (React resets uncontrolled inputs after an action).
  const [username, setUsername] = useState("");
  const [name, setName] = useState("");
  const [tempPassword, setTempPassword] = useState("");
  const [created, setCreated] = useState("");
  const [state, action, pending] = useActionState(async (prev: ActionState, fd: FormData) => {
    const r = await createStudentAction(prev, fd);
    if (r?.ok) {
      setCreated(String(fd.get("displayName") ?? ""));
      setUsername("");
      setName("");
      setTempPassword("");
    }
    return r;
  }, null);
  return (
    <Card as="section" aria-label="Add a student">
      <form action={action} className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm font-semibold">
          Username
          <input
            name="username"
            required
            className={input}
            autoComplete="off"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold">
          Display name
          <input
            name="displayName"
            required
            maxLength={60}
            className={input}
            autoComplete="off"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold">
          Temporary password
          <input
            name="tempPassword"
            required
            minLength={8}
            className={input}
            autoComplete="off"
            value={tempPassword}
            onChange={(e) => setTempPassword(e.target.value)}
          />
        </label>
        <Button type="submit" disabled={pending}>
          Add student
        </Button>
        <div className="w-full">
          <Err state={state} />
          {state?.ok && state.tempPassword && (
            <div className="mt-2">
              <TempPassword
                title={`${created}'s account is ready`}
                username={state.username}
                value={state.tempPassword}
                note={afterNote(created)}
              />
            </div>
          )}
        </div>
      </form>
    </Card>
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
    <p role="status" className={`mt-4 text-sm font-semibold ${statusOk}`}>
      {message}
    </p>
  ) : null;
}

function DeletePanel({
  id,
  username,
  displayName,
}: {
  id: string;
  username: string;
  displayName: string;
}) {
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
      const r = await settle(deleteStudentAction(fd));
      if (r.ok) {
        window.dispatchEvent(
          new CustomEvent(DELETED_EVENT, {
            detail: `${r.username} was deleted.`,
          }),
        );
      } else setError(r.message);
    });
  }

  if (!open) {
    return (
      <Button
        variant="secondary"
        size="sm"
        disabled={!hydrated}
        onClick={() => setOpen(true)}
      >
        Delete…
      </Button>
    );
  }
  return (
    <form
      onSubmit={onSubmit}
      className="flex flex-col gap-2 rounded-[14px] border-2 border-danger bg-danger-soft p-3 text-sm text-ink"
    >
      <input type="hidden" name="studentId" value={id} />
      <p>
        {`This permanently erases ${displayName}'s login, work, marks, feedback and files. It can't be undone. Weekly backups keep a copy for up to 3 months.`}
      </p>
      <div>
        <ExportButton
          studentId={id}
          username={username}
          label="Export their data first"
          className="inline-flex min-h-11 items-center font-semibold text-link underline underline-offset-2"
          onBusyChange={setExporting}
        />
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
      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          variant="danger"
          size="sm"
          disabled={!hydrated || pending || exporting}
        >
          Delete permanently
        </Button>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            setOpen(false);
            setTyped("");
            setError(null);
          }}
        >
          Cancel
        </Button>
      </div>
      {error && (
        <p role="alert" className={`text-sm ${alertError}`}>
          {error}
        </p>
      )}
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
  // Controlled inputs: an error must not wipe what was typed; success clears them.
  const [resetPw, setResetPw] = useState("");
  const [newName, setNewName] = useState("");
  const [reset, resetAction] = useActionState(async (prev: ActionState, fd: FormData) => {
    const r = await resetStudentPasswordAction(prev, fd);
    if (r?.ok) setResetPw("");
    return r;
  }, null);
  const [rename, renameAction] = useActionState(async (prev: ActionState, fd: FormData) => {
    const r = await renameStudentAction(prev, fd);
    if (r?.ok) setNewName("");
    return r;
  }, null);
  const [toggle, toggleAction] = useActionState(setStudentActiveAction, null);
  // Confirmation is tied to the active state it was requested in, so it resets when the state flips.
  const [confirmFor, setConfirmFor] = useState<boolean | null>(null);
  // The row stays mounted across Deactivate -> Reactivate, so clear any pending confirmation once inactive.
  if (!active && confirmFor !== null) setConfirmFor(null);
  const confirming = confirmFor === active;
  const setConfirming = (v: boolean) => setConfirmFor(v ? active : null);
  return (
    <div className={`flex flex-col gap-2 ${breakText}`}>
      <form
        action={resetAction}
        className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 sm:flex sm:flex-wrap"
      >
        <input type="hidden" name="studentId" value={id} />
        <input
          name="tempPassword"
          required
          minLength={8}
          aria-label={`Reset password for ${username}`}
          placeholder="New temporary password"
          className={`${input} min-w-0 sm:grow-0`}
          autoComplete="off"
          value={resetPw}
          onChange={(e) => setResetPw(e.target.value)}
        />
        <Button type="submit" variant="secondary" size="sm">
          Reset password
        </Button>
      </form>
      <Err state={reset} />
      {reset?.ok && reset.tempPassword && (
        <TempPassword
          title="New temporary password"
          value={reset.tempPassword}
          note={afterNote(displayName)}
        />
      )}
      <form
        action={renameAction}
        className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 sm:flex sm:flex-wrap"
      >
        <input type="hidden" name="studentId" value={id} />
        <input
          name="username"
          required
          aria-label={`Rename ${username} (change login)`}
          placeholder="New username"
          className={`${input} min-w-0 sm:grow-0`}
          autoComplete="off"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
        />
        <Button type="submit" variant="secondary" size="sm">
          Rename
        </Button>
      </form>
      <Err state={rename} />
      {rename?.ok && rename.message ? (
        <p role="status" className={`mt-1 text-sm font-bold ${statusOk}`}>
          {rename.message}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <form action={toggleAction} className="flex flex-wrap gap-2">
          <input type="hidden" name="studentId" value={id} />
          <input
            type="hidden"
            name="active"
            value={active ? "false" : "true"}
          />
          {active && !confirming ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setConfirming(true)}
            >
              Deactivate
            </Button>
          ) : (
            <>
              <Button
                type="submit"
                variant={active ? "danger" : "secondary"}
                size="sm"
              >
                {active ? "Confirm deactivate" : "Reactivate"}
              </Button>
              {active && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setConfirming(false)}
                >
                  Cancel
                </Button>
              )}
            </>
          )}
        </form>
        <ExportButton
          studentId={id}
          username={username}
          className={buttonClasses("secondary", "sm")}
        />
      </div>
      <Err state={toggle} />
      {!active && (
        <DeletePanel id={id} username={username} displayName={displayName} />
      )}
    </div>
  );
}
