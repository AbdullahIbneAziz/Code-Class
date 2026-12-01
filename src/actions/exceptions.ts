"use server";

import { revalidatePath } from "next/cache";
import { teacherClient } from "@/lib/accounts/teacher-client";
import { rpcErrorMessage } from "@/lib/db/errors";
import type { ExceptionFormState } from "@/lib/homework/types";
import { str } from "@/lib/homework/form-fields";
import { readUkFields } from "@/lib/time/form";

/** Sets or clears one student's whole exception (personal times and excused) on a homework or a test. */
export async function setExceptionAction(fd: FormData): Promise<ExceptionFormState> {
  const gate = await teacherClient();
  if (!gate.ok) return gate;
  const assignmentId = str(fd, "assignmentId");
  const kind = str(fd, "kind") === "test" ? "test" : "homework";
  const clear = str(fd, "clear") === "1";

  let opens: string | null = null;
  let due: string | null = null;
  if (!clear) {
    // A blank time means "use the class time"; homework has only a personal deadline.
    const r =
      kind === "test"
        ? readUkFields(fd, ["start", "end"] as const, () => true)
        : readUkFields(fd, ["due"] as const, () => true);
    if (!r.ok) return r;
    const v = r.values as Record<string, string | null>;
    opens = kind === "test" ? v.start : null;
    due = kind === "test" ? v.end : v.due;
  }
  const { error } = await gate.client.rpc("set_exception", {
    p_assignment_id: assignmentId,
    p_student_id: str(fd, "studentId"),
    p_opens_override: opens,
    p_due_override: due,
    p_excused: !clear && fd.get("excused") === "on",
  });
  if (error) return { ok: false, message: rpcErrorMessage(error) };
  revalidatePath("/teacher");
  revalidatePath("/teacher/marking");
  revalidatePath(`/teacher/homework/${assignmentId}`);
  revalidatePath(`/teacher/tests/${assignmentId}`); // the same id may be a class test
  return { ok: true, message: clear ? "Exception cleared." : "Exception saved." };
}
