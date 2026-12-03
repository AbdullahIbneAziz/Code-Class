"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";

/**
 * Called after a student's hand-in is finalised. The upload itself goes straight from the browser to
 * Supabase, so nothing on the server knows; this purges the client router cache for every page, so
 * Back to home (kept alive by Activity) no longer lists the work as to do, and refreshes the current page.
 * It reads and changes no data, but only a signed-in user may trigger it (a server action is a public endpoint).
 */
export async function handedInAction(): Promise<void> {
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getUser();
  if (!data.user) throw new Error("Not signed in.");
  revalidatePath("/", "layout");
}
