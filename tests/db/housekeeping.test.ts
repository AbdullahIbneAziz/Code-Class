import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { actAs, assign, closePool, seedAssignment, seedObject, seedUser, withTx } from "./helpers";

afterAll(closePool);

// Phase 5B Task 1 (migration 20261202000001_housekeeping.sql): profiles.deactivated_at (Decision 1),
// finalize_submission refuses before show-from (carried s, Decision 8), set_exception refuses a null
// p_excused (Decision 9).

type Tx = Parameters<Parameters<typeof withTx>[0]>[0];

const MIN = 60e3;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

const NOT_OPEN = "This isn't open yet.";
const SET = "select public.set_exception($1,$2,$3,$4,$5)";
const FIN = "select public.finalize_submission($1,$2,$3) as id";

async function refused(c: Tx, sql: string, params: unknown[] = []): Promise<{ code?: string; message?: string } | undefined> {
  await c.query("savepoint sp");
  try {
    await c.query(sql, params);
    await c.query("release savepoint sp");
    return undefined;
  } catch (e) {
    await c.query("rollback to savepoint sp");
    return e as { code?: string; message?: string };
  }
}

async function as(c: Tx, id: string | null) {
  await c.query("reset role");
  await actAs(c, id);
}

/** The DB clock, read once per test; every instant is computed from it once and reused. */
async function dbNow(c: Tx): Promise<number> {
  return ((await c.query("select now() as n")).rows[0].n as Date).getTime();
}

describe("profiles.deactivated_at", () => {
  it("deactivated_at is a nullable timestamptz, null for a new profile, and readable by the teacher but not by another student", () =>
    withTx(async (c) => {
      const col = (
        await c.query(
          `select data_type, is_nullable, column_default from information_schema.columns
           where table_schema = 'public' and table_name = 'profiles' and column_name = 'deactivated_at'`,
        )
      ).rows[0];
      expect(col).toBeDefined();
      expect(col.data_type).toBe("timestamp with time zone");
      expect(col.is_nullable).toBe("YES");
      expect(col.column_default).toBeNull();

      const t = await seedUser(c, { role: "teacher", username: "t_hk_teacher" });
      const s = await seedUser(c, { role: "student", username: "t_hk_student" });
      const other = await seedUser(c, { role: "student", username: "t_hk_other" });
      const gone = await seedUser(c, { role: "student", username: "t_hk_gone", isActive: false });
      const when = new Date((await dbNow(c)) - DAY);
      await c.query("update public.profiles set deactivated_at = $2 where id = $1", [gone, when]);

      // The teacher reads every student's deactivated_at through the existing profiles policy.
      await as(c, t);
      const rows = (
        await c.query("select id, deactivated_at from public.profiles where id = any($1)", [[s, other, gone]])
      ).rows as { id: string; deactivated_at: Date | null }[];
      const byId = new Map(rows.map((r) => [r.id, r.deactivated_at]));
      expect(byId.size).toBe(3);
      expect(byId.get(s)).toBeNull();
      expect(byId.get(other)).toBeNull();
      expect(byId.get(gone)?.getTime()).toBe(when.getTime());

      // A student never sees another student's row (so not their deactivated_at); an active student reads
      // their own null (harmless: while inactive they see no profile row at all and can't log in).
      await as(c, s);
      expect((await c.query("select deactivated_at from public.profiles where id = any($1)", [[other, gone]])).rows).toEqual([]);
      expect((await c.query("select deactivated_at from public.profiles where id = $1", [s])).rows).toEqual([
        { deactivated_at: null },
      ]);
      await as(c, gone);
      expect((await c.query("select deactivated_at from public.profiles")).rows).toEqual([]);

      // Still no DML for authenticated: the column can't be written by the teacher directly.
      await as(c, t);
      const e = await refused(c, "update public.profiles set deactivated_at = now() where id = $1", [s]);
      expect(e?.code).toBe("42501");
    }));
});

describe("finalize_submission before show-from (carried s)", () => {
  it('finalize before show-from is refused with "This isn\'t open yet."', () =>
    withTx(async (c) => {
      const now = await dbNow(c);
      const t = await seedUser(c, { role: "teacher", username: "t_hk_teacher" });
      const s = await seedUser(c, { role: "student", username: "t_hk_student" });
      // A test visible and running for this student: show-from in the past, a personal start in the past
      // (before the class start), the end in the future.
      const a = await seedAssignment(c, {
        kind: "test",
        title: "t_hk_test",
        visible_from: new Date(now - 2 * HOUR).toISOString(),
        opens_at: new Date(now + HOUR).toISOString(),
        due_at: new Date(now + 2 * HOUR).toISOString(),
      });
      await assign(c, a, s);
      await as(c, t);
      await c.query(SET, [a, s, new Date(now - HOUR), null, false]);

      // The object was uploaded while the item was visible.
      await c.query("reset role");
      const p = `${a}/${s}/${randomUUID()}.py`;
      await seedObject(c, "submissions", p, 1234, s);

      // Then show-from moves later (past the personal start), hiding the item again.
      await c.query("update public.assignments set visible_from = $2 where id = $1", [a, new Date(now + 30 * MIN)]);

      await as(c, s);
      const e = await refused(c, FIN, [a, p, "t.py"]);
      expect(e?.code).toBe("P0001");
      expect(e?.message).toBe(NOT_OPEN);
      await c.query("reset role");
      expect((await c.query("select 1 from public.submissions where assignment_id = $1 and student_id = $2", [a, s])).rows).toEqual(
        [],
      );

      // Control: once show-from is back in the past, the same upload is accepted.
      await c.query("update public.assignments set visible_from = $2 where id = $1", [a, new Date(now - 2 * HOUR)]);
      await as(c, s);
      expect(await refused(c, FIN, [a, p, "t.py"])).toBeUndefined();
    }), 90000);
});

describe("set_exception refuses a null excused", () => {
  it("set_exception refuses a null excused", () =>
    withTx(async (c) => {
      const now = await dbNow(c);
      const t = await seedUser(c, { role: "teacher", username: "t_hk_teacher" });
      const s = await seedUser(c, { role: "student", username: "t_hk_student" });
      const a = await seedAssignment(c, {
        kind: "homework",
        title: "t_hk_hw",
        visible_from: new Date(now - DAY).toISOString(),
        opens_at: new Date(now - DAY).toISOString(),
        due_at: new Date(now + DAY).toISOString(),
      });
      await assign(c, a, s);
      const excused = async () =>
        (await c.query("select excused from public.assignment_students where assignment_id = $1 and student_id = $2", [a, s]))
          .rows[0].excused as boolean;

      await as(c, t);
      const e = await refused(c, SET, [a, s, null, null, null]);
      expect(e?.code).toBe("22004");
      await c.query("reset role");
      expect(await excused()).toBe(false);

      // A non-teacher still gets the teacher refusal first.
      await as(c, s);
      expect((await refused(c, SET, [a, s, null, null, null]))?.code).toBe("42501");

      await as(c, t);
      expect(await refused(c, SET, [a, s, null, null, true])).toBeUndefined();
      await c.query("reset role");
      expect(await excused()).toBe(true);
      await as(c, t);
      expect(await refused(c, SET, [a, s, null, null, false])).toBeUndefined();
      await c.query("reset role");
      expect(await excused()).toBe(false);
    }));
});

// Ruling B6 (migration 20261202000003_storage_listing.sql): list_storage_objects is admin-only.
describe("list_storage_objects", () => {
  const SIG = "public.list_storage_objects(text[], uuid)";
  const LIST = "select * from public.list_storage_objects($1::text[], $2::uuid)";
  const ALL = ["lectures", "questions", "solutions", "submissions"];

  it("is SECURITY DEFINER with an empty search_path; only service_role may execute it", () =>
    withTx(async (c) => {
      const r = (
        await c.query(
          `select has_function_privilege('anon', '${SIG}', 'execute') as anon,
                  has_function_privilege('authenticated', '${SIG}', 'execute') as auth,
                  has_function_privilege('service_role', '${SIG}', 'execute') as service,
                  p.prosecdef, p.proconfig
             from pg_proc p where p.oid = '${SIG}'::regprocedure`,
        )
      ).rows[0];
      expect(r.anon).toBe(false);
      expect(r.auth).toBe(false);
      expect(r.service).toBe(true);
      expect(r.prosecdef).toBe(true);
      expect(r.proconfig).toEqual(['search_path=""']);
    }));

  it("teacher, student and anon get 42501", () =>
    withTx(async (c) => {
      const t = await seedUser(c, { role: "teacher", username: "t_hk_ls_teacher" });
      const s = await seedUser(c, { role: "student", username: "t_hk_ls_student" });
      for (const who of [t, s, null]) {
        await as(c, who);
        expect((await refused(c, LIST, [ALL, null]))?.code, String(who)).toBe("42501");
        expect((await refused(c, LIST, [ALL, s]))?.code, String(who)).toBe("42501");
      }
    }));

  it("service_role: the student filter returns only that student's submission objects", () =>
    withTx(async (c) => {
      const a = randomUUID();
      const s = randomUUID();
      const other = randomUUID();
      const mine = [`${a}/${s}/${randomUUID()}.ipynb`, `${randomUUID()}/${s}/${randomUUID()}.py`];
      await seedObject(c, "submissions", mine[0], 8);
      await seedObject(c, "submissions", mine[1], 8);
      await seedObject(c, "submissions", `${a}/${other}/${randomUUID()}.ipynb`, 8);
      await seedObject(c, "questions", `${a}/${s}/${randomUUID()}.pdf`, 8);
      await seedObject(c, "solutions", `${a}/${s}.ipynb`, 8);
      await c.query("set local role service_role");
      const rows = (await c.query(LIST, [ALL, s])).rows as { bucket_id: string; name: string }[];
      expect(rows.map((r) => `${r.bucket_id}/${r.name}`).sort()).toEqual(mine.map((m) => `submissions/${m}`).sort());
      // Without the filter: every seeded object in the requested buckets, none from others.
      const q = (await c.query(LIST, [["questions"], null])).rows as { bucket_id: string; name: string }[];
      expect(q.every((r) => r.bucket_id === "questions")).toBe(true);
      expect(q.some((r) => r.name.startsWith(`${a}/`))).toBe(true);
      // A bucket outside the four app buckets is never listed.
      expect((await c.query(LIST, [["not-an-app-bucket"], null])).rows).toEqual([]);
    }));
});
