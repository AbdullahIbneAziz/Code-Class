import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { actAs, assign, closePool, seedAssignment, seedUser, withTx } from "./helpers";

// Carried (t): clean-up deletes unreferenced objects whose newest stamp (created_at / updated_at) is more than
// 1 hour old. attach_file, replace_file (via check_file_object) and finalize_submission refuse any object whose
// newest stamp is more than 50 minutes old, so a file clean-up has picked can never become live.

afterAll(closePool);

type Tx = Parameters<Parameters<typeof withTx>[0]>[0];

const UPLOAD = "That upload wasn't found. Please try again.";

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

/**
 * Inserts a storage object (as postgres) with created_at / updated_at = clock_timestamp() minus the given
 * intervals (null = SQL null). Stamps are set on INSERT: storage.objects has a BEFORE UPDATE trigger
 * (update_objects_updated_at) that resets updated_at to now(), so an UPDATE cannot backdate it.
 */
async function seedAged(
  c: Tx,
  bucket: string,
  name: string,
  created: string | null,
  updated: string | null,
  ownerId?: string,
) {
  await c.query("reset role");
  await c.query(
    `insert into storage.objects (bucket_id, name, owner_id, metadata, created_at, updated_at)
     values ($1, $2, $3, jsonb_build_object('size', 100::bigint),
       case when $4::interval is null then null else clock_timestamp() - $4::interval end,
       case when $5::interval is null then null else clock_timestamp() - $5::interval end)`,
    [bucket, name, ownerId ?? null, created, updated],
  );
}

/** Teacher + lecture; returns ids. Leaves the role as postgres. */
async function lectureFixture(c: Tx) {
  const t = await seedUser(c, { role: "teacher", username: "t_teacher" });
  const l = (await c.query("insert into public.lectures (title) values ('t_lec') returning id")).rows[0].id as string;
  return { t, l };
}

async function lectureObject(c: Tx, l: string, created: string | null, updated: string | null) {
  const p = `${l}/${randomUUID()}.py`;
  await seedAged(c, "lectures", p, created, updated);
  return p;
}

const ATTACH = "select public.attach_file('lecture', $1, $2, 'a.py') as id";
const ATTACH_Q = "select public.attach_file('question', $1, $2, 'q.ipynb') as id";
const REPLACE = "select public.replace_file('lecture', $1, $2, 'b.py')";
const FIN = "select public.finalize_submission($1,$2,$3) as id";

describe("attach age guard (carried t)", () => {
  it("attach_file refuses an object older than 50 minutes", () =>
    withTx(async (c) => {
      const { t, l } = await lectureFixture(c);
      const old = await lectureObject(c, l, "2 hours", "2 hours");
      const justOver = await lectureObject(c, l, "50 minutes 2 seconds", "50 minutes 2 seconds");
      await actAs(c, t);
      expect((await refused(c, ATTACH, [l, old]))?.message).toBe(UPLOAD);
      expect((await refused(c, ATTACH, [l, justOver]))?.message).toBe(UPLOAD);
      expect((await c.query("select 1 from public.lecture_files where lecture_id = $1", [l])).rowCount).toBe(0);

      // Assignment buckets (questions) go through the same check.
      await c.query("reset role");
      const a = await seedAssignment(c);
      const q = `${a}/${randomUUID()}.ipynb`;
      await seedAged(c, "questions", q, "51 minutes", "51 minutes");
      await actAs(c, t);
      expect((await refused(c, ATTACH_Q, [a, q]))?.message).toBe(UPLOAD);
    }));

  it("replace_file and finalize_submission refuse it too", () =>
    withTx(async (c) => {
      const { t, l } = await lectureFixture(c);
      const fresh = await lectureObject(c, l, "1 minute", "1 minute");
      const old = await lectureObject(c, l, "51 minutes", "51 minutes");
      await actAs(c, t);
      const fileId = (await c.query(ATTACH, [l, fresh])).rows[0].id as string;
      expect((await refused(c, REPLACE, [fileId, old]))?.message).toBe(UPLOAD);
      const row = (await c.query("select object_path from public.lecture_files where id = $1", [fileId])).rows[0];
      expect(row.object_path).toBe(fresh);

      await c.query("reset role");
      const s = await seedUser(c, { role: "student", username: "t_student" });
      const a = await seedAssignment(c);
      await assign(c, a, s);
      const p = `${a}/${s}/${randomUUID()}.ipynb`;
      await seedAged(c, "submissions", p, "51 minutes", "51 minutes", s);
      await actAs(c, s);
      expect((await refused(c, FIN, [a, p, "hw.ipynb"]))?.message).toBe(UPLOAD);
      expect((await c.query("select 1 from public.submissions where assignment_id = $1", [a])).rowCount).toBe(0);
    }));

  it("a fresh object is still accepted, just inside the 50-minute boundary too", () =>
    withTx(async (c) => {
      const { t, l } = await lectureFixture(c);
      const fresh = await lectureObject(c, l, "0 seconds", "0 seconds");
      const inside = await lectureObject(c, l, "49 minutes 50 seconds", "49 minutes 50 seconds");
      const replacement = await lectureObject(c, l, "49 minutes 50 seconds", "49 minutes 50 seconds");
      await actAs(c, t);
      const id1 = (await c.query(ATTACH, [l, fresh])).rows[0].id as string;
      expect(id1).toBeTruthy();
      const id2 = (await c.query(ATTACH, [l, inside])).rows[0].id as string;
      await c.query(REPLACE, [id2, replacement]);
      const row = (await c.query("select object_path from public.lecture_files where id = $1", [id2])).rows[0];
      expect(row.object_path).toBe(replacement);

      await c.query("reset role");
      const s = await seedUser(c, { role: "student", username: "t_student" });
      const a = await seedAssignment(c);
      await assign(c, a, s);
      const p = `${a}/${s}/${randomUUID()}.ipynb`;
      await seedAged(c, "submissions", p, "49 minutes 50 seconds", "49 minutes 50 seconds", s);
      await actAs(c, s);
      const sub = (await c.query(FIN, [a, p, "hw.ipynb"])).rows[0].id as string;
      expect(sub).toBeTruthy();
    }));

  it("uses the newer of created_at / updated_at, and a missing created_at counts as new (as clean-up does)", () =>
    withTx(async (c) => {
      const { t, l } = await lectureFixture(c);
      const touched = await lectureObject(c, l, "3 hours", "5 minutes");
      const noStamp = await lectureObject(c, l, null, null);
      await actAs(c, t);
      expect((await c.query(ATTACH, [l, touched])).rows[0].id).toBeTruthy();
      expect((await c.query(ATTACH, [l, noStamp])).rows[0].id).toBeTruthy();
    }));

  it("re-finalizing the already-submitted path stays idempotent after 50 minutes", () =>
    withTx(async (c) => {
      const s = await seedUser(c, { role: "student", username: "t_student" });
      const a = await seedAssignment(c);
      await assign(c, a, s);
      const p = `${a}/${s}/${randomUUID()}.ipynb`;
      await seedAged(c, "submissions", p, "2 hours", "2 hours", s);
      // A live submission row already points at the (old) object, as after a finalize 2 hours ago.
      const id = (
        await c.query(
          `insert into public.submissions (assignment_id, student_id, original_name, object_path, size_bytes, submitted_at, revision)
           values ($1, $2, 'hw.ipynb', $3, 100, now() - interval '2 hours', 1) returning id`,
          [a, s, p],
        )
      ).rows[0].id as string;
      await actAs(c, s);
      expect((await c.query(FIN, [a, p, "hw.ipynb"])).rows[0].id).toBe(id);
    }));
});
