import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { withCommitted, session, uploadObject } from "./committed";
import { actAs, assign, closePool, getPool, seedAssignment, seedUser, withTx } from "./helpers";

afterAll(closePool);

// Teachers read instructions through the accessor (column privilege, migration 20261027000002).
const TEACHER_ROW_SQL =
  "select id, kind, title, public.assignment_instructions(id) as instructions, max_marks, visible_from, opens_at, due_at, solution_unlocked_for_all, created_at from public.assignments where id = $1";

type Tx = Parameters<Parameters<typeof withTx>[0]>[0];

const MIN = 60e3;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const at = (ms: number) => new Date(Date.now() + ms);

const MSG = {
  testorder: "The end time must be after the start time.",
  testshow: "The 'show from' time can't be after the start time.",
  testfuture: "The end time must be in the future.",
  testdelete: "This test can't be deleted because someone has submitted.",
  hwOrder: "The deadline must be after the 'show from' time.",
  hwPast: "The deadline must be in the future.",
  hwDelete: "This homework can't be deleted because someone has submitted.",
  running: "Only the end time can be extended while the test is running.",
};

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

const CREATE_SQL = "select public.create_assignment($1,$2,$3,$4,$5,$6,$7,$8::uuid[]) as id";
type CreateArgs = { kind?: string; visible?: Date | null; opens?: Date | null; due?: Date | null };
const createParams = (ids: string[], a: CreateArgs) => [
  a.kind ?? "test",
  "t_ct_item",
  null,
  10,
  a.visible === undefined ? null : a.visible,
  a.opens === undefined ? null : a.opens,
  a.due === undefined ? at(DAY) : a.due,
  ids,
];

const UPD_SQL = "select public.update_assignment($1,$2,$3,$4,$5,$6,$7)";
type Upd = { visible?: Date; opens?: Date; due?: Date };
async function updParams(c: Tx, id: string, o: Upd) {
  const cur = (await c.query(TEACHER_ROW_SQL, [id])).rows[0];
  return [id, cur.title, cur.instructions, cur.max_marks, o.visible ?? cur.visible_from, o.opens ?? cur.opens_at, o.due ?? cur.due_at];
}
const updRefused = async (c: Tx, id: string, o: Upd) => refused(c, UPD_SQL, await updParams(c, id, o));
const upd = async (c: Tx, id: string, o: Upd) => c.query(UPD_SQL, await updParams(c, id, o));

async function people(c: Tx) {
  const t = await seedUser(c, { role: "teacher", username: "t_ct_teacher" });
  const s = await seedUser(c, { role: "student", username: "t_ct_student" });
  return { t, s };
}

async function as(c: Tx, id: string | null) {
  await c.query("reset role");
  await actAs(c, id);
}

async function submit(c: Tx, a: string, s: string) {
  await c.query("reset role");
  await c.query(
    `insert into public.submissions (assignment_id, student_id, original_name, object_path, size_bytes, submitted_at)
     values ($1,$2,'x.ipynb',$3,10,now())`,
    [a, s, `${a}/${s}/${randomUUID()}.ipynb`],
  );
}

const seedTest = (c: Tx, v: number, o: number, d: number) =>
  seedAssignment(c, { kind: "test", title: "t_ct_test", visible_from: at(v).toISOString(), opens_at: at(o).toISOString(), due_at: at(d).toISOString() });

describe("create_assignment: tests have their own copy", () => {
  it("create test: end before start -> testorder; show from after start -> testshow; end in the past -> testfuture; a valid test keeps opens_at", () =>
    withTx(async (c) => {
      const { t, s } = await people(c);
      await as(c, t);
      const msg = async (a: CreateArgs) => (await refused(c, CREATE_SQL, createParams([s], a)))?.message;
      expect(await msg({ visible: at(HOUR), opens: at(4 * HOUR), due: at(2 * HOUR) })).toBe(MSG.testorder);
      expect(await msg({ visible: at(HOUR), opens: at(2 * HOUR), due: at(2 * HOUR) })).toBe(MSG.testorder);
      expect(await msg({ visible: at(HOUR), opens: null, due: at(2 * HOUR) })).toBe(MSG.testorder);
      expect(await msg({ visible: at(3 * HOUR), opens: at(HOUR), due: at(5 * HOUR) })).toBe(MSG.testshow);
      expect(await msg({ visible: at(-3 * HOUR), opens: at(-2 * HOUR), due: at(-HOUR) })).toBe(MSG.testfuture);
      const opens = at(2 * HOUR);
      const id = (await c.query(CREATE_SQL, createParams([s], { visible: at(HOUR), opens, due: at(3 * HOUR) }))).rows[0].id;
      const a = (await c.query("select opens_at, visible_from from public.assignments where id = $1", [id])).rows[0];
      expect(a.opens_at.getTime()).toBe(opens.getTime());
      expect(a.visible_from.getTime()).toBeLessThan(a.opens_at.getTime());
    }));

  it("create test with blank show from and a start a minute ago succeeds, and visible_from = opens_at", () =>
    withTx(async (c) => {
      const { t, s } = await people(c);
      await as(c, t);
      const opens = at(-MIN);
      const id = (await c.query(CREATE_SQL, createParams([s], { visible: null, opens, due: at(HOUR) }))).rows[0].id;
      const a = (await c.query("select opens_at, visible_from from public.assignments where id = $1", [id])).rows[0];
      expect(a.opens_at.getTime()).toBe(opens.getTime());
      expect(a.visible_from.getTime()).toBe(opens.getTime());
    }));

  it("create test with blank show from and a start in the future is shown from now", () =>
    withTx(async (c) => {
      const { t, s } = await people(c);
      await as(c, t);
      const before = Date.now();
      const id = (await c.query(CREATE_SQL, createParams([s], { visible: null, opens: at(HOUR), due: at(2 * HOUR) }))).rows[0].id;
      const a = (await c.query("select visible_from from public.assignments where id = $1", [id])).rows[0];
      expect(Math.abs(a.visible_from.getTime() - before)).toBeLessThan(10_000);
    }));

  it("create homework keeps its copy", () =>
    withTx(async (c) => {
      const { t, s } = await people(c);
      await as(c, t);
      const msg = async (a: CreateArgs) => (await refused(c, CREATE_SQL, createParams([s], { kind: "homework", ...a })))?.message;
      expect(await msg({ visible: at(2 * DAY), due: at(DAY) })).toBe(MSG.hwOrder);
      expect(await msg({ visible: at(-2 * DAY), due: at(-DAY) })).toBe(MSG.hwPast);
    }));
});

describe("update_assignment: tests have their own copy", () => {
  it("update test before start: end before start -> testorder; show from after start -> testshow; end into the past -> testfuture; start and end moved later -> saved", () =>
    withTx(async (c) => {
      const { t, s } = await people(c);
      const a = await seedTest(c, HOUR, 2 * HOUR, 3 * HOUR);
      await assign(c, a, s);
      await as(c, t);
      expect((await updRefused(c, a, { due: at(90 * MIN) }))?.message).toBe(MSG.testorder);
      expect((await updRefused(c, a, { visible: at(5 * HOUR) }))?.message).toBe(MSG.testshow);
      expect((await updRefused(c, a, { due: at(-HOUR) }))?.message).toBe(MSG.testfuture);
      const opens = at(4 * HOUR);
      const due = at(6 * HOUR);
      await upd(c, a, { opens, due });
      const r = (await c.query("select opens_at, due_at from public.assignments where id = $1", [a])).rows[0];
      expect(r.opens_at.getTime()).toBe(opens.getTime());
      expect(r.due_at.getTime()).toBe(due.getTime());
    }));

  it("update running test: shortening the end -> running copy; extending -> saved", () =>
    withTx(async (c) => {
      const { t, s } = await people(c);
      const a = await seedTest(c, -2 * DAY, -HOUR, HOUR);
      await assign(c, a, s);
      await as(c, t);
      expect((await updRefused(c, a, { due: at(30 * MIN) }))?.message).toBe(MSG.running);
      const later = at(3 * HOUR);
      await upd(c, a, { due: later });
      const r = (await c.query("select due_at from public.assignments where id = $1", [a])).rows[0];
      expect(r.due_at.getTime()).toBe(later.getTime());
    }));
});

describe("delete_assignment: tests have their own copy", () => {
  it("delete test with a submission -> testdelete; delete homework with a submission -> homework copy; delete test without submissions -> gone", () =>
    withTx(async (c) => {
      const { t, s } = await people(c);
      const test = await seedTest(c, -2 * HOUR, -HOUR, HOUR);
      const hw = await seedAssignment(c, { title: "t_ct_hw" });
      const empty = await seedTest(c, HOUR, 2 * HOUR, 3 * HOUR);
      for (const x of [test, hw, empty]) await assign(c, x, s);
      await submit(c, test, s);
      await submit(c, hw, s);
      await as(c, t);
      const DEL = "select public.delete_assignment($1)";
      expect((await refused(c, DEL, [test]))?.message).toBe(MSG.testdelete);
      expect((await refused(c, DEL, [hw]))?.message).toBe(MSG.hwDelete);
      expect(await refused(c, DEL, [empty])).toBeUndefined();
      await c.query("reset role");
      expect((await c.query("select 1 from public.assignments where id = $1", [empty])).rows).toHaveLength(0);
      expect((await c.query("select 1 from public.assignments where id = any($1::uuid[])", [[test, hw]])).rows).toHaveLength(2);
    }));
});

type TeacherOp = "attach" | "replace";

// A (teacher) runs attach_file or replace_file on a running test's question and holds its locks.
// B (student) must finalize without ever waiting on a lock (carried j).
async function finalizeNotBlockedBy(op: TeacherOp) {
  let teacher = "";
  let student = "";
  let a = "";
  let qPath = "";
  let oldPath = "";
  let fileId = "";
  let sPath = "";
  await withCommitted(
    async (c, track) => {
      teacher = await seedUser(c, { role: "teacher", username: `t_ct_nk_${op}_teacher` });
      track.userIds.push(teacher);
      student = await seedUser(c, { role: "student", username: `t_ct_nk_${op}_student` });
      track.userIds.push(student);
      a = await seedAssignment(c, {
        kind: "test",
        title: `t_ct_nokeyupdate_${op}`,
        visible_from: at(-2 * HOUR).toISOString(),
        opens_at: at(-HOUR).toISOString(),
        due_at: at(DAY).toISOString(),
      });
      track.assignmentIds.push(a);
      await assign(c, a, student);
      if (op === "replace") {
        oldPath = `${a}/${randomUUID()}.pdf`;
        track.objects.push({ bucket: "questions", name: oldPath });
        fileId = (
          await c.query(
            `insert into public.assignment_files (assignment_id, purpose, original_name, object_path, size_bytes)
             values ($1,'question','q.pdf',$2,1) returning id`,
            [a, oldPath],
          )
        ).rows[0].id as string;
      }
      qPath = `${a}/${randomUUID()}.pdf`;
      await uploadObject(track, "questions", qPath);
      sPath = `${a}/${student}/${randomUUID()}.py`;
      await uploadObject(track, "submissions", sPath);
      await c.query("update storage.objects set owner_id = $1 where bucket_id = 'submissions' and name = $2", [student, sPath]);
    },
    async () => {
      const A = await session(); // teacher attaching or replacing a question, holding its locks
      const B = await session(); // student finalizing
      const O = await getPool().connect(); // observer
      try {
        await A.query("begin");
        await actAs(A, teacher);
        if (op === "attach") {
          await A.query("select public.attach_file('question', $1, $2, 'q.pdf')", [a, qPath]);
        } else {
          await A.query("select public.replace_file('question', $1, $2, 'q2.pdf')", [fileId, qPath]);
        }
        await B.query("begin");
        await actAs(B, student);
        const pid = (await B.query("select pg_backend_pid() as p")).rows[0].p as number;
        let sawLock = false;
        let stop = false;
        const watcher = (async () => {
          while (!stop) {
            const r = await O.query("select 1 from pg_stat_activity where pid = $1 and wait_event_type = 'Lock'", [pid]);
            if (r.rows.length) sawLock = true;
            await new Promise((r2) => setTimeout(r2, 50));
          }
        })();
        const finished = B.query("select public.finalize_submission($1,$2,'x.py')", [a, sPath]).then(
          () => "done",
          (e: Error) => `error: ${e.message}`,
        );
        const outcome = await Promise.race([finished, new Promise<string>((r) => setTimeout(() => r("waited"), 2000))]);
        stop = true;
        await watcher;
        await A.query("commit");
        await finished;
        expect(sawLock, `finalize must never wait on a lock held by ${op}_file`).toBe(false);
        expect(outcome, `finalize must complete within 2 s while ${op}_file is open`).toBe("done");
        await B.query("commit");
        const n = (await A.query("select count(*)::int as n from public.submissions where assignment_id = $1", [a])).rows[0].n;
        expect(n).toBe(1);
        const f = (await A.query("select object_path from public.assignment_files where assignment_id = $1", [a])).rows;
        expect(f).toEqual([{ object_path: qPath }]);
      } finally {
        await A.query("rollback").catch(() => {});
        await B.query("rollback").catch(() => {});
        A.release();
        B.release();
        O.release();
      }
    },
  );
}

describe("attach_file / replace_file lock mode (committed, two sessions)", () => {
  it("finalize during a running test is not blocked by attach_file", () => finalizeNotBlockedBy("attach"), 30000);
  it("finalize during a running test is not blocked by replace_file", () => finalizeNotBlockedBy("replace"), 30000);
});

// F2 (rulings R8, R9): a test's instructions stay in the DB until the student's own start, on every read path.
describe("test instructions are hidden until the student's own start", () => {
  const SECRET = "t_ct_secret_instructions";

  async function withInstructions(c: Tx, id: string, text: string) {
    await c.query("reset role");
    await c.query("update public.assignments set instructions = $2 where id = $1", [id, text]);
  }

  /** The student's direct table read: either refused (column privilege) or null. Never the text. */
  async function tableRead(c: Tx, id: string): Promise<string | null> {
    const e = await refused(c, "select instructions from public.assignments where id = $1", [id]);
    if (e) {
      expect(e.code).toBe("42501");
      return null;
    }
    return (await c.query("select instructions from public.assignments where id = $1", [id])).rows[0]?.instructions ?? null;
  }
  const viewRead = async (c: Tx, id: string) =>
    (await c.query("select instructions from public.student_items where assignment_id = $1", [id])).rows[0]?.instructions ?? null;
  const accessorRead = async (c: Tx, id: string) =>
    (await c.query("select public.assignment_instructions($1) as v", [id])).rows[0].v as string | null;

  it("before the student's start: no table, view, select-star or accessor read returns a test's instructions", () =>
    withTx(async (c) => {
      const { s } = await people(c);
      const test = await seedTest(c, -HOUR, HOUR, 2 * HOUR); // visible, not started
      await assign(c, test, s);
      await withInstructions(c, test, SECRET);
      await as(c, s);
      expect((await c.query("select title from public.student_items where assignment_id = $1", [test])).rows).toHaveLength(1);
      expect(await tableRead(c, test)).toBeNull();
      const star = await refused(c, "select * from public.assignments where id = $1", [test]);
      if (!star) {
        const row = (await c.query("select * from public.assignments where id = $1", [test])).rows[0];
        expect(row?.instructions ?? null).toBeNull();
      }
      expect(await viewRead(c, test)).toBeNull();
      expect(JSON.stringify((await c.query("select * from public.student_items where assignment_id = $1", [test])).rows)).not.toContain(SECRET);
      expect(JSON.stringify((await c.query("select * from public.student_assignment_facts where assignment_id = $1", [test])).rows)).not.toContain(SECRET);
      expect(await accessorRead(c, test)).toBeNull();
    }));

  it("from the student's start: the view and the accessor return the instructions", () =>
    withTx(async (c) => {
      const { s } = await people(c);
      const test = await seedTest(c, -2 * HOUR, -HOUR, HOUR); // running
      await assign(c, test, s);
      await withInstructions(c, test, SECRET);
      await as(c, s);
      expect(await viewRead(c, test)).toBe(SECRET);
      expect(await accessorRead(c, test)).toBe(SECRET);
    }));

  it("an opens_at_override later than the class start keeps them hidden while the class is running", () =>
    withTx(async (c) => {
      const { s } = await people(c);
      const other = await seedUser(c, { role: "student", username: "t_ct_student2" });
      const test = await seedTest(c, -2 * HOUR, -HOUR, 2 * HOUR); // class running
      await assign(c, test, s, { opens_at_override: at(HOUR).toISOString() });
      await assign(c, test, other);
      await withInstructions(c, test, SECRET);
      await as(c, s);
      expect(await tableRead(c, test)).toBeNull();
      expect(await viewRead(c, test)).toBeNull();
      expect(await accessorRead(c, test)).toBeNull();
      await as(c, other);
      expect(await viewRead(c, test)).toBe(SECRET);
      expect(await accessorRead(c, test)).toBe(SECRET);
    }));

  it("homework instructions are readable as before (view and accessor)", () =>
    withTx(async (c) => {
      const { s } = await people(c);
      const hw = await seedAssignment(c, { title: "t_ct_hw" });
      await assign(c, hw, s);
      await withInstructions(c, hw, "t_ct_hw_text");
      await as(c, s);
      expect(await viewRead(c, hw)).toBe("t_ct_hw_text");
      expect(await accessorRead(c, hw)).toBe("t_ct_hw_text");
    }));

  it("a student who cannot see the item gets null from the accessor", () =>
    withTx(async (c) => {
      const { s } = await people(c);
      const other = await seedUser(c, { role: "student", username: "t_ct_student2" });
      const hidden = await seedAssignment(c, { title: "t_ct_hw_hidden", visible_from: at(HOUR).toISOString(), opens_at: at(HOUR).toISOString() });
      const notMine = await seedAssignment(c, { title: "t_ct_hw_other" });
      await assign(c, hidden, s);
      await assign(c, notMine, other);
      await withInstructions(c, hidden, SECRET);
      await withInstructions(c, notMine, SECRET);
      await as(c, s);
      expect(await accessorRead(c, hidden)).toBeNull();
      expect(await accessorRead(c, notMine)).toBeNull();
      await as(c, null);
      expect((await refused(c, "select public.assignment_instructions($1)", [hidden]))?.code).toBe("42501");
    }));

  it("authenticated has no SELECT on assignments.instructions; every other column stays readable", () =>
    withTx(async (c) => {
      const r = (
        await c.query(
          `select column_name, has_column_privilege('authenticated', 'public.assignments', column_name, 'select') as ok
           from information_schema.columns where table_schema = 'public' and table_name = 'assignments' order by column_name`,
        )
      ).rows as { column_name: string; ok: boolean }[];
      for (const x of r) expect(x.ok, x.column_name).toBe(x.column_name !== "instructions");
    }));

  it("the teacher reads a test's instructions before the start (accessor and student_items)", () =>
    withTx(async (c) => {
      const { t, s } = await people(c);
      const test = await seedTest(c, HOUR, 2 * HOUR, 3 * HOUR); // not even visible yet
      await assign(c, test, s);
      await withInstructions(c, test, SECRET);
      await as(c, t);
      expect(await accessorRead(c, test)).toBe(SECRET);
      expect(await viewRead(c, test)).toBe(SECRET);
      const r = (await c.query("select id, title, max_marks, visible_from, opens_at, due_at, solution_unlocked_for_all from public.assignments where id = $1", [test])).rows;
      expect(r).toHaveLength(1);
    }));
});
