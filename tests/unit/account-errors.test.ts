import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { renameStudent, resetStudentPassword, setStudentActive } from "@/lib/accounts/students";

/** An admin client whose profile lookup fails with a transient error. */
function hiccup() {
  const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: null, error: { message: "timeout" } }) };
  return { from: () => q } as unknown as SupabaseClient;
}

describe("account actions on a database hiccup", () => {
  it("rename says try again, not 'Student not found'", async () => {
    expect(await renameStudent(hiccup(), "id", "t_new")).toEqual({ ok: false, message: "Could not rename. Please try again." });
  });
  it("reset says try again", async () => {
    expect(await resetStudentPassword(hiccup(), "id", "longenough1")).toEqual({
      ok: false,
      message: "Could not reset the password. Please try again.",
    });
  });
  it("activate/deactivate says try again", async () => {
    expect(await setStudentActive(hiccup(), "id", false)).toEqual({
      ok: false,
      message: "Could not update the account. Please try again.",
    });
  });
});
