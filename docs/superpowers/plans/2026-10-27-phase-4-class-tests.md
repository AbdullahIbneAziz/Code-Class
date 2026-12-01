# CodeClass Phase 4 (Class Tests) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:**
- The teacher creates, schedules, edits, deletes and marks class tests.
- Students see a test's title and window before it starts, but no questions.
- During the window they download the questions and upload answers, with a server-timed countdown and warnings at 10, 5 and 1 minutes.
- At the end time the test closes completely.
- After that they see their mark, the feedback and the solution under §4.4.

**Architecture:** The database already enforces every test rule:
- `can_see_assignment` / `can_read_question` hide questions before the start time (§4.3);
- `can_upload_now` and `finalize_submission` close uploads at the end time;
- `update_assignment` applies the §4.8 test rows;
- `save_mark` refuses marking before the end time;
- the views give per-student `effective_opens_at` / `effective_due_at`.

Phase 4 therefore adds one small migration for carried item (j) and test-specific refusal copy, plus the pages. Every page that shows a phase (upcoming, running or finished) reads the clock on the server after `connection()`. The browser countdown is display only. It is corrected by the server's clock, and the database still decides.

**Tech Stack:** As Phase 3. Next.js 16.4 (`proxy.ts`, `cacheComponents`, `partialPrefetching`), `@supabase/ssr`, `supabase-js` v2, `tus-js-client`, Vitest, `pg`, Playwright, Supabase CLI. No new dependencies. UK time goes only through `src/lib/time/uk.ts` (pure `Intl`).

**Spec:** [ARCHITECTURE.md](../../../ARCHITECTURE.md) (v2.2, §4.5 updated 26 Oct 2026). Section numbers (§) refer to it.
- **Carried requirements:** [carried-requirements.md](../carried-requirements.md), items (j), (l), (m), (n), (o).
- **Style reference:** [Phase 3 plan](2026-10-25-phase-3-marking-progress.md).

**Branch:** `phase-4-class-tests`, created from `main` @ `9656b5b`.

**Scope:**
- **In:** §16 row 4: the test window, questions hidden before the start, the hard close, the countdown and warnings. Also the teacher's test pages, the student's test pages, the home "Class tests" section and the nav links.
- **Out:** `set_exception` and the Exceptions UI (Phase 5). The pages already use each student's effective times, so a moved window shows correctly when Phase 5 sets one. A "class test status" block on the dashboard, beyond the `+ New class test` button, is also out (not in §6.2).

**Decisions recorded for this phase**
1. **Phase** (pure `testPhase`, Task 3):
   - `upcoming` while `now < opensAt`;
   - `running` while `opensAt <= now < dueAt`;
   - `finished` from `dueAt` on.
   - Students' pages pass their own `effectiveOpensAt` / `effectiveDueAt`. Teacher pages pass the class times.
   - It is computed on the server after `await connection()`. The DB decides every write.
2. **Teacher form for tests:** `Title`, `Instructions`, `Maximum mark`, `Show from (leave blank to announce now)` (optional; before it the test is invisible), `Start`, `End`, `Students` (all active ticked), `Question files`.
   - Edit-mode lock hints mirror `update_assignment` (§4.8). A disabled field is not sent, and `null` means unchanged.
   - Before the start: `Show from` is locked once it has passed (`Locked: students can already see this.`).
   - While running: `Show from` and `Start` are disabled (`Locked: the test has started.`). `End` stays editable, with the hint `You can only extend the end time while the test is running.`
   - Finished: all three are disabled (`Locked: the test has finished.`).
3. 🔵 **Refusal copy for tests** (spec silent; the homework copy talks about a "deadline"). The migration makes `create_assignment`, `update_assignment` and `delete_assignment` kind-aware. Only the copy changes for `kind = 'test'`. Homework copy and behaviour are unchanged. One new rule: before a test starts, a new end time in the past is refused (`testfuture`), because it would create a test nobody can ever submit to. During a test the existing "only extend" rule already covers this.
4. **Carried (j):** `attach_file` locks the assignment `FOR NO KEY UPDATE` instead of `FOR UPDATE`. It doesn't change the key, and the stronger lock blocked students' finalize (`KEY SHARE`) during a test. Lectures keep `FOR UPDATE`. `replace_file` gets the same change (corrected 1 Dec 2026: it locks the parent assignment FOR UPDATE before the file row, so it blocked finalize too). The standard-upload error mapping reads `status` first, then `statusCode`.
5. **Carried (l):** `createServerSupabase()` calls `await connection()` as its first statement. Every server page, layout, action and route handler gets its client through it, so none of them can be prerendered past it. The Phase 3 Global Constraint "a cookies-based client call is enough" is corrected below. *Superseded 27 Oct 2026 (ruling R2): createServerSupabase does not call connection(); code that reads the clock calls await connection() itself, as before.*
6. **Carried (m):** rename `StudentItem.scorePct` to `scoreRatio` (0–1). It keeps reading the view's `score_pct` column (the column is not renamed). No UI uses it yet.
7. **Countdown** (`<TestClock>`, Task 8):
   - **Clock source.** The server renders `serverNow` (ms) after `connection()`. On mount the client stores `skew = serverNow - Date.now()` and uses `Date.now() + skew` from then on, so a wrong computer clock doesn't change it.
   - **Upcoming:** it shows `Starts in {t}`, and refreshes the page (`router.refresh()`) 1 s after the start.
   - **Running:** it shows `Time left: {t}`.
     - Warnings appear in `role="alert"` at ≤ 10 min, ≤ 5 min and ≤ 1 min. Each is `Less than {n} minute(s) left. ` followed by the §4.3 sentence `Upload now. Uploads that finish after {end clock} will not be accepted.`
     - At 0 it shows `The test has ended.` and refreshes 1 s later.
   - It ticks once per second.
8. **Student test page** (`/tests/[id]`) by phase:
   - **Upcoming:** title; `Starts` / `Ends` with `<UkTime>`; status `Upcoming`; `The questions will appear here when the test starts.`; no question list; `<TestClock>`.
   - **Running:** questions with Download; `<TestClock>`; the upload panel with progress.
   - **Finished:** `This test has closed.`; the submission (if any) with Download; the status (`Missed` when none); `Your mark`; `Solution`.
   - **Excused:** `You've been excused from this test. It doesn't count.`
   - The question list is whatever RLS returns. The page never decides visibility itself.
9. **Upload panel for tests** (`SubmitPanel`, kind-aware). Replacing is allowed only inside the window (§4.5).
   - Before the start: `Uploads open when the test starts.`
   - While running and not marked: the form, plus the note `You can replace your file until the test ends.`
   - From the end: `This test has closed.`
   - Excused, and marked, as for homework but with "test" in the excused copy.
   - A DB refusal shows the alert, then refreshes. The homework copy and behaviour are unchanged.
10. **Solution notice for tests** (`solutionNotice` gains `kind`):
    - available → `null`;
    - before the student's end time → `The solution will be available after the test ends.`;
    - not submitted, not excused and not unlocked → `Your teacher hasn't shared the solution with everyone yet.`;
    - otherwise → `No solution has been shared yet.`
11. **Marking tests:** the queue already leaves out running tests (carried o adds the test). On `/teacher/tests/[id]`, a student whose own end time hasn't passed shows `Mark after the test ends.` instead of `<MarkForm>`.
12. **Reuse, not copies.** These teacher components are reused for tests unchanged:
    - `HomeworkFiles`, `HomeworkSolution`, `HomeworkStudents` and `UnlockSolution`;
    - the actions `setHomeworkStudentsAction` and `unlockSolutionForAllAction`;
    - `getHomeworkForTeacher(client, id, kind)` / `listHomeworkForTeacher(client, kind)` / `listMyItems(client, kind)` / `getMyItem(client, id, kind)` gain a `kind` parameter (default `'homework'`).

    `DeleteHomework` gains `kind`. For a test the label is `Delete test` and it goes to `/teacher/tests` afterwards. The homework action's `refresh()` also revalidates `/teacher/tests` and `/teacher/tests/{id}`.
13. **Window label** `testWindowLabel(opens, due)` (UK time):
    - same UK day and same zone → `Sat 25 Oct, 4:00–5:00 PM`, and `Sat 25 Oct, 11:30 AM–12:30 PM` when AM/PM differ;
    - different UK days → `Sat 25 Oct, 11:00 PM – Sun 26 Oct, 1:00 AM`;
    - when the two ends are in different zones (clock-change night), both clocks carry their zone: `Sun 25 Oct, 1:30 AM BST – 1:30 AM GMT`.
14. **Nav:** teacher `Dashboard | Lectures | Homework | Tests | Marking | Students`; student `Home | Homework | Class Tests | Lectures | My Progress` (§6.1, §6.2).
15. **Deploy:** at most **2** production deploys in Phase 4. Deploy = fast-forward `main` and push. The live `npm run db:push` and the push to `main` each need the teacher's explicit go-ahead at that moment (standing rule). The controller asks before Task 9 Step 3.

## Global Constraints

Still in force:
- **Test database:** every suite (db, api, e2e, committed) runs against **`codeclass-test`** via `.env.test.local` (`tests/env.ts` refuses the live ref). Never print `.env.local` or `.env.test.local`. e2e starts its own dev server on port 3100.
  - Apply migrations to the test DB with `npm run db:push:test`. Never run `npm run db:push` (live) inside a task. The controller does it at deploy, with the teacher's go-ahead.
  - After a suite, `npm run test:sweep` reports 0 leftovers, or removes them.
- **Test data:** `t_` names. Dates are relative to now (`Date.now() ± n * HOUR`). Register cleanup (`trackAssignmentTitle`, `trackFolder`, `trackObject`) **before** creating anything. Lists shared with other data are asserted by the test's own rows, never by totals. **No real student names** anywhere (public repo). Never touch `miraz`.
- **Migrations** are forward-only and date-prefixed. Never edit an applied one. Phase 4 adds **`20261027000001_class_tests.sql`** only. When replacing a function, copy its latest definition exactly and change only what the task names. Re-state `revoke … from public, anon` / `grant … to authenticated`.
- **Tables:** no `INSERT`/`UPDATE`/`DELETE` grant to `anon`/`authenticated`, and the whole-schema guard in `tests/db/access.test.ts` stays green.
- **Functions:** `SECURITY DEFINER` and `SET search_path = ''`. Check `public.is_teacher()` first (`42501`).
- **Global lock order:** `assignments` → `assignment_students` → `submissions` → `t := clock_timestamp()` once. Modes:
  - `finalize_submission`: KEY SHARE;
  - `save_mark`: SHARE;
  - `update_assignment` / `set_assignment_students` / `unlock_solution_for_all` / **`attach_file` and `replace_file` (new; assignment parents only, ruling R4)**: NO KEY UPDATE;
  - `delete_assignment`: UPDATE.
- **Refusals:** rule refusals raise `P0001` with the exact copy, shown through `rpcErrorMessage`. Teacher actions use `teacherClient()`.
- **Files:** signed URLs last 60 s, made by the user client only (`<DownloadButton>`). Uploads never overwrite (`upsert: false`).
- **Admin boundary:** no file under `src/` imports `src/lib/supabase/admin.ts` or `src/lib/accounts/admin-client.ts`.
- **Next.js 16:** read the relevant guide in `node_modules/next/dist/docs/` before writing pages, actions or client components (AGENTS.md). `params` and `searchParams` are Promises. **Corrected (carried l):** under `partialPrefetching`, a cookies-based client call is NOT enough before reading the clock. From Task 1 on, `createServerSupabase()` awaits `connection()` itself. Code that reads the clock without a client still calls `await connection()` first. *Superseded 27 Oct 2026 (ruling R2): createServerSupabase does not call connection(); code that reads the clock calls await connection() itself, as before.*
- **Forms:** `onSubmit` + `startTransition`, so a refusal keeps the typed values. Submit buttons are disabled until `useHydrated()` is true.
- **UK time:** display with `<UkTime>` (`teacher` adds BD time). Day and clock logic go only through `src/lib/time/uk.ts`. Copy marked exact is verbatim. English only.
- **Numbers:** counts and averages come only from `student_progress`, and per-item facts only from `student_items`.

New in Phase 4:
- **Server time decides; the page only displays.** Phase, questions, upload and close all come from the DB or from a server clock read after `connection()`. `<TestClock>` uses the server's `serverNow` for its offset, never the bare browser clock.
- **Netlify:** at most 2 production deploys in Phase 4.

**DB refusal copy (exact, new in Phase 4; `kind = 'test'` only):**

| Key | Message | Raised by |
|---|---|---|
| testorder | `The end time must be after the start time.` | create/update when `due <= opens` (create: also when `opens` is null) |
| testshow | `The 'show from' time can't be after the start time.` | create/update when `visible > opens` |
| testfuture | `The end time must be in the future.` | create when `due <= clock`; update before the start when the end changes to `<= t` |
| testdelete | `This test can't be deleted because someone has submitted.` | delete_assignment |

The existing test copy stays as it is:
- `Only the end time can be extended while the test is running.`
- `This test has finished, so its times are locked.`
- `This isn't open yet.`
- `The test has closed. Uploads that finish after the end time are not accepted.`

## Review Focus

1. **The student's computer clock is wrong (30 minutes fast).** The countdown still shows the real time left from the server's clock. It doesn't claim the test has ended, and it doesn't hide the form. Test: Task 8 e2e `countdown follows the server clock when the computer clock is 30 minutes fast`.
2. **An upload made from a page left open past the end time.** The DB or storage refuses it, the alert shows, the page refreshes to `This test has closed.`, and no submission row exists. Test: Task 7 e2e `an upload after the end time from an open page is refused and the page shows the closed state`.
3. **The teacher edits a running test.** Only `End` is editable. Extending it works, and the page then shows the later end. Shortening it is refused with the `running` copy, and the typed values stay. Test: Task 5 e2e `running test: only End is editable; extending works and shortening is refused`.
4. **One student's own window differs from the class** (`opens_at_override` in the future while the class test is running; Phase 5 will set this through the UI). That student sees `Upcoming`, no questions and no upload form, while the class is running. Test: Task 7 e2e `a student whose own window starts later sees the test as upcoming with no questions`.
5. **A test that spans the clock change** (last Sunday of October), or a test viewed from a Bangladesh-time computer. The window label shows both zones and the right UK clocks. Test: Task 3 unit `testWindowLabel across the October clock change and under TZ=Asia/Dhaka`.

---

## File map

```
supabase/migrations/
  20261027000001_class_tests.sql    attach_file NO KEY UPDATE; kind-aware copy in create/update/delete_assignment; testfuture
src/
  lib/supabase/server.ts            (mod) await connection() first (carried l)
  lib/files/upload.ts               (mod) uploadErrorStatus: status, then statusCode (carried j)
  lib/homework/types.ts, map.ts     (mod) scoreRatio (carried m); TeacherHomework + opensAt; TeacherHomeworkDetail + kind, opensAt
  lib/homework/queries.ts           (mod) kind parameter on list/get (teacher and student)
  lib/homework/status.ts            (mod) solutionNotice kind
  lib/time/uk.ts                    (mod) formatUkClock, testWindowLabel
  lib/tests/phase.ts                testPhase
  lib/tests/countdown.ts            countdownView
  lib/tests/types.ts                TestFormState
  actions/tests.ts                  createTestAction, updateTestAction
  actions/homework.ts               (mod) refresh() also revalidates /teacher/tests paths
  components/TestClock.tsx          countdown, warnings, refresh at start/end (client)
  components/YourMark.tsx           "Your mark" section (moved from the homework page)
  components/SolutionSection.tsx    "Solution" section (moved from the homework page)
  app/teacher/layout.tsx            (mod) nav + Tests
  app/teacher/page.tsx              (mod) + New class test
  app/teacher/tests/page.tsx, new/page.tsx, [id]/page.tsx, TestForm.tsx
  app/teacher/homework/DeleteHomework.tsx  (mod) kind
  app/(student)/layout.tsx          (mod) nav + Class Tests
  app/(student)/page.tsx            (mod) Class tests section; test "View solution" → /tests/{id}#solution
  app/(student)/tests/page.tsx, [id]/page.tsx
  app/(student)/homework/[id]/page.tsx     (mod) use YourMark / SolutionSection
  app/(student)/homework/[id]/SubmitPanel.tsx (mod) kind-aware; opened prop
tests/
  db/class-tests.test.ts
  unit/test-time.test.ts, unit/upload-status.test.ts, unit/status.test.ts (mod), unit/pending.test.ts (mod)
  e2e/tests-teacher.spec.ts, e2e/tests-teacher-edit.spec.ts, e2e/tests-student.spec.ts, e2e/test-page.spec.ts,
  e2e/test-clock.spec.ts, e2e/marking.spec.ts (mod)
README.md, Total Project Introduction.md, supabase/project-settings.md, docs/superpowers/carried-requirements.md (Task 9)
```

---

### Task 1: Phase 4 groundwork (carried l, m and the app half of j)

**Files:**
- Modify: `src/lib/supabase/server.ts`, `src/lib/files/upload.ts`, `src/lib/homework/types.ts`, `src/lib/homework/map.ts`, `tests/unit/status.test.ts`, `tests/unit/pending.test.ts`, `docs/superpowers/carried-requirements.md`
- Create: `tests/unit/upload-status.test.ts`

**Interfaces:**
- Produces:
  - `createServerSupabase()`: same signature, with `await connection()` as its first statement.
  - `uploadErrorStatus(error: unknown): number | undefined`, exported from `upload.ts`. It reads `status`, then `statusCode`, accepting a number or a numeric string. Anything else gives `undefined`. `uploadObject` uses it.
  - `StudentItem.scoreRatio: number | null` replaces `scorePct`.

- [ ] **Step 1: Write the failing tests.** `upload-status.test.ts`:
  - `{ status: 403 }` → `403`;
  - `{ statusCode: '400' }` → `400`;
  - `{ status: 413, statusCode: '400' }` → `413`;
  - `{}`, `null`, `'x'` and `{ status: 'abc' }` → `undefined`.

  Change the fixtures in `status.test.ts` and `pending.test.ts` to use `scoreRatio`.
- [ ] **Step 2:** `npx vitest run tests/unit/upload-status.test.ts tests/unit/status.test.ts` → FAIL. `npx tsc --noEmit` → FAIL on `scoreRatio`.
- [ ] **Step 3: Record the warning (before).** `DEBUG=pw:webserver npx playwright test dashboard progress marks-student 2>&1 | grep -c "while prerendering"` → note the count (expected ≥ 1).
- [ ] **Step 4:** Implement. Read `node_modules/next/dist/docs/01-app/03-api-reference/04-functions/connection.md` first.
- [ ] **Step 5:**
  - `npm run lint && npm test && npx tsc --noEmit` → PASS.
  - The Step 3 command → `0`, and the three specs PASS.
  - `npm run test:e2e -- login must-change students lectures submit` → PASS. This shows the actions and the sign-out route still work with `connection()` inside the client factory.
- [ ] **Step 6:** In `carried-requirements.md`, mark (l) and (m) DONE (naming the files). Note that the app half of (j) is done, and the DB half arrives in Task 2.
- [ ] **Step 7: Commit** `fix: connection() inside createServerSupabase, scoreRatio rename, upload status mapping (carried l, m, j)`

---

### Task 2: Migration `20261027000001_class_tests.sql` (DB)

**Files:**
- Create: `supabase/migrations/20261027000001_class_tests.sql`, `tests/db/class-tests.test.ts`

**Interfaces:**
- Consumes the latest definitions:
  - `attach_file`: `20261025000002_files_lectures.sql`;
  - `create_assignment` and `delete_assignment`: `20261025000003_assignments.sql`;
  - `update_assignment`: `20261025000004_assignment_lock_modes.sql`.
- Produces (SQL), each a `create or replace` copy with only these changes:
  - `attach_file`: the non-lecture branch `perform 1 from public.assignments … for no key update`.
  - `create_assignment`: when `p_kind = 'test'`, `v_opens is null or p_due_at <= v_opens` → `testorder`; `v_visible > v_opens` → `testshow`; `p_due_at <= clock_timestamp()` → `testfuture`. Homework keeps its two existing messages and order.
  - `update_assignment`:
    - In the test branch, before the start (`t < a.opens_at`): `v_due_changed and n_due <= t` → `testfuture`.
    - The final order check for a test: `n_visible > n_opens` → `testshow`, then `n_opens >= n_due` → `testorder`.
    - Homework is unchanged.
  - `delete_assignment`: when the item is a test, the submitted refusal is `testdelete`.

- [ ] **Step 1: Write the failing tests** in `class-tests.test.ts` (`withTx`; teacher and one student from `seedUser`; times relative to `clock_timestamp()`):
  - `create test: end before start → testorder; show from after start → testshow; end in the past → testfuture; a valid test is created with opens_at as given`
  - `create homework keeps its copy`: `due <= visible` → `The deadline must be after the 'show from' time.`; past due → `The deadline must be in the future.`
  - `update test before start: end moved before start → testorder; show from after start → testshow; end moved into the past → testfuture; start and end moved later → saved`
  - `update running test: shortening the end → running copy; extending → saved` (existing behaviour, re-asserted)
  - `delete test with a submission → testdelete; delete homework with a submission → homework copy; delete test without submissions → gone`
  - *committed* `finalize during a running test is not blocked by attach_file` (this proves the NO KEY UPDATE change; before the migration B waits): A (teacher) `begin` + `attach_file(question)` and holds. B (student) `finalize_submission` completes within 2 s without waiting (`pg_stat_activity.wait_event_type` is never `Lock` for B). A commits. Use `withCommitted`, `session` and `uploadObject` from `tests/db/committed.ts`.
- [ ] **Step 2:** `npx vitest run tests/db/class-tests.test.ts` → FAIL.
- [ ] **Step 3:** Write the migration, then `npm run db:push:test`.
- [ ] **Step 4:** `npm run test:db` (all, including `finalize`, `assignments`, `marking` and the whole-schema guard) → PASS.
- [ ] **Step 5:** Mark (j) DONE in `carried-requirements.md` (the migration and `upload.ts`).
- [ ] **Step 6: Commit** `feat(db): test-specific refusal copy, end-in-past guard, attach_file NO KEY UPDATE (carried j)`

---

### Task 3: Test time library

**Files:**
- Create: `src/lib/tests/phase.ts`, `src/lib/tests/countdown.ts`, `tests/unit/test-time.test.ts`
- Modify: `src/lib/time/uk.ts`, `src/lib/homework/status.ts`, `tests/unit/status.test.ts`

**Interfaces:**
- Produces (pure; no `next/server` import, no clock reads except the arguments):
  - `testPhase(opensAt: string, dueAt: string, nowMs: number): 'upcoming' | 'running' | 'finished'` (Decision 1)
  - `formatUkClock(d: Date): string` → `5:00 PM` (the existing `clock12` in UK time)
  - `testWindowLabel(opens: Date, due: Date): string` (Decision 13)
  - `countdownView(msLeft: number, endClock: string): { text: string; warning: string | null; ended: boolean }`:
    - `text` is `h:mm:ss` when ≥ 1 h, otherwise `m:ss`, using whole seconds rounded up.
    - `ended` is `msLeft <= 0`, with text `0:00` and no warning.
    - Warning tiers: ≤ 60 000 → `1 minute`, ≤ 300 000 → `5 minutes`, ≤ 600 000 → `10 minutes`. The message is `` `Less than ${tier} left. Upload now. Uploads that finish after ${endClock} will not be accepted.` ``
  - `solutionNotice(i: { …existing; kind?: 'homework' | 'test' })`: homework unchanged (default); test per Decision 10.

- [ ] **Step 1: Write the failing tests** (`test-time.test.ts`, plus additions to `status.test.ts`):
  - `testPhase` at `opens − 1 ms` → upcoming, at `opens` → running, at `due − 1 ms` → running, at `due` → finished.
  - `formatUkClock(2026-10-21T16:00Z)` → `5:00 PM`; `(2026-12-01T00:05Z)` → `12:05 AM`.
  - `testWindowLabel`:
    - `2026-10-24T15:00Z`–`16:00Z` → `Sat 24 Oct, 4:00–5:00 PM`.
    - `2026-11-07T11:30Z`–`12:30Z` → `Sat 7 Nov, 11:30 AM–12:30 PM`.
    - `2026-11-07T23:00Z`–`2026-11-08T01:00Z` → `Sat 7 Nov, 11:00 PM – Sun 8 Nov, 1:00 AM`.
    - Across the change, `2026-10-25T00:30Z`–`01:30Z` → `Sun 25 Oct, 1:30 AM BST – 1:30 AM GMT`.
    - The same four results under `TZ=Asia/Dhaka`, using the save, set and restore `process.env.TZ` pattern already in `tests/unit/uk-time.test.ts:102` (Review Focus 5).
  - `countdownView`:
    - `(3_725_000, '5:00 PM')` → text `1:02:05`, no warning.
    - `(600_001)` → no warning; `(600_000)` → `Less than 10 minutes left. Upload now. Uploads that finish after 5:00 PM will not be accepted.`
    - `(299_000)` → 5-minute tier; `(60_000)` → 1-minute tier.
    - `(500)` → text `0:01`, 1-minute tier.
    - `(0)` and `(-5)` → `{ text: '0:00', warning: null, ended: true }`.
  - `solutionNotice` with `kind: 'test'`, for all four outcomes. The existing homework cases stay unchanged.
- [ ] **Step 2:** `npx vitest run tests/unit/test-time.test.ts tests/unit/status.test.ts` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Both → PASS. `npm test` → PASS.
- [ ] **Step 5: Commit** `feat: test phase, window label, countdown and test solution notice`

---

### Task 4: Teacher creates and lists class tests

**Files:**
- Create: `src/lib/tests/types.ts`, `src/actions/tests.ts`, `src/app/teacher/tests/page.tsx`, `src/app/teacher/tests/new/page.tsx`, `src/app/teacher/tests/TestForm.tsx`, `tests/e2e/tests-teacher.spec.ts`
- Modify: `src/lib/homework/types.ts`, `src/lib/homework/queries.ts`, `src/actions/homework.ts`, `src/app/teacher/layout.tsx`, `src/app/teacher/page.tsx`

**Interfaces:**
- Consumes: `create_assignment` (`p_kind: 'test'`, `p_opens_at`), `readUkField`, `<UkDateTimeField>`, `uploadAndAttach` (target `question`), `listActiveStudents`, `testPhase`, `testWindowLabel` (Task 3).
- Produces:
  - `TestFormState = { ok: true; id: string } | { ok: false; message: string; zoneChoice?: ('visibleFrom' | 'start' | 'end')[] } | null`
  - `createTestAction(fd: FormData): Promise<TestFormState>`. It reads `title`, `instructions`, `maxMarks`, `visibleFrom` (optional), `start` and `end` (required on create), and `studentIds`. Zone choices are collected the way `readTimes` does it in `homework.ts`. It calls `create_assignment` with `p_kind: 'test'`.
  - `updateTestAction(fd: FormData): Promise<TestFormState>`. All three times are optional (a disabled field isn't sent, so it means `null`, unchanged). It calls `update_assignment`. Both actions revalidate `/teacher`, `/teacher/tests` and `/teacher/tests/{id}`.
  - `listHomeworkForTeacher(client, kind: 'homework' | 'test' = 'homework')`. `TeacherHomework` gains `opensAt: string`.
  - `<TestForm>`: the same props shape as `HomeworkForm`, with `start` and `end` instead of `due`, and edit props `phase: 'upcoming' | 'running' | 'finished'` and `isVisible`. The labels are Decision 2. The buttons are `Create class test` / `Save changes`. On create it uploads the question files after the RPC, then goes to `/teacher/tests/{id}` (with `?upload=failed` on a file failure).
  - `/teacher/tests`:
    - heading `Class tests` and the link `+ New class test`;
    - empty state `No class tests yet.`;
    - one card per test, each with:
      - the title linked to `/teacher/tests/{id}`;
      - a `Scheduled` badge plus `Shows from <UkTime teacher>` when not yet visible;
      - `Starts <UkTime teacher>` and `Ends <UkTime teacher>`;
      - the phase chip `Upcoming` / `Running` / `Finished` (`testPhase` after `connection()`);
      - `{submitted}/{students} submitted`.
  - `/teacher/tests/new`: heading `New class test`, then `<TestForm mode="create">`.
  - Teacher nav (Decision 14). Dashboard: the link `+ New class test` → `/teacher/tests/new`, after `+ New homework`.
  - `homework.ts` `refresh(id?)` also revalidates `/teacher/tests` and `/teacher/tests/{id}`.

- [ ] **Step 1: Write the failing tests** (`tests-teacher.spec.ts`; teacher plus two students from `makeTestUser`; titles `t_test_<hex>` registered with `trackAssignmentTitle` first):
  - `teacher creates a class test with a question file`:
    - Fill in a start of +1 day 4:00 PM and an end of 5:00 PM UK, using the date and time inputs. Both students stay ticked; attach `t_q.ipynb`; press `Create class test`.
    - The URL is `/teacher/tests/{id}`. The DB row has `kind = 'test'`, `opens_at` and `due_at` equal to those UK moments, `visible_from` ≤ now, 2 `assignment_students` rows, and 1 question file.
  - `end before start is refused with the test copy and the typed title stays` → `The end time must be after the start time.`
  - `the list shows Upcoming, Running and Finished tests with their times and submitted counts`: three seeded by admin, plus one submission on the running test → `1/1 submitted`.
  - `a scheduled test shows the Scheduled badge`
  - `nav has Tests, and the dashboard links to New class test`
  - `a student visiting /teacher/tests is sent to /`
- [ ] **Step 2:** `npm run test:e2e -- tests-teacher` → FAIL.
- [ ] **Step 3:** Implement. Read the Next 16 server-actions and forms guides first.
- [ ] **Step 4:** `npm run test:e2e -- tests-teacher homework-teacher dashboard` → PASS. `npm run lint && npm test` → PASS.
- [ ] **Step 5: Commit** `feat: teacher creates and lists class tests`

---

### Task 5: Teacher edits, marks and deletes a class test

**Files:**
- Create: `src/app/teacher/tests/[id]/page.tsx`, `tests/e2e/tests-teacher-edit.spec.ts`
- Modify: `src/lib/homework/types.ts`, `src/lib/homework/queries.ts` (`getHomeworkForTeacher` kind), `src/app/teacher/homework/DeleteHomework.tsx`, `tests/e2e/marking.spec.ts`

**Interfaces:**
- Consumes: `updateTestAction`, `<TestForm mode="edit">` (Task 4), `testPhase`, `hasPassed`, `itemLabel`, `<MarkForm>`, `HomeworkFiles`, `HomeworkSolution`, `UnlockSolution`, `HomeworkStudents`.
- Produces:
  - `getHomeworkForTeacher(client, id, kind: 'homework' | 'test' = 'homework')`. `TeacherHomeworkDetail` gains `kind` and `opensAt`. A wrong kind returns `null`, so `/teacher/tests/{homeworkId}` gives a 404.
  - `<DeleteHomework id kind?: 'homework' | 'test' />`: for a test, the label is `Delete test` and it goes to `/teacher/tests` afterwards.
  - `/teacher/tests/[id]`, top to bottom:
    1. heading `Edit class test`;
    2. the line `Starts <UkTime teacher> · Ends <UkTime teacher>` and the phase chip;
    3. the `?upload=failed` alert, as for homework;
    4. `<TestForm mode="edit">` with the Decision 2 hints;
    5. `Student status`, `li aria-label={studentName}`, each showing `{name}{inactive}: {itemLabel}`. Under a submission it shows `Submitted <UkTime teacher>`, `Marked …` when marked, then `<MarkForm>` if `hasPassed(s.effectiveDueAt)`, or else `Mark after the test ends.`;
    6. then `HomeworkFiles`, `HomeworkSolution`, `UnlockSolution`, `HomeworkStudents` and `<DeleteHomework kind="test">`.

- [ ] **Step 1: Write the failing tests** (`tests-teacher-edit.spec.ts`; tests seeded by admin):
  - `before the start every time is editable; moving start and end later saves`
  - `running test: only End is editable; extending works and shortening is refused`. Review Focus 3:
    - `Show from` and `Start` inputs are disabled, with the hint `Locked: the test has started.`
    - End +1 h saved → DB `due_at` is moved.
    - End −1 h from the current end → alert `Only the end time can be extended while the test is running.`, and the typed title stays.
    - The teacher page's `Starts … · Ends …` line shows the new end. The student page doesn't exist until Task 7, where it reads the same `effective_due_at`.
  - `finished test: all three time fields are disabled with "Locked: the test has finished."`
  - `a running test's submission shows "Mark after the test ends." and no Save; after the end it can be marked 4/5`
  - `deleting a test with no submissions goes to /teacher/tests; with a submission it is refused with the test copy`
  - `/teacher/tests/{homework id} is a 404`
  - `marking.spec.ts` (carried o): `a running test's submission is not in the queue, and a finished test's is`
- [ ] **Step 2:** `npm run test:e2e -- tests-teacher-edit marking` → FAIL (the new tests).
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `npm run test:e2e -- tests-teacher-edit marking marking-homework homework-teacher` → PASS.
- [ ] **Step 5:** Mark (o) DONE in `carried-requirements.md`. **Commit** `feat: edit, mark and delete class tests with the section 4.8 locks`

---

### Task 6: Student test list, nav and home section

**Files:**
- Create: `src/app/(student)/tests/page.tsx`, `tests/e2e/tests-student.spec.ts`
- Modify: `src/lib/homework/queries.ts` (`listMyItems` kind), `src/app/(student)/layout.tsx`, `src/app/(student)/page.tsx`

**Interfaces:**
- Consumes: `testPhase`, `testWindowLabel`, `formatUkClock` (Task 3), `statusLabel`, `itemLabel`.
- Produces:
  - `listMyItems(client, kind: 'homework' | 'test' = 'homework')`, ordered by `effective_opens_at` ascending for tests (`effective_due_at` ascending for homework, as now).
  - `/tests`:
    - heading `Class tests`, then the sections `Running now`, `Upcoming` and `Finished`, each shown only when non-empty (Finished is newest first);
    - empty state `No class tests yet.`;
    - each card is a link to `/tests/{id}` showing the title, `testWindowLabel(effective times)` and `itemLabel`.
  - The home page `/` gets a section `Class tests` after Pending, shown only when there is a running or upcoming, non-excused test:
    - running: `{title}: running now, ends {formatUkClock(due)}`, with the link `Open test`;
    - upcoming: `{title}, {testWindowLabel}`, with the title linked.

    The pending banner stays the first element. A test's `View solution` in Recently marked → `/tests/{id}#solution`.
  - Student nav (Decision 14).

- [ ] **Step 1: Write the failing tests** (`tests-student.spec.ts`):
  - `/tests lists running, upcoming and finished tests in their sections with the window label`
  - `home shows a running test with Open test and an upcoming one with its window; a finished test is not shown`
  - `a scheduled test (show from in the future) appears nowhere for the student`
  - `nav has Class Tests; the /progress row for a test links to /tests/{id}, and its Recently marked "View solution" to /tests/{id}#solution`. These assert the `href` only; the page itself arrives in Task 7, which closes carried (n).
- [ ] **Step 2:** `npm run test:e2e -- tests-student` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `npm run test:e2e -- tests-student home progress homework-student` → PASS.
- [ ] **Step 5: Commit** `feat: student class test list, nav and home section`

---

### Task 7: Student test page (questions, upload, close, mark, solution)

**Files:**
- Create: `src/app/(student)/tests/[id]/page.tsx`, `src/components/YourMark.tsx`, `src/components/SolutionSection.tsx`, `tests/e2e/test-page.spec.ts`
- Modify: `src/lib/homework/queries.ts` (`getMyItem` kind), `src/app/(student)/homework/[id]/page.tsx`, `src/app/(student)/homework/[id]/SubmitPanel.tsx`, `tests/api/helpers.ts`, `docs/superpowers/carried-requirements.md` (mark (n) DONE)

**Interfaces:**
- Consumes: `getMyItem(client, id, 'test')`, `listQuestionFiles` (RLS decides), `listMySolutions`, `testPhase`, `solutionNotice` with `kind: 'test'`, `itemLabel`, `uploadAndFinalize`.
- Produces:
  - `<YourMark item />` and `<SolutionSection solution: FileRow | null notice: string | null />`. Both are moved verbatim from the homework detail page (same ids, headings and copy). The homework page uses them, and its e2e stays green.
  - `<SubmitPanel item deadlinePassed opened? = true />`: kind-aware per Decision 9. Homework output is unchanged.
  - `tests/api/helpers.ts`: `adminSeedQuestion(assignmentId: string, originalName: string): Promise<{ fileId: string; objectPath: string }>`. It mirrors `adminSeedSolution`: `trackObject('questions', path)` before the upload, then inserts the `assignment_files` row with `purpose = 'question'`. Task 8 uses it too.
  - `/tests/[id]`:
    - A UUID guard, then `getMyItem(…, 'test')`. `null` → `notFound()`.
    - The phase uses `testPhase(item.effectiveOpensAt, item.effectiveDueAt, Date.now())`. `connection()` already ran in the client factory.
    - Layout per Decision 8, with `Starts` / `Ends` lines and `itemLabel`. `TestClock` is a placeholder until Task 8: render nothing for it here.

- [ ] **Step 1: Write the failing tests** (`test-page.spec.ts`; tests seeded by admin, with a question file from `adminSeedQuestion` and titles registered first):
  - `before the start: window shown, no questions, no upload form, and a direct signed URL for the question is refused` (the student's API client `createSignedUrl` → error)
  - `running: the question downloads with its original name; upload t_answer.ipynb shows progress then "Submitted · On time"; replace with t_answer2.py works`
  - `an upload after the end time from an open page is refused and the page shows the closed state` (Review Focus 2):
    - The page is opened while running; then the admin sets `due_at` to −1 s.
    - Choose a file and press Upload → a `role="alert"` is visible, then `This test has closed.` appears.
    - No `submissions` row exists.
  - `finished without a submission: "This test has closed.", status Missed, no form`
  - `finished and marked: Your mark 4/5 with feedback; solution downloads when submitted; the notice "Your teacher hasn't shared the solution with everyone yet." when not submitted`
  - `excused: "You've been excused from this test. It doesn't count."`
  - `a student whose own window starts later sees the test as upcoming with no questions` (admin sets this student's `opens_at_override` +1 h and `due_at_override` +2 h, while the class test is running) (Review Focus 4)
  - `/tests/{homework id} and an unassigned test are 404`
- [ ] **Step 2:** `npm run test:e2e -- test-page` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `npm run test:e2e -- test-page submit marks-student homework-student` → PASS.
- [ ] **Step 5: Commit** `feat: student class test page with hidden questions, upload window and hard close`

---

### Task 8: `<TestClock>`: countdown, warnings, refresh at the start and end

**Files:**
- Create: `src/components/TestClock.tsx`, `tests/e2e/test-clock.spec.ts`
- Modify: `src/app/(student)/tests/[id]/page.tsx`

**Interfaces:**
- Consumes: `countdownView`, `formatUkClock` (Task 3).
- Produces: `<TestClock opensAt: string dueAt: string serverNow: number />` (client), per Decision 7.
  - It renders `<p aria-live="polite" data-testid="test-clock">` with `Starts in {t}` / `Time left: {t}` / `The test has ended.`, and the warning in `<p role="alert">` when present.
  - The interval is cleared on unmount, and each refresh fires once.
  - The page renders it in the upcoming and running phases, with `serverNow = Date.now()` read on the server.

- [ ] **Step 1: Write the failing tests** (`test-clock.spec.ts`):
  - `running with 20 minutes left shows "Time left: 19:" or "20:" and no warning`
  - `with 9 minutes left the 10-minute warning shows the UK end clock`: the exact text, built with the same `formatUkClock` imported into the spec.
  - `with 4 minutes left the 5-minute warning shows; with 50 seconds left the 1-minute warning shows`
  - `the page closes by itself at the end time` (end +12 s → within 25 s, `This test has ended.` or `This test has closed.`, and no file input)
  - `the questions appear by themselves at the start time` (start +8 s → within 20 s, the question file's Download button is visible)
  - `countdown follows the server clock when the computer clock is 30 minutes fast`: `page.clock.install({ time: Date.now() + 30 * 60_000 })` before `goto`. The test ends in +20 min. Expect `Time left: 19:` or `20:` and the upload form still visible (Review Focus 1).
- [ ] **Step 2:** `npm run test:e2e -- test-clock` → FAIL.
- [ ] **Step 3:** Implement. Read the Next 16 `use client` and `useRouter` docs first.
- [ ] **Step 4:** `npm run test:e2e -- test-clock test-page` → PASS.
- [ ] **Step 5: Commit** `feat: test countdown with 10/5/1 minute warnings, timed from the server`

---

### Task 9: Full run, docs, deploy, live checks

**Files:**
- Modify: `README.md`, `Total Project Introduction.md`, `supabase/project-settings.md`, `docs/superpowers/carried-requirements.md`

- [ ] **Step 1: Full local run.**
  - `npm run lint && npm test && npm run test:db && npm run test:api && npm run test:e2e` → all PASS.
  - `npm run build` → succeeds.
  - `npm run test:sweep` → 0 left, or it removes and reports them.
- [ ] **Step 2: Docs.**
  - **README (for the teacher):**
    - Change to "Phase 4 (current)".
    - Add a *Class tests* section:
      - create and schedule; students see the title and times before the start, but no questions;
      - the countdown and the 10/5/1-minute warnings;
      - uploads must finish before the end, with no grace period (§4.3);
      - editing rules (before the start everything; while running only extending the end; after the end nothing);
      - marking after the end; deleting before anyone submits.
    - Mention that a sick student's window can be moved in Phase 5.
  - **`Total Project Introduction.md`:** current stage, and next = Phase 5.
  - **`project-settings.md`:** a restore needs migrations through `20261027000001_class_tests.sql` (16).
  - **`carried-requirements.md`:** (j), (l), (m), (n), (o) DONE, naming the files.

  Commit `docs: Phase 4 README, restore list, carried requirements`.
- [ ] **Step 3: Deploy once** (deploy 1 of at most 2). The controller does this after the whole-branch review, **and only after the teacher says go** (Decision 15):
  1. `npm run db:push` (live): 16 migrations, ending `20261027000001`.
  2. `git checkout main && git merge --ff-only phase-4-class-tests && git push origin main`.
  3. Wait for the Netlify deploy of that commit to be `ready`.
- [ ] **Step 4: Live checks.**
  - `ALLOW_LIVE_DB=1 BASE_URL=https://codeclass-tuition.netlify.app npx playwright test tests-teacher test-page test-clock tests-student marking submit login` → PASS.
  - `curl -sI https://codeclass-tuition.netlify.app/` → 307 to `/login`, with the security headers.
  - Live DB check: no `t_` users, assignments or objects, and `miraz` is unchanged.
- [ ] **Step 5:** Record the credits this deploy used and the live-check result in the README. Commit `docs: Phase 4 deploy record` (it rides with the next deploy).

---

## Done when

- Every suite passes locally against `codeclass-test`, and the Phase 4 e2e specs pass against `https://codeclass-tuition.netlify.app`.
- On the live site, with `t_` accounts:
  - the teacher creates a test that starts in a few minutes;
  - the student sees the title and window but no questions, then the questions appear at the start;
  - the student uploads and replaces with progress showing, and sees the 10/5/1-minute warnings;
  - the page closes at the end, and a late upload is refused;
  - the teacher marks after the end, and the student sees the mark, the feedback and the solution under §4.4.
- Carried (j), (l), (m), (n) and (o) are done. At most 2 production deploys were used. No real student data exists anywhere.
