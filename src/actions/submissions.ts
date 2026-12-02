"use server";

import { revalidatePath } from "next/cache";

/**
 * Called after a student's hand-in is finalised. The upload itself goes straight from the browser to
 * Supabase, so nothing on the server knows; this purges the client router cache for every page, so
 * Back to home (kept alive by Activity) no longer lists the work as to do, and refreshes the current page.
 * It reads and changes no data.
 */
export async function handedInAction(): Promise<void> {
  revalidatePath("/", "layout");
}
