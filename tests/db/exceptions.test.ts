import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import type pg from "pg";
import { withCommitted, session, uploadObject, waitUntilBlocked } from "./committed";
import { actAs, assign, closePool, getPool, seedAssignment, seedUser, withTx } from "./helpers";

afterAll(closePool);

type Tx = Parameters<Parameters<typeof withTx>[0]>[0];

const MIN = 60e3;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

const MSG = {
  teacher: "Teacher access required.",
  gone: "That item no longer exists.",
  notassigned: "That student isn't on this item.",
  hwstart: "Homework has no start time. Set a personal deadline instead.",
  hworder: "The deadline must be after the 'show from' time.",
  testshow: "The 'show from' time can't be after the start time.",
  testorder: "The end time must be after the start time.",
  testopen: "This test is still running. Mark it after it ends.",
};

const SET = "select public.set_exception($1,$2,$3,$4,$5)";
const SAVE = "select public.save_mark($1,$2,$3,$4)";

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

async function people(c: Tx) {
  await c.query("reset role");
  const t = await seedUser(c, { role: "teacher", username: "t_ex_teacher" });
  const s = await seedUser(c, { role: "student", username: "t_ex_student" });
  return { t, s };
}

/** Homework: opens_at equals visible_from. */
const seedHw = (c: Tx, now: number, v: number, d: number, title = "t_ex_hw") =>
  seedAssignment(c, {
    kind: "homework",
    title,
    visible_from: new Date(now + v).toISOString(),
    opens_at: new Date(now + v).toISOString(),
    due_at: new Date(now + d).toISOString(),
  });

const seedTest = (c: Tx, now: number, v: number, o: number, d: number) =>
  seedAssignment(c, {
    kind: "test",
    title: "t_ex_test",
    visible_from: new Date(now + v).toISOString(),
    opens_at: new Date(now + o).toISOString(),
    due_at: new Date(now + d).toISOString(),
  });

async function row(c: Tx, a: string, s: string) {
  await c.query("reset role");
  return (
    await c.query(
      "select opens_at_override, due_at_override, excused from public.assignment_students where assignment_id = $1 and student_id = $2",
      [a, s],
    )
  ).rows[0] as { opens_at_override: Date | null; due_at_override: Date | null; excused: boolean };
}

const ms = (d: Date | null) => (d === null ? null : d.getTime());

async function setEx(c: Tx, t: string, a: string, s: string, opens: Date | null, due: Date | null, excused: boolean) {
  await as(c, t);
  await c.query(SET, [a, s, opens, due, excused]);
}

async function submitAt(c: Tx, a: string, s: string, when: Date): Promise<string> {
  await c.query("reset role");
  return (
    await c.query(
      `insert into public.submissions (assignment_id, student_id, original_name, object_path, size_bytes, submitted_at, revision)
       values ($1, $2, 't.py', $3, 10, $4, 1) returning id`,
      [a, s, `${a}/${s}/${randomUUID()}.py`, when],
    )
  ).rows[0].id as string;
}

/**
 * Everything the student sees about item `a`, read as the student in one round trip: the student_items row,
 * can_read_solution, and their own student_progress row (zeros when the view has no row, carried g).
 */
async function studentView(c: Tx, s: string, a: string) {
  await as(c, s);
  const r = (
    await c.query(
      `select i.action_state, i.is_excused, i.is_late, i.has_submission, i.mark, i.effective_due_at,
              public.can_read_solution($2) as can_read_solution,
              coalesce(p.submitted, 0) as submitted, coalesce(p.late, 0) as late,
              coalesce(p.missed, 0) as missed, coalesce(p.pending, 0) as pending, p.hw_avg_pct
       from public.student_items i
       left join public.student_progress p on p.student_id = i.student_id
       where i.student_id = $1 and i.assignment_id = $2`,
      [s, a],
    )
  ).rows[0];
  return { ...r, counts: [r.submitted, r.late, r.missed, r.pending], avg: r.hw_avg_pct === null ? null : Number(r.hw_avg_pct) };
}

async function solutionFile(c: Tx, a: string) {
  await c.query("reset role");
  await c.query(
    `insert into public.assignment_files (assignment_id, purpose, original_name, object_path, size_bytes)
     values ($1, 'solution', 's.py', $2, 1)`,
    [a, `${a}/${randomUUID()}.py`],
  );
}

describe("set_exception", () => {
  it("only the teacher can set an exception", () =>
    withTx(async (c) => {
      const now = await dbNow(c);
      const { s } = await people(c);
      const off = await seedUser(c, { role: "teacher", username: "t_ex_off", isActive: false });
      const a = await seedHw(c, now, -2 * DAY, DAY);
      await assign(c, a, s);
      const due = new Date(now + 2 * DAY);
      for (const who of [s, off]) {
        await as(c, who);
        const e = await refused(c, SET, [a, s, null, due, false]);
        expect(e?.code).toBe("42501");
        expect(e?.message).toBe(MSG.teacher);
      }
      await as(c, null);
      expect((await refused(c, SET, [a, s, null, due, false]))?.code).toBe("42501");
      const r = await row(c, a, s);
      expect(r.due_at_override).toBeNull();
      expect(r.excused).toBe(false);
      const p = (
        await c.query(
          `select has_function_privilege('anon', 'public.set_exception(uuid,uuid,timestamptz,timestamptz,boolean)', 'execute') as anon,
                  has_function_privilege('authenticated', 'public.set_exception(uuid,uuid,timestamptz,timestamptz,boolean)', 'execute') as auth,
                  p.prosecdef, p.proconfig
           from pg_proc p where p.oid = 'public.set_exception(uuid,uuid,timestamptz,timestamptz,boolean)'::regprocedure`,
        )
      ).rows[0];
      expect(p.anon).toBe(false);
      expect(p.auth).toBe(true);
      expect(p.prosecdef).toBe(true);
      expect(p.proconfig).toContain('search_path=""');
    }));

  it("refusals", () =>
    withTx(async (c) => {
      const now = await dbNow(c);
      const { t, s } = await people(c);
      const other = await seedUser(c, { role: "student", username: "t_ex_other" });
      const hwV = now - 2 * DAY;
      const hw = await seedHw(c, now, -2 * DAY, DAY);
      const tV = now + HOUR;
      const tO = now + 2 * HOUR;
      const tD = now + 3 * HOUR;
      const test = await seedTest(c, now, HOUR, 2 * HOUR, 3 * HOUR);
      await assign(c, hw, s);
      await assign(c, test, s);
      await as(c, t);
      const msg = async (a: string, who: string, o: number | null, d: number | null, ex = false) => {
        const e = await refused(c, SET, [a, who, o === null ? null : new Date(o), d === null ? null : new Date(d), ex]);
        if (e) expect(e.code, e.message).toBe("P0001");
        return e?.message;
      };

      // Not assigned, or no such item.
      expect(await msg(hw, other, null, now + 2 * DAY)).toBe(MSG.notassigned);
      expect(await msg(hw, other, null, null, true)).toBe(MSG.notassigned);
      expect(await msg(randomUUID(), s, null, now + 2 * DAY)).toBe(MSG.gone);

      // Homework: no start override; the deadline must be after show-from.
      expect(await msg(hw, s, hwV, now + 2 * DAY)).toBe(MSG.hwstart);
      expect(await msg(hw, s, now, null)).toBe(MSG.hwstart);
      expect(await msg(hw, s, hwV, null, true)).toBe(MSG.hwstart);
      expect(await msg(hw, s, null, hwV)).toBe(MSG.hworder);
      expect(await msg(hw, s, null, hwV - MIN)).toBe(MSG.hworder);
      expect(await msg(hw, s, null, hwV + MIN)).toBeUndefined();

      // Test: the start may not be before show-from (carried a); equal is fine.
      expect(await msg(test, s, tV - MIN, null)).toBe(MSG.testshow);
      expect(await msg(test, s, tV - MIN, tD + HOUR)).toBe(MSG.testshow);
      expect(await msg(test, s, tV, null)).toBeUndefined();

      // Test: start must be before end, whichever side is overridden.
      expect(await msg(test, s, tO + 30 * MIN, tO + 30 * MIN)).toBe(MSG.testorder);
      expect(await msg(test, s, tO + 30 * MIN, tO + 10 * MIN)).toBe(MSG.testorder);
      expect(await msg(test, s, tD, null)).toBe(MSG.testorder);
      expect(await msg(test, s, tD + HOUR, null)).toBe(MSG.testorder);
      expect(await msg(test, s, null, tO)).toBe(MSG.testorder);
      expect(await msg(test, s, null, tO - MIN)).toBe(MSG.testorder);

      // A refused call changes nothing.
      const r = await row(c, test, s);
      expect(ms(r.opens_at_override)).toBe(tV);
      expect(r.due_at_override).toBeNull();
      expect((await row(c, hw, other)) ?? null).toBeNull();
    }), 90000);

  it("a homework deadline can be moved later or earlier, including after the original deadline", () =>
    withTx(async (c) => {
      const now = await dbNow(c);
      const { t, s } = await people(c);
      const a = await seedHw(c, now, -2 * DAY, -HOUR); // the class deadline has passed
      await assign(c, a, s);
      const later = new Date(now + DAY);
      await setEx(c, t, a, s, null, later, false);
      let r = await row(c, a, s);
      expect(ms(r.due_at_override)).toBe(later.getTime());
      expect(r.opens_at_override).toBeNull();
      expect(r.excused).toBe(false);
      const earlier = new Date(now - 3 * HOUR); // earlier than the class deadline, still after show-from
      await setEx(c, t, a, s, null, earlier, false);
      r = await row(c, a, s);
      expect(ms(r.due_at_override)).toBe(earlier.getTime());
      const future = await seedHw(c, now, -DAY, DAY, "t_ex_hw2");
      await assign(c, future, s);
      const sooner = new Date(now + HOUR);
      await setEx(c, t, future, s, null, sooner, false);
      expect(ms((await row(c, future, s)).due_at_override)).toBe(sooner.getTime());
    }));

  it("a test window can be moved later, earlier (not before show-from) or only its end changed", () =>
    withTx(async (c) => {
      const now = await dbNow(c);
      const { t, s } = await people(c);
      const a = await seedTest(c, now, HOUR, 3 * HOUR, 4 * HOUR);
      await assign(c, a, s);

      const lo = new Date(now + 5 * HOUR);
      const ld = new Date(now + 6 * HOUR);
      await setEx(c, t, a, s, lo, ld, false);
      let r = await row(c, a, s);
      expect([ms(r.opens_at_override), ms(r.due_at_override)]).toEqual([lo.getTime(), ld.getTime()]);

      const eo = new Date(now + HOUR); // = show-from
      const ed = new Date(now + 2 * HOUR);
      await setEx(c, t, a, s, eo, ed, false);
      r = await row(c, a, s);
      expect([ms(r.opens_at_override), ms(r.due_at_override)]).toEqual([eo.getTime(), ed.getTime()]);

      const endOnly = new Date(now + 5 * HOUR);
      await setEx(c, t, a, s, null, endOnly, false);
      r = await row(c, a, s);
      expect([ms(r.opens_at_override), ms(r.due_at_override)]).toEqual([null, endOnly.getTime()]);

      // A finished test can be reopened for one student (no "in the past" checks).
      const done = await seedTest(c, now, -3 * HOUR, -2 * HOUR, -HOUR);
      await assign(c, done, s);
      const reopen = new Date(now + HOUR);
      await setEx(c, t, done, s, null, reopen, false);
      expect(ms((await row(c, done, s)).due_at_override)).toBe(reopen.getTime());
    }));

  it("clear resets to the class times and un-excuses", () =>
    withTx(async (c) => {
      const now = await dbNow(c);
      const { t, s } = await people(c);
      const a = await seedTest(c, now, HOUR, 2 * HOUR, 3 * HOUR);
      await assign(c, a, s, {
        opens_at_override: new Date(now + 4 * HOUR).toISOString(),
        due_at_override: new Date(now + 5 * HOUR).toISOString(),
        excused: true,
      });
      await setEx(c, t, a, s, null, null, false);
      expect(await row(c, a, s)).toEqual({ opens_at_override: null, due_at_override: null, excused: false });
      await setEx(c, t, a, s, null, null, true);
      expect(await row(c, a, s)).toEqual({ opens_at_override: null, due_at_override: null, excused: true });
    }));

  it("a deactivated assigned student can be given an exception", () =>
    withTx(async (c) => {
      const now = await dbNow(c);
      const { t } = await people(c);
      const off = await seedUser(c, { role: "student", username: "t_ex_inactive", isActive: false });
      const a = await seedHw(c, now, -2 * DAY, -HOUR);
      await assign(c, a, off);
      const due = new Date(now + DAY);
      await setEx(c, t, a, off, null, due, true);
      const r = await row(c, a, off);
      expect(ms(r.due_at_override)).toBe(due.getTime());
      expect(r.excused).toBe(true);
    }));

  it("the only write path: the teacher can't update assignment_students directly", () =>
    withTx(async (c) => {
      const now = await dbNow(c);
      const { t, s } = await people(c);
      const a = await seedHw(c, now, -2 * DAY, DAY);
      await assign(c, a, s);
      await as(c, t);
      const e = await refused(
        c,
        "update public.assignment_students set excused = true, due_at_override = now() + interval '2 days' where assignment_id = $1 and student_id = $2",
        [a, s],
      );
      expect(e?.code).toBe("42501");
      expect(await row(c, a, s)).toEqual({ opens_at_override: null, due_at_override: null, excused: false });
    }));

  it("changing an exception after submission updates is_late, progress counts and averages, and can_read_solution", () =>
    withTx(async (c) => {
      const now = await dbNow(c);
      const { t, s } = await people(c);
      // The item under test: deadline 1 h ago, submitted 30 min ago (late), marked 5/10, with a solution.
      const a = await seedHw(c, now, -2 * DAY, -HOUR);
      await assign(c, a, s);
      const sub = await submitAt(c, a, s, new Date(now - 30 * MIN));
      await solutionFile(c, a);
      // A second, on-time item marked 8/10 keeps the progress row and makes the average move.
      const b = await seedHw(c, now, -2 * DAY, -HOUR, "t_ex_hw_other");
      await assign(c, b, s);
      const subB = await submitAt(c, b, s, new Date(now - 2 * HOUR));
      await as(c, t);
      await c.query(SAVE, [sub, 1, 5, null]);
      await c.query(SAVE, [subB, 1, 8, null]);

      // Before any exception: late, counted, solution readable (own deadline passed, submitted).
      let v = await studentView(c, s, a);
      expect([v.action_state, v.is_late, Number(v.mark)]).toEqual(["done", true, 5]);
      expect(v.counts).toEqual([2, 1, 0, 0]); // submitted, late, missed, pending
      expect(v.avg).toBe(65);
      expect(v.can_read_solution).toBe(true);

      // Deadline moved to +1 h: on time; solution hidden until the new deadline.
      const plus1 = new Date(now + HOUR);
      await setEx(c, t, a, s, null, plus1, false);
      v = await studentView(c, s, a);
      expect([v.action_state, v.is_late, Number(v.mark)]).toEqual(["done", false, 5]);
      expect(ms(v.effective_due_at)).toBe(plus1.getTime());
      expect(v.counts).toEqual([2, 0, 0, 0]);
      expect(v.avg).toBe(65);
      expect(v.can_read_solution).toBe(false);

      // Excused (deadline still +1 h): out of counts and averages; solution still waits for the own deadline.
      await setEx(c, t, a, s, null, plus1, true);
      v = await studentView(c, s, a);
      expect([v.action_state, v.is_excused, Number(v.mark)]).toEqual(["excused", true, 5]);
      expect(v.counts).toEqual([1, 0, 0, 0]);
      expect(v.avg).toBe(80);
      expect(v.can_read_solution).toBe(false);

      // Excused on the class deadline (passed): solution visible.
      await setEx(c, t, a, s, null, null, true);
      v = await studentView(c, s, a);
      expect([v.action_state, Number(v.mark)]).toEqual(["excused", 5]);
      expect(v.counts).toEqual([1, 0, 0, 0]);
      expect(v.avg).toBe(80);
      expect(v.can_read_solution).toBe(true);

      // Un-excused and override cleared: late again, counted again.
      await setEx(c, t, a, s, null, null, false);
      v = await studentView(c, s, a);
      expect([v.action_state, v.is_excused, v.is_late, Number(v.mark)]).toEqual(["done", false, true, 5]);
      expect(v.counts).toEqual([2, 1, 0, 0]);
      expect(v.avg).toBe(65);
      expect(v.can_read_solution).toBe(true);
    }), 90000);

  it("excusing a student who never submitted removes Missed from counts; clearing it after the deadline shows Missed again", () =>
    withTx(async (c) => {
      const now = await dbNow(c);
      const { t, s } = await people(c);
      const a = await seedHw(c, now, -2 * DAY, -HOUR);
      await assign(c, a, s);
      // An on-time, marked 10/10 item keeps the progress row.
      const b = await seedHw(c, now, -2 * DAY, -HOUR, "t_ex_hw_other");
      await assign(c, b, s);
      const subB = await submitAt(c, b, s, new Date(now - 2 * HOUR));
      await as(c, t);
      await c.query(SAVE, [subB, 1, 10, null]);

      let v = await studentView(c, s, a);
      expect(v.action_state).toBe("missed");
      expect(v.counts).toEqual([1, 0, 1, 0]); // submitted, late, missed, pending
      expect(v.avg).toBe(50);

      await setEx(c, t, a, s, null, null, true);
      v = await studentView(c, s, a);
      expect(v.action_state).toBe("excused");
      expect(v.counts).toEqual([1, 0, 0, 0]);
      expect(v.avg).toBe(100);

      // A personal deadline in the future: pending, not missed.
      await setEx(c, t, a, s, null, new Date(now + HOUR), false);
      v = await studentView(c, s, a);
      expect(v.action_state).toBe("pending");
      expect(v.counts).toEqual([1, 0, 0, 1]);
      expect(v.avg).toBe(100);

      // Cleared after the class deadline: Missed again, and it counts as 0 % again.
      await setEx(c, t, a, s, null, null, false);
      v = await studentView(c, s, a);
      expect(v.action_state).toBe("missed");
      expect(v.counts).toEqual([1, 0, 1, 0]);
      expect(v.avg).toBe(50);
    }), 90000);
});

// Carried (a) at read time (ruling P3): set_exception checks show-from only when it writes, but update_assignment can
// later move show-from past a personal start or deadline. can_upload_now and can_read_solution must still say no
// while the item is hidden (migration 20261201000002_visible_guards.sql).
describe("no upload or solution before show-from, whatever the personal window", () => {
  async function canUpload(c: Tx, s: string, a: string): Promise<boolean> {
    await as(c, s);
    return (await c.query("select public.can_upload_now($1) as v", [a])).rows[0].v as boolean;
  }

  async function canReadSolution(c: Tx, who: string, a: string): Promise<boolean> {
    await as(c, who);
    return (await c.query("select public.can_read_solution($1) as v", [a])).rows[0].v as boolean;
  }

  /** The student's own storage insert, through the submissions_student_insert policy. */
  async function storageInsert(c: Tx, s: string, a: string) {
    await as(c, s);
    return refused(c, "insert into storage.objects (bucket_id, name, owner_id) values ('submissions', $1, $2)", [
      `${a}/${s}/${randomUUID()}.py`,
      s,
    ]);
  }

  it("a test whose show-from moved after a personal start: no upload until show-from, then upload again", () =>
    withTx(async (c) => {
      const now = await dbNow(c);
      const { t, s } = await people(c);
      const show = new Date(now + 10 * MIN);
      const a = await seedTest(c, now, 10 * MIN, 20 * MIN, 2 * HOUR);
      await assign(c, a, s);
      // The personal start equals show-from, then the teacher moves show-from (and the class start) later.
      await setEx(c, t, a, s, show, null, false);
      await as(c, t);
      await c.query("select public.update_assignment($1,'t_ex_test',null,10,$2,$3,null)", [a, new Date(now + HOUR), new Date(now + 90 * MIN)]);
      expect(ms((await row(c, a, s)).opens_at_override)).toBe(show.getTime());

      // The clock passes the personal start while show-from is still ahead (simulated by moving the start back).
      await c.query("reset role");
      await c.query("update public.assignment_students set opens_at_override = $3 where assignment_id = $1 and student_id = $2", [
        a,
        s,
        new Date(now - MIN),
      ]);
      expect(await canUpload(c, s, a)).toBe(false);
      expect((await storageInsert(c, s, a))?.code).toBe("42501");

      // Show-from reached: uploads are allowed again.
      await c.query("reset role");
      await c.query("update public.assignments set visible_from = $2 where id = $1", [a, new Date(now - 2 * MIN)]);
      expect(await canUpload(c, s, a)).toBe(true);
      expect(await storageInsert(c, s, a)).toBeUndefined();
    }), 90000);

  it("a homework whose show-from moved past a personal deadline: no solution while hidden", () =>
    withTx(async (c) => {
      const now = await dbNow(c);
      const { s } = await people(c);
      const s2 = await seedUser(c, { role: "student", username: "t_ex_student2" });
      const a = await seedHw(c, now, HOUR, 2 * DAY);
      await assign(c, a, s, { due_at_override: new Date(now - HOUR).toISOString() });
      await assign(c, a, s2, { due_at_override: new Date(now - HOUR).toISOString(), excused: true });
      await solutionFile(c, a);
      await c.query("update public.assignments set solution_unlocked_for_all = true where id = $1", [a]);
      expect(await canReadSolution(c, s, a)).toBe(false);
      expect(await canReadSolution(c, s2, a)).toBe(false);
      expect(await canUpload(c, s, a)).toBe(false);

      await c.query("reset role");
      await c.query("update public.assignments set visible_from = $2, opens_at = $2 where id = $1", [a, new Date(now - 2 * HOUR)]);
      expect(await canReadSolution(c, s, a)).toBe(true);
      expect(await canReadSolution(c, s2, a)).toBe(true);
    }), 90000);

  it("visible items are unchanged", () =>
    withTx(async (c) => {
      const now = await dbNow(c);
      const { t, s } = await people(c);
      const done = await seedHw(c, now, -2 * DAY, -HOUR, "t_ex_hw_done");
      await assign(c, done, s);
      await submitAt(c, done, s, new Date(now - 2 * HOUR));
      await solutionFile(c, done);
      const open = await seedHw(c, now, -DAY, DAY, "t_ex_hw_open");
      await assign(c, open, s);
      const running = await seedTest(c, now, -2 * HOUR, -HOUR, HOUR);
      await assign(c, running, s);
      const ex = await seedHw(c, now, -DAY, DAY, "t_ex_hw_ex");
      await assign(c, ex, s, { excused: true });
      const early = await seedTest(c, now, -2 * HOUR, HOUR, 2 * HOUR);
      await assign(c, early, s, { opens_at_override: new Date(now - HOUR).toISOString() });

      expect(await canReadSolution(c, s, done)).toBe(true);
      expect(await canReadSolution(c, s, open)).toBe(false);
      expect(await canUpload(c, s, done)).toBe(true);
      expect(await canUpload(c, s, open)).toBe(true);
      expect(await canUpload(c, s, running)).toBe(true);
      expect(await canUpload(c, s, ex)).toBe(false);
      expect(await canUpload(c, s, early)).toBe(true);
      expect(await canReadSolution(c, t, done)).toBe(true);
    }), 90000);
});

describe("update_assignment keeps exceptions coherent (QA Q10)", () => {
  const UPD = "select public.update_assignment($1,$2,null,10,$3,$4,$5)";
  const EXC = {
    testwin: (n: string) => `This would leave ${n} with a personal end time that isn't after their start. Change or remove their exception first.`,
    hwwin: (n: string) =>
      `This would leave ${n} with a personal deadline that isn't after the 'show from' time. Change or remove their exception first.`,
    hwext: (n: string) => `The new deadline isn't before ${n} personal deadline. Change or remove their exception first.`,
    testext: (n: string) => `The new end time isn't before ${n} personal end time. Change or remove their exception first.`,
  };
  const d = (x: number | null) => (x === null ? null : new Date(x));

  async function times(c: Tx, a: string) {
    await c.query("reset role");
    const r = (await c.query("select visible_from, opens_at, due_at from public.assignments where id = $1", [a])).rows[0];
    return [ms(r.visible_from), ms(r.opens_at), ms(r.due_at)];
  }

  it("(a) a test moved earlier than a student's personal start is refused", () =>
    withTx(async (c) => {
      const now = await dbNow(c);
      const { t, s } = await people(c);
      const a = await seedTest(c, now, HOUR, 2 * HOUR, 3 * HOUR); // like 10:00-11:00
      await assign(c, a, s);
      await setEx(c, t, a, s, new Date(now + 2.5 * HOUR), null, false); // personal start 10:30
      const before = await times(c, a);
      await as(c, t);
      // Moved to 09:00-10:00: the personal window would be 10:30-10:00.
      const e = await refused(c, UPD, [a, "t_ex_test", d(now + HOUR), d(now + HOUR), d(now + 2 * HOUR)]);
      expect(e?.code).toBe("P0001");
      expect(e?.message).toBe(EXC.testwin("1 student"));
      expect(await times(c, a)).toEqual(before);
      // Equal start and end is empty too.
      await as(c, t);
      const e2 = await refused(c, UPD, [a, "t_ex_test", null, null, d(now + 2.5 * HOUR)]);
      expect(e2?.message).toBe(EXC.testwin("1 student"));
    }), 90000);

  it("(b) a homework deadline moved past a student's extension is refused", () =>
    withTx(async (c) => {
      const now = await dbNow(c);
      const { t, s } = await people(c);
      const s2 = await seedUser(c, { role: "student", username: "t_ex_student2" });
      const a = await seedHw(c, now, -DAY, DAY); // class deadline "Thursday"
      await assign(c, a, s);
      await assign(c, a, s2);
      await setEx(c, t, a, s, null, new Date(now + 2 * DAY), false); // extension to "Friday"
      await as(c, t);
      // Class deadline to "Saturday": the extended student would have the earliest deadline.
      let e = await refused(c, UPD, [a, "t_ex_hw", null, null, d(now + 3 * DAY)]);
      expect(e?.code).toBe("P0001");
      expect(e?.message).toBe(EXC.hwext("1 student's"));
      // The same moment as the extension is refused too.
      e = await refused(c, UPD, [a, "t_ex_hw", null, null, d(now + 2 * DAY)]);
      expect(e?.message).toBe(EXC.hwext("1 student's"));
      // Two extended students: the count, not the names.
      await setEx(c, t, a, s2, null, new Date(now + 2 * DAY + HOUR), false);
      await as(c, t);
      e = await refused(c, UPD, [a, "t_ex_hw", null, null, d(now + 3 * DAY)]);
      expect(e?.message).toBe(EXC.hwext("2 students'"));
      expect((await times(c, a))[2]).toBe(now + DAY);
    }), 90000);

  it("a running test's end extended to or past a student's extra time is refused", () =>
    withTx(async (c) => {
      const now = await dbNow(c);
      const { t, s } = await people(c);
      const a = await seedTest(c, now, -2 * HOUR, -HOUR, HOUR); // running
      await assign(c, a, s);
      await setEx(c, t, a, s, null, new Date(now + 2 * HOUR), false); // extra time
      await as(c, t);
      let e = await refused(c, UPD, [a, "t_ex_test", null, null, d(now + 3 * HOUR)]);
      expect(e?.code).toBe("P0001");
      expect(e?.message).toBe(EXC.testext("1 student's"));
      e = await refused(c, UPD, [a, "t_ex_test", null, null, d(now + 2 * HOUR)]);
      expect(e?.message).toBe(EXC.testext("1 student's"));
      expect((await times(c, a))[2]).toBe(now + HOUR);
      // Still before the extra time: allowed.
      await as(c, t);
      expect(await refused(c, UPD, [a, "t_ex_test", null, null, d(now + 90 * MIN)])).toBeUndefined();
      expect((await times(c, a))[2]).toBe(now + 90 * MIN);
    }), 90000);

  it("an excused student's stale exception doesn't block a class edit", () =>
    withTx(async (c) => {
      const now = await dbNow(c);
      const { t, s } = await people(c);
      const hw = await seedHw(c, now, HOUR, DAY);
      await assign(c, hw, s);
      await c.query(
        "update public.assignment_students set due_at_override = $3, excused = true where assignment_id = $1 and student_id = $2",
        [hw, s, new Date(now + 2 * HOUR)],
      );
      await as(c, t);
      // Show-from past the personal deadline (empty window) and the deadline past it (overtaken): both allowed.
      expect(await refused(c, UPD, [hw, "t_ex_hw", d(now + 3 * HOUR), null, d(now + 2 * DAY)])).toBeUndefined();
      expect(await times(c, hw)).toEqual([now + 3 * HOUR, now + 3 * HOUR, now + 2 * DAY]);
      const test = await seedTest(c, now, -2 * HOUR, -HOUR, HOUR);
      await assign(c, test, s);
      await c.query(
        "update public.assignment_students set due_at_override = $3, excused = true where assignment_id = $1 and student_id = $2",
        [test, s, new Date(now + 2 * HOUR)],
      );
      await as(c, t);
      expect(await refused(c, UPD, [test, "t_ex_test", null, null, d(now + 3 * HOUR)])).toBeUndefined();
      expect((await times(c, test))[2]).toBe(now + 3 * HOUR);
    }), 90000);

  it("a homework show-from moved past a personal deadline is refused", () =>
    withTx(async (c) => {
      const now = await dbNow(c);
      const { t, s } = await people(c);
      const a = await seedHw(c, now, HOUR, DAY);
      await assign(c, a, s);
      await setEx(c, t, a, s, null, new Date(now + 2 * HOUR), false); // an earlier personal deadline
      await as(c, t);
      const e = await refused(c, UPD, [a, "t_ex_hw", d(now + 3 * HOUR), null, null]);
      expect(e?.code).toBe("P0001");
      expect(e?.message).toBe(EXC.hwwin("1 student"));
    }), 90000);

  it("edits that leave every exception coherent still succeed", () =>
    withTx(async (c) => {
      const now = await dbNow(c);
      const { t, s } = await people(c);
      const s2 = await seedUser(c, { role: "student", username: "t_ex_student2" });
      // Homework: a later deadline still before the extension, and a deliberately earlier personal deadline.
      const hw = await seedHw(c, now, -DAY, DAY);
      await assign(c, hw, s);
      await assign(c, hw, s2);
      await setEx(c, t, hw, s, null, new Date(now + 3 * DAY), false);
      await setEx(c, t, hw, s2, null, new Date(now + HOUR), false);
      await as(c, t);
      expect(await refused(c, UPD, [hw, "t_ex_hw_renamed", null, null, d(now + 2 * DAY)])).toBeUndefined();
      expect(await times(c, hw)).toEqual([now - DAY, now - DAY, now + 2 * DAY]);
      // Test: a personal start that is still inside the moved window.
      const test = await seedTest(c, now, HOUR, 2 * HOUR, 3 * HOUR);
      await assign(c, test, s);
      await setEx(c, t, test, s, new Date(now + 2.5 * HOUR), null, false);
      await as(c, t);
      expect(await refused(c, UPD, [test, "t_ex_test", d(now + HOUR), d(now + 90 * MIN), d(now + 4 * HOUR)])).toBeUndefined();
      expect(await times(c, test)).toEqual([now + HOUR, now + 90 * MIN, now + 4 * HOUR]);
      // A title-only edit is never blocked.
      await as(c, t);
      expect(await refused(c, UPD, [test, "t_ex_test2", null, null, null])).toBeUndefined();
    }), 90000);
});

// ---------------------------------------------------------------- committed, two sessions

const pidOf = async (cl: pg.PoolClient) => (await cl.query("select pg_backend_pid() as p")).rows[0].p as number;
const settle = (p: Promise<unknown>) =>
  p.then(
    () => undefined,
    (e: Error) => e,
  );

describe("set_exception locks (committed, two sessions)", () => {
  it("save_mark is refused after set_exception moves the student's end into the future (carried q)", async () => {
    let teacher = "";
    let student = "";
    let a = "";
    let sub = "";
    await withCommitted(
      async (c, track) => {
        teacher = await seedUser(c, { role: "teacher", username: "t_ex_c_teacher" });
        track.userIds.push(teacher);
        student = await seedUser(c, { role: "student", username: "t_ex_c_student" });
        track.userIds.push(student);
        const now = ((await c.query("select now() as n")).rows[0].n as Date).getTime();
        a = await seedAssignment(c, {
          kind: "test",
          title: "t_ex_committed_q",
          visible_from: new Date(now - 3 * HOUR).toISOString(),
          opens_at: new Date(now - 2 * HOUR).toISOString(),
          due_at: new Date(now - HOUR).toISOString(),
        });
        track.assignmentIds.push(a);
        await assign(c, a, student);
        sub = (
          await c.query(
            `insert into public.submissions (assignment_id, student_id, original_name, object_path, size_bytes, submitted_at, revision)
             values ($1, $2, 't.py', $3, 10, now() - interval '90 minutes', 1) returning id`,
            [a, student, `${a}/${student}/${randomUUID()}.py`],
          )
        ).rows[0].id as string;
      },
      async () => {
        const A = await session(); // teacher with the mark form open
        const B = await session(); // teacher setting the exception
        try {
          await A.query("begin");
          await actAs(A, teacher);
          const rev = (await A.query("select revision from public.submissions where id = $1", [sub])).rows[0].revision as number;
          expect(rev).toBe(1);

          await B.query("begin");
          await actAs(B, teacher);
          const end = (await B.query("select clock_timestamp() + interval '1 hour' as e")).rows[0].e as Date;
          await B.query(SET, [a, student, null, end, false]);
          await B.query("commit");

          const e = await settle(A.query(SAVE, [sub, rev, 5, null]));
          expect((e as { code?: string } | undefined)?.code).toBe("P0001");
          expect(e?.message).toBe(MSG.testopen);
          await A.query("rollback");
          const r = (await A.query("select mark, marked_at from public.submissions where id = $1", [sub])).rows[0];
          expect(r.mark).toBeNull();
          expect(r.marked_at).toBeNull();
        } finally {
          await A.query("rollback").catch(() => {});
          await B.query("rollback").catch(() => {});
          A.release();
          B.release();
        }
      },
    );
  }, 30000);

  it("set_exception waits for update_assignment and does not block finalize_submission", async () => {
    let teacher = "";
    let s1 = "";
    let s2 = "";
    let a = "";
    let path2 = "";
    await withCommitted(
      async (c, track) => {
        teacher = await seedUser(c, { role: "teacher", username: "t_ex_c_teacher" });
        track.userIds.push(teacher);
        s1 = await seedUser(c, { role: "student", username: "t_ex_c_s1" });
        track.userIds.push(s1);
        s2 = await seedUser(c, { role: "student", username: "t_ex_c_s2" });
        track.userIds.push(s2);
        const now = ((await c.query("select now() as n")).rows[0].n as Date).getTime();
        a = await seedAssignment(c, {
          kind: "homework",
          title: "t_ex_committed_locks",
          visible_from: new Date(now - DAY).toISOString(),
          opens_at: new Date(now - DAY).toISOString(),
          due_at: new Date(now + DAY).toISOString(),
        });
        track.assignmentIds.push(a);
        await assign(c, a, s1);
        await assign(c, a, s2);
        path2 = `${a}/${s2}/${randomUUID()}.py`;
        await uploadObject(track, "submissions", path2);
        await c.query("update storage.objects set owner_id = $1 where bucket_id = 'submissions' and name = $2", [s2, path2]);
      },
      async () => {
        const A = await session();
        const B = await session();
        const O = await getPool().connect(); // observer
        try {
          // 1. update_assignment holds the assignment FOR NO KEY UPDATE: set_exception (FOR SHARE) waits.
          await A.query("begin");
          await actAs(A, teacher);
          await A.query("select public.update_assignment($1,'t_ex_committed_locks2',null,10,null,null,null)", [a]);
          await B.query("begin");
          await actAs(B, teacher);
          const pidB = await pidOf(B);
          const due = (await B.query("select clock_timestamp() + interval '2 days' as d")).rows[0].d as Date;
          const pending = settle(B.query(SET, [a, s1, null, due, false]));
          await waitUntilBlocked(pidB);
          await A.query("commit");
          expect(await pending).toBeUndefined();
          await B.query("commit");
          const r = (await A.query("select due_at_override from public.assignment_students where assignment_id = $1 and student_id = $2", [a, s1])).rows[0];
          expect(r.due_at_override.getTime()).toBe(due.getTime());

          // 2. set_exception holds its locks: another student's finalize_submission never waits.
          await A.query("begin");
          await actAs(A, teacher);
          await A.query(SET, [a, s1, null, null, true]);
          await B.query("begin");
          await actAs(B, s2);
          const pidC = await pidOf(B);
          let sawLock = false;
          let stop = false;
          const watcher = (async () => {
            while (!stop) {
              const w = await O.query("select 1 from pg_stat_activity where pid = $1 and wait_event_type = 'Lock'", [pidC]);
              if (w.rows.length) sawLock = true;
              await new Promise((r2) => setTimeout(r2, 50));
            }
          })();
          const finished = B.query("select public.finalize_submission($1,$2,'x.py')", [a, path2]).then(
            () => "done",
            (e: Error) => `error: ${e.message}`,
          );
          const outcome = await Promise.race([finished, new Promise<string>((r2) => setTimeout(() => r2("waited"), 10_000))]);
          stop = true;
          await watcher;
          await A.query("commit");
          await finished;
          expect(sawLock, "finalize must never wait on a lock held by set_exception").toBe(false);
          expect(outcome, "finalize must complete within 2 s while set_exception is open").toBe("done");
          await B.query("rollback");
          const x = (await A.query("select excused from public.assignment_students where assignment_id = $1 and student_id = $2", [a, s1])).rows[0];
          expect(x.excused).toBe(true);
        } finally {
          await A.query("rollback").catch(() => {});
          await B.query("rollback").catch(() => {});
          A.release();
          B.release();
          O.release();
        }
      },
    );
  }, 30000);
});
