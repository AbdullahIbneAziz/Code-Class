# CodeClass Phase 5A (Per-Student Exceptions) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The teacher can give one student a personal deadline (homework), a personal window (class test), or excuse them, and clear it again, from the item's page. Everything downstream (late flag, counts, averages, questions, uploads, solution access, the marking gate) follows that student's own times.

**Architecture:** One new database function `set_exception` (the only write path to the override columns, §6.3 RLS table) plus a teacher form on each student's row of the homework and test detail pages. The views, policies and functions that read the overrides already exist since Phase 1–4, so no reader changes. First, the duplicated page blocks are pulled into shared components (carried p) so the form is added once.

**Tech Stack:** Next.js 16.4.6 (App Router, server actions), Supabase Postgres (RLS, `SECURITY DEFINER` functions), Tailwind v4, Vitest (unit, db, api), Playwright (e2e).

**Spec:** `ARCHITECTURE.md` §3.1 T9, §4.4, §4.6, §4.8, §6.3 (RLS table: `assignment_students` writes only via `set_assignment_students` / `set_exception`), §9.3 (function list: `set_exception(assignment_id, student_id, opens_override, due_override, excused)`), §16 row 5 ("Handle a pretend sick day"), §17 ("Changing an exception after submission … late flag, counts, averages and solution access all update correctly"). Research notes for this plan: `.superpowers/research/phase5-*.md` (git-ignored).

**Scope (Phase 5 is split into three plans by the teacher, 1 Dec 2026):**
- **In (5A):** `set_exception`; the exception form on the teacher homework and test pages; carried (a), (p), (q).
- **Out → 5B (data housekeeping):** per-student export (ZIP: CSV summary + latest submitted files), `deactivated_at` + the 12-month deletion list, Delete (erase everything, export offered first, typed-username confirmation), file clean-up, carried (e), (k).
- **Out → 5C (look and feel):** dark mode, phone layout.
- **Out:** in-app notices to families (WhatsApp stays the channel, §2.2). "Rename" in the §16 Phase 5 row is already built (Phase 1, Students page).

**Decisions recorded for this phase**

1. **`set_exception(p_assignment_id uuid, p_student_id uuid, p_opens_override timestamptz, p_due_override timestamptz, p_excused boolean) returns void`** sets the student's **whole** exception state at once. `null` override = use the class time. "Clear exception" = `(null, null, false)`.
2. **Lock order:** assignment `FOR SHARE` (as `save_mark`; serialises with `update_assignment` / `set_assignment_students` / `delete_assignment`, not with `finalize_submission`'s KEY SHARE), then that one `assignment_students` row `FOR UPDATE` (serialises with `finalize_submission` and `save_mark` on that student). No clock read: no rule here depends on "now" (§4.6: allowed at any time, including after the original deadline).
3. **Rules (all refusals `P0001`, exact copy in Global Constraints):**
   - not assigned (no row) → `notassigned`;
   - homework with `p_opens_override` not null → `hwstart` (homework opens = show-from, §8.2);
   - homework: `p_due_override <= visible_from` → existing homework order copy;
   - test: `coalesce(p_opens_override, opens_at) < visible_from` → existing `testshow` (**carried a**);
   - test: `coalesce(p_opens_override, opens_at) >= coalesce(p_due_override, due_at)` → existing `testorder`;
   - no "in the past" checks, and earlier-than-class is allowed (§4.8: an earlier homework deadline after submissions is "Use a per-student exception instead").
   - A deactivated student may still be given an exception (tidying up); an unassigned one may not.
4. **Carried (q)** is already true in the DB: `save_mark` refuses a test before the student's **effective** end (`coalesce(due_at_override, due_at)`, migration 20261025000007:60). Task 2 pins it with a test, including an exception set *after* the teacher opened the form; (q) is then closed.
5. **Teacher sees overrides** by reading `assignment_students` (teacher has `select` via policy) in `getHomeworkForTeacher`; `student_items` is **not** changed.
6. **Form per student row** (not one item-level "[Exceptions…]" dialog as in the §6.2 sketch): each `<li>` of Student status gets a `<details>` **`Exception…`**. Homework: **`Personal deadline`** (`<UkDateTimeField name="due">`). Test: **`Personal start`** (`name="start"`) and **`Personal end`** (`name="end"`). Both: checkbox **`Excused (doesn't count)`**, hint **`Leave a time blank to use the class time.`**, buttons **`Save exception`** / **`Clear exception`**, status **`Exception saved.`** / **`Exception cleared.`**
7. **Row summary** when an override exists: homework `Exception: deadline <UkTime teacher>`; test `Exception: starts <UkTime teacher> · ends <UkTime teacher>` (the non-overridden end shows the class time). Excused is already shown by `itemLabel` (`Excused`).
8. **Students see no extra notice.** Their pages already use effective times (`student_items`); the teacher tells the family on WhatsApp (§2.2).
9. **Removing then re-adding a student loses their exception** (`set_assignment_students` deletes the row; pinned by `tests/db/assignments.test.ts:423`). Kept; the README says so.
10. **Shared components (carried p), moved without behaviour change:** `src/components/StudentStatusList.tsx` (teacher), `src/components/QuestionList.tsx` and `src/components/SubmitPanel.tsx` (student). `SubmitPanel` keeps `item: Omit<StudentItem, "instructions">`.
11. **Migration:** one forward-only file `supabase/migrations/20261201000001_set_exception.sql`. Live needs **19** migrations after this phase, ending `20261201000002_visible_guards.sql` (ruling P3).
12. **Deploy:** at most **1** production deploy for 5A. The live `npm run db:push` and the push to `main` each need the teacher's explicit go-ahead at that moment.

## Global Constraints

Still in force (from Phase 4):
- **Test database:** every suite (db, api, e2e, committed) runs against **`codeclass-test`** via `.env.test.local` (`tests/env.ts` refuses the live ref). Never print `.env.local` or `.env.test.local`. e2e starts its own dev server on port 3100.
  - Apply migrations to the test DB with `npm run db:push:test`. Never run `npm run db:push` (live) inside a task.
  - After a suite, `npm run test:sweep` reports 0 leftovers, or removes them.
- **Test data:** `t_` names. Dates are relative to now (`Date.now() ± n * HOUR`), **each instant computed once** and reused for both the seed and the expectation. Register cleanup (`trackAssignmentTitle`, `trackFolder`, `trackObject`) **before** creating anything; e2e specs use `cleanupAfterAll()` (R3). Lists shared with other data are asserted by the test's own rows, never by totals. **No real student names** anywhere (public repo). Never touch `miraz`.
- **Migrations** are forward-only and date-prefixed. Never edit an applied one (R8). When replacing a function, copy its latest definition exactly and change only what the task names. Re-state `revoke … from public, anon` / `grant … to authenticated`.
- **Tables:** no `INSERT`/`UPDATE`/`DELETE` grant to `anon`/`authenticated`; the whole-schema guard in `tests/db/access.test.ts` stays green. **`assignments`:** `authenticated` has column-level SELECT on every column except `instructions`; read instructions only via `assignment_instructions(id)` or `student_items`; never `select *` from `assignments` with a user client (carried r).
- **Functions:** `SECURITY DEFINER` and `SET search_path = ''`. Check `public.is_teacher()` first (`42501`).
- **Global lock order:** `assignments` → `assignment_students` → `submissions` → `t := clock_timestamp()` once. Modes: `finalize_submission` KEY SHARE; `save_mark` **and `set_exception` (new)** SHARE; `update_assignment` / `set_assignment_students` / `unlock_solution_for_all` / `attach_file` / `replace_file` (assignment parents) NO KEY UPDATE; `delete_assignment` UPDATE.
- **Refusals:** rule refusals raise `P0001` with the exact copy, shown through `rpcErrorMessage`. Teacher actions use `teacherClient()`.
- **Admin boundary:** no file under `src/` imports `src/lib/supabase/admin.ts` or `src/lib/accounts/admin-client.ts` beyond the existing allowlist.
- **Next.js 16:** read the relevant guide in `node_modules/next/dist/docs/` before writing pages, actions or client components (AGENTS.md). `params` and `searchParams` are Promises. `createServerSupabase()` does **not** call `connection()`; code that reads the clock calls `await connection()` itself first and reads it as `new Date().getTime()` (lint `react-hooks/purity` rejects `Date.now()` in components). No `connection()` in layouts (R2, R7).
- **Client props reach the browser:** never pass `instructions` (or any field a student mustn't see yet) to a `"use client"` component.
- **Forms:** `onSubmit` + `startTransition`, so a refusal keeps the typed values. Submit buttons are disabled until `useHydrated()` is true. Zone choice on the clock-change night works as in `TestForm` / `HomeworkForm` (`readUkField`, `zoneChoice`).
- **UK time:** display with `<UkTime>` (`teacher` adds BD time). Day and clock logic go only through `src/lib/time/uk.ts`. Copy marked exact is verbatim. English only.
- **Numbers:** counts and averages come only from `student_progress`, and per-item facts only from `student_items`.
- **Reuse, not copies** (Decision 12 of Phase 4): a second copy of a logic or markup block is a review finding.
- **Server time decides; the page only displays.**

**DB refusal copy (exact):**

| Key | Message | Raised by |
|---|---|---|
| notassigned *(new)* | `That student isn't on this item.` | set_exception |
| hwstart *(new)* | `Homework has no start time. Set a personal deadline instead.` | set_exception |
| hworder *(existing)* | `The deadline must be after the 'show from' time.` | set_exception (homework) |
| testshow *(existing)* | `The 'show from' time can't be after the start time.` | set_exception (test start before show-from, carried a) |
| testorder *(existing)* | `The end time must be after the start time.` | set_exception (test) |

## Review Focus

1. **A personal test window that starts before the class start** (allowed if not before show-from). That student gets the questions, the upload form and the countdown on their own times while the class is still Upcoming; others don't. Test: Task 4 e2e `a student whose personal window starts earlier sees the test running while the class is upcoming`.
2. **An exception changed after the student submitted** (extend past a late submission, then excuse, then un-excuse). Late flag, counts, averages and solution access follow each change (§17). Test: Task 2 db `changing an exception after submission updates is_late, progress counts and averages, and can_read_solution`.
3. **The teacher has the mark form open while an exception reopens that student's test window.** Saving the mark is refused with the existing test-marking copy and the mark is not stored. Test: Task 2 db `save_mark is refused after set_exception moves the student's end into the future` (closes carried q).
4. **A personal deadline typed for the clock-change night** (repeated 1–2 AM in late October). The form asks BST/GMT, as the homework form does, and stores the chosen instant. Test: Task 3 e2e `a personal deadline in the repeated hour asks for BST or GMT and saves the chosen time`.
5. **Clearing an exception after the class deadline has passed** for a student who never submitted. They go back to `Missed` and the item counts as 0% again. Test: Task 3 e2e `clearing an exception after the class deadline shows the student as Missed again`.

## File map

```
supabase/migrations/20261201000001_set_exception.sql     (Task 2)
tests/db/exceptions.test.ts                               (Task 2)
src/components/StudentStatusList.tsx                      (Task 1; Task 3 adds the exception slot)
src/components/QuestionList.tsx                           (Task 1)
src/components/SubmitPanel.tsx                            (Task 1, moved from src/app/(student)/homework/[id]/)
src/components/ExceptionForm.tsx                          (Task 3, client)
src/actions/exceptions.ts                                 (Task 3)
src/lib/homework/types.ts, queries.ts                     (Task 3: overrides on TeacherHomeworkDetail)
src/app/teacher/homework/[id]/page.tsx                    (Tasks 1, 3)
src/app/teacher/tests/[id]/page.tsx                       (Tasks 1, 4)
src/app/(student)/homework/[id]/page.tsx, tests/[id]/page.tsx (Task 1)
tests/e2e/exceptions-homework.spec.ts                     (Task 3)
tests/e2e/exceptions-test.spec.ts                         (Task 4)
README.md, Total Project Introduction.md, supabase/project-settings.md, docs/superpowers/carried-requirements.md (Task 5)
```

---

### Task 1: Shared components (carried p)

**Files:**
- Create: `src/components/StudentStatusList.tsx`, `src/components/QuestionList.tsx`, `src/components/SubmitPanel.tsx`
- Modify: `src/app/teacher/homework/[id]/page.tsx`, `src/app/teacher/tests/[id]/page.tsx`, `src/app/(student)/homework/[id]/page.tsx`, `src/app/(student)/tests/[id]/page.tsx`
- Delete: `src/app/(student)/homework/[id]/SubmitPanel.tsx`

**Interfaces:**
- Produces:
  - `<StudentStatusList students: StudentItem[] markGate: "always" | "afterOwnEnd" nowMs: number />` (server component). Renders the existing `Student status` `<section>` exactly: one `<li aria-label={studentName}>` per student with `{name}{inactive}: {itemLabel}`, `Submitted <UkTime teacher>`, `Marked …`, then `<MarkForm>` when `markGate === "always"` or `hasPassed`-equivalent `nowMs >= Date.parse(s.effectiveDueAt)`, else `Mark after the test ends.` Task 3 adds an optional `exceptions` prop.
  - `<QuestionList files: FileRow[] headingId?: string />`: the existing `Questions` section (empty state `No question files.`); with `headingId`, the `<section aria-labelledby>` / `<h2 id>` pair the test page uses today.
  - `<SubmitPanel>`: same props and output as today, new path.
- [ ] **Step 1:** No new tests: this is a move. Record the baseline: `npm run test:e2e -- homework-student test-page marking-homework tests-teacher-edit submit marks-student` → PASS.
- [ ] **Step 2:** Create the three components from the existing blocks; replace both copies in each page; delete the old `SubmitPanel.tsx`. The test page's `hasPassed` gate becomes `markGate="afterOwnEnd"` with the page's existing `nowMs` (read after `connection()`).
- [ ] **Step 3:** Same e2e command → PASS; `npm run lint && npm test` → PASS; `grep -rn "Student status" src/app` finds no section markup (only component use).
- [ ] **Step 4:** Mark (p) DONE in `carried-requirements.md`. **Commit** `refactor: share StudentStatusList, QuestionList and SubmitPanel (carried p)`

---

### Task 2: `set_exception` (DB)

**Files:**
- Create: `supabase/migrations/20261201000001_set_exception.sql`, `tests/db/exceptions.test.ts`

**Interfaces:**
- Produces: `public.set_exception(p_assignment_id uuid, p_student_id uuid, p_opens_override timestamptz, p_due_override timestamptz, p_excused boolean) returns void` per Decisions 1–3; `revoke … from public, anon; grant execute … to authenticated`.

- [ ] **Step 1: Write the failing tests** (`withTx`, `seedUser`, `seedAssignment`, `assign`, `actAs`; times relative to the DB clock):
  - `only the teacher can set an exception` → a student gets `42501`.
  - `refusals`: unassigned student → `notassigned`; homework with an opens override → `hwstart`; homework due override ≤ visible_from → `hworder`; test start override before visible_from → `testshow` (carried a); test start ≥ end (override vs override, override vs class end, class start vs override end) → `testorder`.
  - `a homework deadline can be moved later or earlier, including after the original deadline`; `a test window can be moved later, earlier (not before show-from) or only its end changed`; `clear resets to the class times and un-excuses`; `a deactivated assigned student can be given an exception`.
  - `the only write path`: as the teacher, a direct `update public.assignment_students` is refused (no grant).
  - `changing an exception after submission updates is_late, progress counts and averages, and can_read_solution` (Review Focus 2): seed homework due −1 h, a submission at −30 min (late), a mark 5/10, a solution file. Assert via `student_items` / `student_progress` / `can_read_solution` as the student after each of the following, and that the mark stays 5/10 throughout (§4.6): due override +1 h (on time; solution hidden until +1 h); excused (out of counts and averages; solution visible after own deadline); un-excused and override cleared (late again, counted).
  - `excusing a student who never submitted removes Missed from counts; clearing it after the deadline shows Missed again`.
  - *committed* `save_mark is refused after set_exception moves the student's end into the future` (Review Focus 3, carried q): finished test, submission, teacher session A reads revision; teacher session B `set_exception` end +1 h and commits; A `save_mark` → the existing test-marking refusal; mark stays null.
  - *committed* `set_exception waits for update_assignment and does not block finalize_submission`: A `update_assignment` holding NO KEY UPDATE → B `set_exception` waits (`waitUntilBlocked`); separately A `set_exception` holding → C `finalize_submission` for a **different** student completes within 2 s.
- [ ] **Step 2:** `npx vitest run tests/db/exceptions.test.ts` → FAIL (function missing).
- [ ] **Step 3:** Write the migration; `npm run db:push:test`.
- [ ] **Step 4:** `npm run test:db` (all, incl. the whole-schema guard) → PASS.
- [ ] **Step 5:** Mark (a) and (q) DONE in `carried-requirements.md`. **Commit** `feat(db): set_exception for personal deadlines, windows and excusing (carried a, q)`

---

### Task 3: Exception form on the homework page

**Files:**
- Create: `src/components/ExceptionForm.tsx`, `src/actions/exceptions.ts`, `tests/e2e/exceptions-homework.spec.ts`
- Modify: `src/lib/homework/types.ts`, `src/lib/homework/queries.ts`, `src/components/StudentStatusList.tsx`, `src/app/teacher/homework/[id]/page.tsx`

**Interfaces:**
- Consumes: `set_exception` (Task 2), `StudentStatusList` (Task 1), `readUkField` / `<UkDateTimeField>` (zone choice), `teacherClient()`, `rpcErrorMessage`.
- Produces:
  - `TeacherHomeworkDetail.overrides: Record<string, { opensOverride: string | null; dueOverride: string | null }>` keyed by student id, read from `assignment_students` (named columns) in `getHomeworkForTeacher`.
  - `ExceptionFormState = { ok: true; message: "Exception saved." | "Exception cleared." } | { ok: false; message: string; zoneChoice?: ("start" | "end" | "due")[] } | null`
  - `setExceptionAction(fd: FormData): Promise<ExceptionFormState>`: reads `assignmentId`, `studentId`, `kind`, optional `due` (homework) or `start` / `end` (test), `excused` (checkbox), and `clear` (when `"1"`: calls `(null, null, false)`). Calls `set_exception`. Revalidates `/teacher`, `/teacher/marking`, and `/teacher/homework/{id}` or `/teacher/tests/{id}` by kind.
  - `<ExceptionForm assignmentId studentId kind current: { opensOverride; dueOverride; excused } />` (client): Decision 6 labels; fields pre-filled from `current`.
  - `StudentStatusList` gains optional `exceptions?: { assignmentId: string; kind: "homework" | "test"; overrides: TeacherHomeworkDetail["overrides"] }`; when given, each row shows the Decision 7 summary and `<ExceptionForm>`.
- [ ] **Step 1: Write the failing tests** (`exceptions-homework.spec.ts`; teacher + two students via `makeTestUser`; homework seeded by admin, titles registered first):
  - `extending a late student's deadline makes their submission on time`: homework due −1 h, student A submitted at −30 min (`Late`); teacher opens `Exception…` on A, sets Personal deadline +1 day, `Save exception` → `Exception saved.`, row shows `Exception: deadline …` and A's label is on time; DB `due_at_override` set; student B unchanged.
  - `excusing removes the homework from the student's pending list and averages`: student logs in, sees it pending; teacher ticks `Excused (doesn't count)` and saves; student's home no longer lists it, `/homework/{id}` shows `You've been excused from this homework. It doesn't count.`
  - `clearing an exception after the class deadline shows the student as Missed again` (Review Focus 5).
  - `a refused exception keeps the typed values`: homework show-from +2 h; Personal deadline +1 h → alert `The deadline must be after the 'show from' time.`, the typed date stays.
  - `a personal deadline in the repeated hour asks for BST or GMT and saves the chosen time` (Review Focus 4): type the last Sunday of next October 01:30 (computed, not a fixed year) → BST/GMT radios appear; choose GMT → DB instant is 01:30 GMT.
- [ ] **Step 2:** `npm run test:e2e -- exceptions-homework` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `npm run test:e2e -- exceptions-homework marking-homework homework-teacher marks-student` → PASS; `npm run lint && npm test` → PASS.
- [ ] **Step 5: Commit** `feat: per-student exceptions on the homework page`

---

### Task 4: Exceptions on the test page ("pretend sick day")

**Files:**
- Create: `tests/e2e/exceptions-test.spec.ts`
- Modify: `src/app/teacher/tests/[id]/page.tsx`

**Interfaces:**
- Consumes: Task 3's `ExceptionForm`, `setExceptionAction`, `StudentStatusList` `exceptions` prop, `overrides`.
- Produces: the test page passes `exceptions={{ assignmentId, kind: "test", overrides }}`; nothing new.
- [ ] **Step 1: Write the failing tests** (`exceptions-test.spec.ts`; tests seeded by admin with a question file via `adminSeedQuestion`):
  - `pretend sick day: a missed test is moved to a new window for one student` (§16 row 5): test ended −1 h, student A never submitted (`Missed`); teacher sets A's Personal start +1 min and Personal end +1 h → `Exception: starts … · ends …`. As A: `/tests/{id}` is Upcoming, then (after the start) Running with the question download, the countdown and the upload form; A uploads `t_answer.ipynb` → `Submitted · On time`. Student B still sees `This test has closed.`
  - `a student whose personal window starts earlier sees the test running while the class is upcoming` (Review Focus 1): class starts +2 h; A's Personal start −5 min, Personal end +1 h → A sees questions and the upload form; B sees Upcoming with no questions.
  - `the teacher can't mark a student whose personal end hasn't passed`: class ended, A's Personal end +1 h, A submitted → A's row shows `Mark after the test ends.`; B's row shows the mark form.
  - `a personal start before the show-from time is refused`: alert `The 'show from' time can't be after the start time.`, typed values stay.
- [ ] **Step 2:** `npm run test:e2e -- exceptions-test` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `npm run test:e2e -- exceptions-test test-page test-clock tests-teacher-edit marking` → PASS; `npm run lint && npm test` → PASS.
- [ ] **Step 5: Commit** `feat: per-student test windows (pretend sick day)`

---

### Task 5: Full run, docs, deploy, live checks

**Files:**
- Modify: `README.md`, `Total Project Introduction.md`, `supabase/project-settings.md`, `docs/superpowers/carried-requirements.md`

- [ ] **Step 1: Full local run.** `npm run lint && npm test && npm run test:db && npm run test:api && npm run test:e2e` → all PASS; `npm run build` → succeeds; `npm run test:sweep` → 0 left.
- [ ] **Step 2: Docs.**
  - **README (for the teacher):** "Phase 5A (current)"; an *Exceptions* section: where `Exception…` is, personal deadline vs personal window, excusing, clearing, "a blank time means the class time", that removing then re-adding a student loses their exception, and that the family is told on WhatsApp.
  - **`Total Project Introduction.md`:** Phase 4 live (fix the stale "deploying" lines), Phase 5A current, 5B and 5C next.
  - **`project-settings.md`:** a restore needs migrations through `20261201000002_visible_guards.sql` (**19**).
  - **`carried-requirements.md`:** (a), (p), (q) DONE with file names; (e), (k) moved to 5B.

  Commit `docs: Phase 5A README, restore list, carried requirements`.
- [ ] **Step 3: Deploy once**, only after the teacher says go (Decision 12): `npm run db:push` (live: 19 migrations, ending `20261201000002_visible_guards.sql`; this applies 2 migrations), then `git checkout main && git merge --ff-only <branch> && git push origin main`; wait for the Netlify deploy of that commit to be `ready`.
- [ ] **Step 4: Live checks.** `ALLOW_LIVE_DB=1 BASE_URL=https://codeclass-tuition.netlify.app npx playwright test exceptions-homework exceptions-test marking test-page login` → PASS; `curl -sI https://codeclass-tuition.netlify.app/login` shows the security headers; live sweep `ALLOW_LIVE_DB=1 npm run -s test:sweep -- --live` → 0; `miraz` unchanged.
- [ ] **Step 5:** Record the deploy and live-check result in the README. Commit `docs: Phase 5A deploy record` (it rides with the next deploy).

---

## Done when

- Every suite passes locally against `codeclass-test`, and the 5A e2e specs pass against `https://codeclass-tuition.netlify.app`.
- On the live site, with `t_` accounts, the "pretend sick day" works end to end: a student who missed a test gets a new personal window, sees the questions and uploads in it, and is marked after their own end; a late homework becomes on time after an extension; an excused item leaves the student's pending list and averages, and clearing the exception brings it back.
- Carried (a), (p) and (q) are done. At most 1 production deploy was used. No real student data exists anywhere.
