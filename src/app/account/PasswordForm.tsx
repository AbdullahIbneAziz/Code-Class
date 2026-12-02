"use client";

import { useActionState, useState } from "react";
import { changePasswordAction, type PasswordState } from "@/actions/account";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Notice";
import { inputFieldClass } from "@/lib/ui/styles";

const input = `${inputFieldClass} mt-0`;
const ERROR_ID = "password-form-error";

export default function PasswordForm({ after }: { after: "home" | "stay" }) {
  // Controlled, so a server error does not wipe what was typed (React resets uncontrolled inputs after an action).
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [state, action, pending] = useActionState(async (prev: PasswordState, fd: FormData) => {
    const r = await changePasswordAction(prev, fd);
    if (r?.ok) {
      setCurrent("");
      setNext("");
      setConfirm("");
    }
    return r;
  }, null);
  const bad = (f: string) => Boolean(state && !state.ok && state.field === f);
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="after" value={after} />
      <Field id="currentPassword" label="Current password" errorId={ERROR_ID} invalid={bad("currentPassword")}>
        <input id="currentPassword" name="currentPassword" type="password" className={input} autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
      </Field>
      <Field id="newPassword" label="New password" hint="At least 8 characters." errorId={ERROR_ID} invalid={bad("newPassword")}>
        <input id="newPassword" name="newPassword" type="password" className={input} autoComplete="new-password" required value={next} onChange={(e) => setNext(e.target.value)} />
      </Field>
      <Field id="confirmPassword" label="Confirm new password" errorId={ERROR_ID} invalid={bad("confirmPassword")}>
        <input id="confirmPassword" name="confirmPassword" type="password" className={input} autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      </Field>
      {state && !state.ok && (
        <Notice id={ERROR_ID} tone="error" role="alert">
          {state.message}
        </Notice>
      )}
      {state?.ok && (
        <Notice tone="ok" role="status">
          {state.message}
        </Notice>
      )}
      <Button type="submit" disabled={pending}>
        Change password
      </Button>
    </form>
  );
}
