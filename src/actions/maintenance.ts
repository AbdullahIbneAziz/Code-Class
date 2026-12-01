import "server-only";
import { revalidatePath } from "next/cache";
import { getAdminClient } from "@/lib/accounts/admin-client";
import { teacherClient } from "@/lib/accounts/teacher-client";
import { cleanUpIfDue, cleanupMessage, runCleanup } from "@/lib/maintenance/cleanup";

// No file-level "use server": only cleanUpFilesAction is a Server Function (inline directive, passed
// to the dashboard button as a prop). maybeCleanUp stays a plain server function, so it is not a
// public endpoint that anyone could call.

export type CleanUpResult = { ok: true; message: string } | { ok: false; message: string };

/** The dashboard's "Clean up files" button. Teacher only; runs regardless of the 6-hour throttle. */
export async function cleanUpFilesAction(): Promise<CleanUpResult> {
  "use server";
  const gate = await teacherClient();
  if (!gate.ok) return gate;
  try {
    const { removed } = await runCleanup(getAdminClient(), new Date().getTime());
    revalidatePath("/teacher");
    return { ok: true, message: cleanupMessage(removed) };
  } catch (e) {
    console.error("File clean-up failed:", e instanceof Error ? e.message : e);
    return { ok: false, message: "Something went wrong. Please try again." };
  }
}

/** Called from the dashboard via after(): runs only if the last run was 6+ hours ago. Never throws. */
export async function maybeCleanUp(): Promise<void> {
  try {
    await cleanUpIfDue(getAdminClient(), new Date().getTime());
  } catch (e) {
    console.error("Automatic file clean-up failed:", e instanceof Error ? e.message : e);
  }
}
