"use server";

import { redirect } from "next/navigation";
import { changePasswordCore } from "@/lib/accounts/password-change";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { createServerSupabase } from "@/lib/supabase/server";

export type PasswordField = "currentPassword" | "newPassword" | "confirmPassword";
export type PasswordState = { ok: boolean; message?: string; field?: PasswordField } | null;

/** Which box an error is about, so the form can mark it (the server messages are fixed strings). */
function fieldFor(message: string): PasswordField | undefined {
  if (/current password is incorrect/i.test(message)) return "currentPassword";
  if (/at least 8|different from your current/i.test(message)) return "newPassword";
  if (/don't match/i.test(message)) return "confirmPassword";
  return undefined;
}

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "");

export async function changePasswordAction(_prev: PasswordState, fd: FormData): Promise<PasswordState> {
  const r = await changePasswordCore(await createServerSupabase(), createAdminSupabase(), {
    currentPassword: str(fd, "currentPassword"),
    newPassword: str(fd, "newPassword"),
    confirmPassword: str(fd, "confirmPassword"),
  });
  if (!r.ok) return { ok: false, message: r.message, field: fieldFor(r.message) };
  if (str(fd, "after") === "home") redirect("/");
  return { ok: true, message: "Password changed." };
}
