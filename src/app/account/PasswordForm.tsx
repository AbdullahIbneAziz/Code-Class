"use client";

import { useActionState } from "react";
import { changePasswordAction } from "@/actions/account";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Notice";
import { inputFieldClass } from "@/lib/ui/styles";

const input = `${inputFieldClass} mt-0`;

export default function PasswordForm({ after }: { after: "home" | "stay" }) {
  const [state, action, pending] = useActionState(changePasswordAction, null);
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="after" value={after} />
      <Field id="currentPassword" label="Current password">
        <input id="currentPassword" name="currentPassword" type="password" className={input} autoComplete="current-password" required />
      </Field>
      <Field id="newPassword" label="New password">
        <input id="newPassword" name="newPassword" type="password" className={input} autoComplete="new-password" required />
      </Field>
      <Field id="confirmPassword" label="Confirm new password">
        <input id="confirmPassword" name="confirmPassword" type="password" className={input} autoComplete="new-password" required />
      </Field>
      {state && !state.ok && (
        <Notice tone="error" role="alert">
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
