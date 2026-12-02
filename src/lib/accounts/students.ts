import type { SupabaseClient } from "@supabase/supabase-js";
import { isValidUsername, normalizeUsername, usernameToEmail } from "@/lib/auth/username";
import { listStorageObjects } from "@/lib/maintenance/cleanup";

export type AccountResult = { ok: true } | { ok: false; message: string };

const INVALID_USERNAME =
  "Usernames must be 3–20 characters: lowercase letters, numbers or _, starting with a letter.";
const TAKEN = "That username is already taken.";
const SHORT_PW = "Temporary password must be at least 8 characters.";
const BAN_FOREVER = "876000h";

const fail = (message: string): AccountResult => ({ ok: false, message });
const isTakenAuthError = (e: { message?: string; code?: string }) =>
  e.code === "email_exists" ||
  e.code === "user_already_exists" ||
  /already (been )?registered|already exists/i.test(e.message ?? "");

async function usernameTaken(admin: SupabaseClient, username: string, exceptId?: string) {
  const { data, error } = await admin.from("profiles").select("id").eq("username", username);
  if (error) throw new Error(error.message);
  return (data ?? []).some((r) => r.id !== exceptId);
}

const NOT_FOUND = "Student not found.";

/** A failure result when the id is not a student, or when the lookup itself failed; null when it is a student. */
async function notStudent(admin: SupabaseClient, id: string, action: string): Promise<AccountResult | null> {
  const { data, error } = await admin.from("profiles").select("role").eq("id", id).maybeSingle();
  if (error) return fail(`Could not ${action}. Please try again.`);
  return data?.role === "student" ? null : fail(NOT_FOUND);
}

async function updateStudentProfile(
  admin: SupabaseClient,
  id: string,
  patch: Record<string, unknown>,
) {
  const { data, error } = await admin
    .from("profiles")
    .update(patch)
    .eq("id", id)
    .eq("role", "student")
    .select("id");
  return { error, affected: data?.length ?? 0 };
}

export async function createStudent(
  admin: SupabaseClient,
  input: { username: string; displayName: string; tempPassword: string },
): Promise<AccountResult> {
  const username = normalizeUsername(input.username);
  if (!isValidUsername(username)) return fail(INVALID_USERNAME);
  if (input.tempPassword.length < 8) return fail(SHORT_PW);
  const displayName = input.displayName.trim();
  if (displayName.length < 1) return fail("Display name is required.");
  try {
    if (await usernameTaken(admin, username)) return fail(TAKEN);
  } catch {
    return fail("Could not create the student. Please try again.");
  }
  const { data, error } = await admin.auth.admin.createUser({
    email: usernameToEmail(username),
    password: input.tempPassword,
    email_confirm: true,
  });
  if (error || !data.user) {
    if (error && isTakenAuthError(error)) return fail(TAKEN);
    return fail("Could not create the student. Please try again.");
  }
  const { error: pErr } = await admin.from("profiles").insert({
    id: data.user.id,
    role: "student",
    username,
    display_name: displayName,
    must_change_password: true,
  });
  if (pErr) {
    await admin.auth.admin.deleteUser(data.user.id);
    if (pErr.code === "23505") return fail(TAKEN);
    if (pErr.code === "23514") return fail("Display name must be 1–60 characters.");
    return fail("Could not create the student. Please try again.");
  }
  return { ok: true };
}

export async function resetStudentPassword(
  admin: SupabaseClient,
  studentId: string,
  tempPassword: string,
): Promise<AccountResult> {
  if (tempPassword.length < 8) return fail(SHORT_PW);
  const bad = await notStudent(admin, studentId, "reset the password");
  if (bad) return bad;
  const { error } = await admin.auth.admin.updateUserById(studentId, { password: tempPassword });
  if (error) return fail("Could not reset the password. Please try again.");
  const r = await updateStudentProfile(admin, studentId, { must_change_password: true });
  if (r.error || r.affected !== 1) return fail("Could not reset the password. Please try again.");
  return { ok: true };
}

export async function renameStudent(
  admin: SupabaseClient,
  studentId: string,
  newUsername: string,
): Promise<AccountResult> {
  const username = normalizeUsername(newUsername);
  if (!isValidUsername(username)) return fail(INVALID_USERNAME);
  const { data: current, error: currentErr } = await admin
    .from("profiles")
    .select("username, role")
    .eq("id", studentId)
    .maybeSingle();
  if (currentErr) return fail("Could not rename. Please try again.");
  if (!current || current.role !== "student") return fail(NOT_FOUND);
  try {
    if (await usernameTaken(admin, username, studentId)) return fail(TAKEN);
  } catch {
    return fail("Could not rename. Please try again.");
  }
  const { error } = await admin.auth.admin.updateUserById(studentId, {
    email: usernameToEmail(username),
    email_confirm: true,
  });
  if (error) return fail(isTakenAuthError(error) ? TAKEN : "Could not rename. Please try again.");
  const rr = await updateStudentProfile(admin, studentId, { username });
  const pErr = rr.error ?? (rr.affected !== 1 ? { code: "" } : null);
  if (pErr) {
    if (current.username) {
      await admin.auth.admin.updateUserById(studentId, {
        email: usernameToEmail(current.username),
        email_confirm: true,
      });
    }
    return fail(pErr.code === "23505" ? TAKEN : "Could not rename. Please try again.");
  }
  return { ok: true };
}

export async function setStudentActive(
  admin: SupabaseClient,
  studentId: string,
  active: boolean,
): Promise<AccountResult> {
  const bad = await notStudent(admin, studentId, "update the account");
  if (bad) return bad;
  const { error } = await admin.auth.admin.updateUserById(studentId, {
    ban_duration: active ? "none" : BAN_FOREVER,
  });
  if (error) return fail("Could not update the account. Please try again.");
  const ra = await updateStudentProfile(admin, studentId, {
    is_active: active,
    deactivated_at: active ? null : new Date().toISOString(),
  });
  if (ra.error || ra.affected !== 1) {
    // Keep the ban and the flag in step.
    await admin.auth.admin.updateUserById(studentId, { ban_duration: active ? BAN_FOREVER : "none" });
    return fail("Could not update the account. Please try again.");
  }
  return { ok: true };
}

const DEACTIVATE_FIRST = "Deactivate the student before deleting them.";
const NAME_MISMATCH = "The username doesn't match.";
const GONE = "That student no longer exists.";
const SUBMISSIONS = "submissions";

const refuse = (message: string) => ({ ok: false as const, message });

/**
 * Permanently erases a deactivated student: the Auth user first (cascades profile, assignment rows
 * and submissions), then their replaced_files rows, then every object in their folders.
 * Refusals are checked before anything is deleted. A storage failure after the user is gone leaves
 * orphans for the clean-up task; the student is still deleted (each failed step is logged).
 */
export async function deleteStudent(
  admin: SupabaseClient,
  studentId: string,
  typedUsername: string,
): Promise<{ ok: true; username: string } | { ok: false; message: string }> {
  const { data: p } = await admin
    .from("profiles")
    .select("role, username, is_active")
    .eq("id", studentId)
    .maybeSingle();
  if (!p || p.role !== "student" || !p.username) return refuse(GONE);
  if (p.is_active !== false) return refuse(DEACTIVATE_FIRST);
  if (typedUsername.trim().toLowerCase() !== p.username) return refuse(NAME_MISMATCH);

  const { error } = await admin.auth.admin.deleteUser(studentId);
  if (error) return refuse("Could not delete the student. Please try again.");

  const logFail = (step: string, message: string) =>
    console.error(`deleteStudent ${studentId}: ${step} failed: ${message}`);
  try {
    // Every object under submissions/{assignment}/{studentId}/ in one listing.
    const paths = (await listStorageObjects(admin, [SUBMISSIONS], studentId)).map((o) => o.path);
    const { data: rows, error: rowsErr } = await admin
      .from("replaced_files")
      .select("object_path")
      .eq("bucket", SUBMISSIONS)
      .like("object_path", `%/${studentId}/%`);
    if (rowsErr) logFail("reading replaced_files", rowsErr.message);
    const rowPaths = (rows ?? [])
      .map((r) => r.object_path as string)
      .filter((o) => o.split("/")[1] === studentId);
    for (let i = 0; i < rowPaths.length; i += 100) {
      const { error: delErr } = await admin
        .from("replaced_files")
        .delete()
        .eq("bucket", SUBMISSIONS)
        .in("object_path", rowPaths.slice(i, i + 100));
      if (delErr) logFail("deleting replaced_files rows", delErr.message);
    }
    for (let i = 0; i < paths.length; i += 100) {
      const { error: rmErr } = await admin.storage.from(SUBMISSIONS).remove(paths.slice(i, i + 100));
      if (rmErr) logFail("removing storage objects", rmErr.message);
    }
  } catch (e) {
    // Leftovers are orphans; clean-up removes them later.
    logFail("erasing files", (e as Error).message);
  }
  return { ok: true, username: p.username };
}
