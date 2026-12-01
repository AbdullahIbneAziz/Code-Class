"use server";

import { revalidatePath } from "next/cache";
import { teacherClient } from "@/lib/accounts/teacher-client";
import { rpcErrorMessage } from "@/lib/db/errors";
import type { TestFormState } from "@/lib/tests/types";
import { readUkField } from "@/lib/time/form";

function refresh(id?: string) {
  revalidatePath("/teacher");
  revalidatePath("/teacher/tests");
  if (id) revalidatePath(`/teacher/tests/${id}`);
}

function str(fd: FormData, k: string): string {
  const v = fd.get(k);
  return typeof v === "string" ? v : "";
}

type Field = "visibleFrom" | "start" | "end";

/** Reads the three UK fields, collecting every zone choice before reporting. `required`: start and end must be present. */
function readTimes(
  fd: FormData,
  required: boolean,
):
  | { ok: true; visibleFrom: string | null; start: string | null; end: string | null }
  | { ok: false; message: string; zoneChoice?: Field[] } {
  const names: Field[] = ["visibleFrom", "start", "end"];
  const results = names.map((n) => readUkField(fd, n, { optional: n === "visibleFrom" || !required }));
  const zoneChoice = names.filter((_, i) => {
    const r = results[i];
    return !r.ok && r.needsZoneChoice;
  });
  const failed = results.filter((r) => !r.ok);
  if (failed.length) {
    const first = failed.find((x) => !x.ok && !x.needsZoneChoice) ?? failed[0];
    const message = !first.ok ? first.message : "Please enter a valid date and time.";
    return zoneChoice.length ? { ok: false, message, zoneChoice } : { ok: false, message };
  }
  const iso = (i: number) => {
    const r = results[i];
    return r.ok && r.instant ? r.instant.toISOString() : null;
  };
  return { ok: true, visibleFrom: iso(0), start: iso(1), end: iso(2) };
}

function maxMarks(fd: FormData): number {
  const n = Number(str(fd, "maxMarks"));
  return Number.isFinite(n) ? n : 0;
}

export async function createTestAction(fd: FormData): Promise<TestFormState> {
  const gate = await teacherClient();
  if (!gate.ok) return gate;
  const client = gate.client;
  const times = readTimes(fd, true);
  if (!times.ok) return times;
  const studentIds = fd.getAll("studentIds").filter((x): x is string => typeof x === "string");
  const { data, error } = await client.rpc("create_assignment", {
    p_kind: "test",
    p_title: str(fd, "title"),
    p_instructions: str(fd, "instructions"),
    p_max_marks: maxMarks(fd),
    p_visible_from: times.visibleFrom,
    p_opens_at: times.start,
    p_due_at: times.end,
    p_student_ids: studentIds,
  });
  if (error) return { ok: false, message: rpcErrorMessage(error) };
  refresh();
  return { ok: true, id: data as string };
}

export async function updateTestAction(fd: FormData): Promise<TestFormState> {
  const gate = await teacherClient();
  if (!gate.ok) return gate;
  const client = gate.client;
  const id = str(fd, "id");
  const times = readTimes(fd, false);
  if (!times.ok) return times;
  const { error } = await client.rpc("update_assignment", {
    p_assignment_id: id,
    p_title: str(fd, "title"),
    p_instructions: str(fd, "instructions"),
    p_max_marks: maxMarks(fd),
    p_visible_from: times.visibleFrom, // null = unchanged (also when the field is locked and not sent)
    p_opens_at: times.start,
    p_due_at: times.end,
  });
  if (error) return { ok: false, message: rpcErrorMessage(error) };
  refresh(id);
  return { ok: true, id };
}
