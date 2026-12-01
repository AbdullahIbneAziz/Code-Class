# CodeClass Phase 5B (Data Housekeeping) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The teacher can export one student's data as a ZIP, sees which deactivated students are due for deletion (12 months after deactivation) and can permanently delete a student, and replaced or abandoned files are cleaned out of storage automatically and on demand.

**Architecture:** A `deactivated_at` column records when a student left. The export is built **in the teacher's browser** from the teacher's own session (RLS already lets the teacher read every row and sign every file), so no admin key and no server time limit are involved. Deleting a student and the storage clean-up run on the server with the admin client, from teacher-only actions on the existing admin allowlist. Clean-up only ever removes files that no row points to.

**Tech Stack:** Next.js 16.4.6 (App Router, server actions, `after()`), Supabase Postgres + Storage, `fflate` (new dependency: small, zero-dependency ZIP writer), Vitest (unit, db, api), Playwright (e2e).

**Spec:** `ARCHITECTURE.md` §3.1 T11–T12, §8.1 (admin-client uses, line 447), §10.4 (clean-up), §11.2 (line 699: only clean-up deletes files), §13 (retention, family rights), §14 (backups age out within 3 months), §17.4 (clean-up never removes a file a row points to). Teacher decisions of 1 Dec 2026 (recorded below). Research notes: `.superpowers/research/phase5-*.md` (git-ignored).

**Scope:**
- **In (5B):** `deactivated_at`; the deletion list and Delete; the per-student export; the clean-up task; carried (k) and (s); the null `p_excused` refusal (5A follow-up).
- **Out → 5C:** dark mode, phone layout, moving `buttonClass` / `inputClass` to `src/lib/ui`.
- **Out → Phase 6:** carried (e) (replay-safe storage policies, for the restore test), backups and "Last backup".

**Decisions recorded for this phase**

1. **Leaving date (teacher, 1 Dec):** `profiles.deactivated_at timestamptz null`. Set to now when the teacher deactivates a student, cleared when they reactivate (so re-deactivating restarts the clock). Students already inactive when the migration runs get `deactivated_at = now()` (the clock starts at the migration, the safe direction).
2. **Due for deletion** when `deactivated_at + 12 calendar months <= now`. A pure helper `retentionDueAt(deactivatedAt: string): Date` (UTC calendar months; 29 Feb + 12 months = 28 Feb or 1 Mar per `Date.setUTCMonth` rules, pinned by a unit test).
3. **Delete (teacher, 1 Dec):** erases everything: the Auth user (cascades `profiles`, `assignment_students`, `submissions`), then every object under `submissions/{assignment}/{studentId}/` in every assignment folder, and their `replaced_files` rows. **Rows first, files second:** if a file delete fails, the leftover is an orphan that clean-up removes later; a row never points at a missing file. Allowed only for a **deactivated** student and only when the typed username matches. Available on **any** deactivated student (a family can ask early, §13), with the 12-month ones flagged.
4. **Export (teacher, 1 Dec):** a ZIP named `codeclass-{username}-{YYYY-MM-DD}.zip` (UK date) containing `profile.csv`, `items.csv`, and `files/{NN} {title}/{original name}` with the **latest** submitted file of each item. Built in the browser from the teacher's session (`student_items`, `profiles`, signed URLs via `createSignedUrl`). No admin key (stricter than §8.1 allows).
5. **CSV format:** UTF-8 with BOM (opens correctly in Excel), CRLF lines, RFC 4180 quoting. Times as UK local `YYYY-MM-DD HH:mm` via `src/lib/time/uk.ts`. Columns in Global Constraints.
6. **Clean-up (§10.4):** removes (a) objects listed in `replaced_files` with `replaced_at` older than 1 hour (a 60-second signed link may still be in use), then their rows; (b) objects in any bucket that no live row (`lecture_files`, `assignment_files`, `submissions`) points to, that aren't in `replaced_files`, and whose storage `created_at` is older than 1 hour. Never a file a row points to. It runs from the **`Clean up files`** button on the dashboard, and automatically when the teacher opens the dashboard if the last run was 6+ hours ago (`app_meta` key `last_cleanup_at`), via `after()` so the page never waits.
7. **Admin boundary:** delete goes in `src/actions/teacher-students.ts` (already allowed). Clean-up goes in a new `src/actions/maintenance.ts`, added to the `admin-client` importer list in `tests/unit/admin-boundary.test.ts`; the clean-up logic is `src/lib/maintenance/cleanup.ts`, which takes the admin client as a parameter (no import).
8. **Carried (s):** `finalize_submission` refuses before `visible_from` with the existing copy `This isn't open yet.` (redefined from its latest definition).
9. **5A follow-up:** `set_exception` refuses a null `p_excused` (`22004`, programmer error; no user copy).
10. **Carried (k):** every upload (standard and TUS) sends content type `application/octet-stream`, and each bucket's `allowed_mime_types` becomes `{application/octet-stream}`. Downloads already use attachment disposition.
11. **Migrations:** `20261202000001_housekeeping.sql` (Decisions 1, 8, 9) and `20261202000002_octet_stream.sql` (Decision 10), and `20261202000003_storage_listing.sql` (ruling B6, final review: admin-only `list_storage_objects` so clean-up and Delete list storage in one round trip instead of one call per folder). Live needs **22** after 5B.
12. **Deploy:** at most **1** production deploy. Live `db:push` and the push to `main` each need the teacher's go-ahead at that moment.

## Global Constraints

Still in force (unchanged from 5A, abbreviated): test DB `codeclass-test` only, `npm run db:push:test`, never live `db:push` in a task; `t_` names, instants computed once, cleanup registered before creating, `cleanupAfterAll()`, own rows, no real names, never touch `miraz`; migrations forward-only (never edit an applied one), copy latest definition, re-state revoke/grant; no DML grants to `anon`/`authenticated`, whole-schema guard green; `assignments` column grant rule (carried r); functions `SECURITY DEFINER` + `search_path = ''`, `is_teacher()` first; global lock order and modes; refusals `P0001` with exact copy via `rpcErrorMessage`; teacher actions via `teacherClient()` / `requireTeacher`; admin boundary (Decision 7 adds exactly one file); Next.js 16 rules (`connection()` before clock reads, `new Date().getTime()`, none in layouts, read `node_modules/next/dist/docs/` first); client props never carry what the viewer mustn't see; forms `onSubmit` + `startTransition`, buttons disabled until `useHydrated()`; UK time only via `src/lib/time/uk.ts`; reuse, not copies.

**Parallel work (lesson L1 from 5A):** when two tasks run at once on `codeclass-test`, neither runs `npm run test:sweep` and neither runs the timing-sensitive committed DB tests while the other is running suites; the controller runs the sweep afterwards.

**Exact copy (new in 5B):**

| Where | Text |
|---|---|
| Students table column | `Deactivated on` (UK date via `<UkTime>`; `—` when active) |
| Badge on a due row | `Due for deletion` |
| Dashboard notice (n ≥ 1) | `{n} student(s) due for deletion. See Students.` (`student` when n = 1) |
| Row button (deactivated rows only) | `Delete…` |
| Delete panel text | `This permanently erases {displayName}'s login, work, marks, feedback and files. It can't be undone. Weekly backups keep a copy for up to 3 months.` |
| Delete panel link | `Export their data first` |
| Delete confirm label / button | `Type {username} to confirm` / `Delete permanently` |
| Delete success | `{username} was deleted.` |
| Delete refusals | `Deactivate the student before deleting them.` · `The username doesn't match.` · `That student no longer exists.` |
| Export button (every student row) | `Export data`; while running `Preparing export…`; failure `The export failed. Please try again.` |
| `profile.csv` header | `Username,Display name,Joined,Last login,Active,Deactivated on` |
| `items.csv` header | `Type,Title,Show from,Start,Deadline or end,Status,Submitted at,Late,Mark,Out of,Feedback,Marked at,Excused,File` |
| Clean-up button / results | `Clean up files` / `Removed {n} file(s).` (`file` when n = 1) / `Nothing to clean up.` |
| Dashboard line | `Files last cleaned up <UkTime teacher>` or `Files last cleaned up: never` |

## Review Focus

1. **Deleting a student who has replaced versions and an abandoned upload.** Every object in their folders goes (current, replaced, orphan), their `replaced_files` rows go, and **nothing** of another student or of `miraz` is touched. Test: Task 2 api `deleteStudent removes all of the student's rows and objects and nothing else`.
2. **Clean-up racing an upload in progress** (an object younger than 1 hour with no row yet). It is kept. Test: Task 4 api `a recent orphan and every live file are kept`.
3. **Export of a student with no submissions, an excused item and a running test.** The ZIP still has both CSVs with one row per item, and no `files/` entry for items without a file. Test: Task 3 e2e `export of a student with no files still has both CSVs`.
4. **Two items whose files share an original name, or titles with `/`, `:` or quotes.** ZIP paths are unique and safe, and CSV quoting holds. Test: Task 3 unit `zip paths are unique and safe; CSV quotes commas, quotes and newlines`.
5. **Reactivating then re-deactivating a student.** `deactivated_at` is cleared, then set afresh, so they drop off the due list. Test: Task 2 e2e `reactivating clears the date and re-deactivating restarts the 12 months`.

## File map

```
supabase/migrations/20261202000001_housekeeping.sql     (Task 1)
supabase/migrations/20261202000002_octet_stream.sql     (Task 5)
supabase/migrations/20261202000003_storage_listing.sql  (final fix wave, ruling B6)
tests/db/housekeeping.test.ts                           (Task 1)
src/lib/accounts/retention.ts                           (Task 2, pure)
src/lib/accounts/students.ts                            (Task 2: setStudentActive dates; deleteStudent)
src/actions/teacher-students.ts                         (Task 2: deleteStudentAction)
src/app/teacher/students/page.tsx, StudentForms.tsx     (Tasks 2, 3)
src/app/teacher/page.tsx                                (Tasks 2, 4: notice, clean-up)
src/lib/export/build.ts                                 (Task 3, pure: CSV + zip paths)
src/components/ExportButton.tsx                         (Task 3, client)
src/lib/maintenance/cleanup.ts                          (Task 4)
src/actions/maintenance.ts                              (Task 4)
src/lib/files/upload.ts                                 (Task 5)
tests/unit/retention.test.ts, export.test.ts            (Tasks 2, 3)
tests/api/delete-student.test.ts, cleanup.test.ts       (Tasks 2, 4)
tests/e2e/retention.spec.ts, export.spec.ts             (Tasks 2, 3)
```

---

### Task 1: Housekeeping migration (DB)

**Files:**
- Create: `supabase/migrations/20261202000001_housekeeping.sql`, `tests/db/housekeeping.test.ts`

**Interfaces:**
- Produces: `profiles.deactivated_at timestamptz null` (readable by the teacher through the existing `profiles` policy; check `tests/db/access.test.ts` stays green); `finalize_submission` and `set_exception` redefined from their latest definitions with only Decisions 8 and 9 added.
- [ ] **Step 1: Write the failing tests:**
  - `deactivated_at is a nullable timestamptz, null for a new profile, and readable by the teacher but not by another student` (the backfill statement runs once at migration time; Task 2's tests cover setting and clearing it).
  - `finalize before show-from is refused with "This isn't open yet."` (test with a personal start before a show-from moved later, the 5A Task 2 re-review scenario: upload object while visible, move show-from later, finalize → refused, no row).
  - `set_exception refuses a null excused` (`22004`); `false` and `true` still work.
  - Existing `finalize` / `exceptions` suites stay green.
- [ ] **Step 2:** `npx vitest run tests/db/housekeeping.test.ts` → FAIL.
- [ ] **Step 3:** Write the migration (`alter table … add column`, backfill `update public.profiles set deactivated_at = now() where not is_active and role = 'student'`, the two `create or replace` copies); `npm run db:push:test`.
- [ ] **Step 4:** `npm run test:db` → PASS.
- [ ] **Step 5:** Mark (s) DONE in `carried-requirements.md`. **Commit** `feat(db): deactivated_at, finalize refuses before show-from, set_exception refuses null excused (carried s)`

---

### Task 2: Leaving date, deletion list and Delete

**Files:**
- Create: `src/lib/accounts/retention.ts`, `tests/unit/retention.test.ts`, `tests/api/delete-student.test.ts`, `tests/e2e/retention.spec.ts`
- Modify: `src/lib/accounts/students.ts`, `src/actions/teacher-students.ts`, `src/app/teacher/students/page.tsx`, `src/app/teacher/students/StudentForms.tsx`, `src/app/teacher/page.tsx`

**Interfaces:**
- Consumes: `profiles.deactivated_at` (Task 1).
- Produces:
  - `retentionDueAt(deactivatedAt: string): Date`; `isDueForDeletion(deactivatedAt: string | null, nowMs: number): boolean`.
  - `setStudentActive(admin, id, active)` also writes `deactivated_at` (now / null) in the same profile update.
  - `deleteStudent(admin, id: string, typedUsername: string): Promise<{ ok: true; username: string } | { ok: false; message: string }>` per Decision 3 and the exact refusals; lists the `submissions` bucket root, then `{assignment}/{id}/` in each, removes those objects, deletes `replaced_files` rows whose path has `/{id}/` as its second segment in bucket `submissions`.
  - `deleteStudentAction(fd)` (`requireTeacher`, `revalidatePath("/teacher/students")` and `/teacher`).
  - Students page: `Deactivated on` column, `Due for deletion` badge, `Delete…` panel (Decision 3 copy; the `Export their data first` link triggers the Task 3 export for that row once it exists — until then it's rendered by Task 3).
  - Dashboard notice per the copy table, computed after `connection()`.
- [ ] **Step 1: Write the failing tests:**
  - unit `retentionDueAt adds 12 calendar months; leap day; isDueForDeletion boundary (exactly 12 months = due)`.
  - api `deleteStudent removes all of the student's rows and objects and nothing else` (Review Focus 1): two `makeTestUser` students on one homework; student A has a current submission, a replaced version (via a second finalize) and an abandoned object (uploaded, never finalized); student B has a submission. Deactivate A; `deleteStudent(A, A.username)` → A's auth user, profile, rows, objects and `replaced_files` rows gone; B's row and object intact.
  - api `deleteStudent refuses an active student, a wrong username, a teacher id and an unknown id` (exact copy; nothing deleted).
  - e2e `the teacher deactivates, sees the date, and deletes with a typed username` (+ refusal for a wrong username keeps the panel open).
  - e2e `a student deactivated 12+ months ago is flagged and counted on the dashboard` (admin sets `deactivated_at` back 13 months).
  - e2e `reactivating clears the date and re-deactivating restarts the 12 months` (Review Focus 5).
- [ ] **Step 2:** Run them → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `npm test && npm run test:api && npm run test:e2e -- retention students` → PASS; `npm run lint`.
- [ ] **Step 5: Commit** `feat: leaving date, deletion list and permanent delete`

---

### Task 3: Export one student's data (browser ZIP)

**Files:**
- Create: `src/lib/export/build.ts`, `src/components/ExportButton.tsx`, `tests/unit/export.test.ts`, `tests/e2e/export.spec.ts`
- Modify: `package.json` (`fflate`), `src/app/teacher/students/page.tsx`, `src/app/teacher/students/StudentForms.tsx` (the `Export their data first` link)

**Interfaces:**
- Consumes: `student_items` (all kinds, ordered by `effective_due_at`), `profiles` (incl. `deactivated_at`), `createBrowserSupabase()`, `formatUk…` helpers.
- Produces:
  - `toCsv(header: string[], rows: (string | number | null)[][]): string` (BOM + CRLF + RFC 4180).
  - `profileCsv(p: ExportProfile): string`; `itemsCsv(items: StudentItem[]): string` (columns per Global Constraints; Status = `itemLabel`; Late `Yes`/`No`/empty; Excused `Yes`/`No`; File = the zip path or empty).
  - `zipPath(index: number, title: string, originalName: string, taken: Set<string>): string`: `files/{NN} {safeTitle}/{safeName}`; unsafe characters `\ / : * ? " < > |` and control chars become `_`; duplicates get ` (2)`, ` (3)` before the extension.
  - `exportFileName(username: string, now: Date): string` → `codeclass-{username}-{YYYY-MM-DD}.zip` (UK date).
  - `<ExportButton studentId username />` (client): reads, signs each latest submission (60 s, user client), fetches it, zips with `fflate`, triggers a download; copy per the table.
- [ ] **Step 1: Write the failing tests:**
  - unit `zip paths are unique and safe; CSV quotes commas, quotes and newlines` (Review Focus 4), `itemsCsv maps an excused item, a late marked item and an unsubmitted item`, `exportFileName uses the UK date near midnight`.
  - e2e `export contains the profile, one row per item and the latest files` (seed homework with a replaced submission, a marked late item, a test; download; unzip in the test with `fflate`; assert both CSV headers, row count, the latest file's bytes, no replaced version).
  - e2e `export of a student with no files still has both CSVs` (Review Focus 3).
- [ ] **Step 2:** Run them → FAIL.
- [ ] **Step 3:** `npm install fflate` (exact version pinned); implement.
- [ ] **Step 4:** `npm test && npm run test:e2e -- export students` → PASS; `npm run lint && npm run build`.
- [ ] **Step 5: Commit** `feat: export one student's data as a ZIP built in the browser`

---

### Task 4: File clean-up

**Files:**
- Create: `src/lib/maintenance/cleanup.ts`, `src/actions/maintenance.ts`, `tests/api/cleanup.test.ts`
- Modify: `src/app/teacher/page.tsx`, `tests/unit/admin-boundary.test.ts`

**Interfaces:**
- Produces:
  - `runCleanup(admin: SupabaseClient, nowMs: number): Promise<{ removed: number }>` per Decision 6 (lists every bucket recursively, paginates `list` beyond 1000 entries, compares against live rows and `replaced_files`; deletes in batches; writes `app_meta.last_cleanup_at` = now).
  - `cleanUpFilesAction(): Promise<{ ok: true; message: string } | { ok: false; message: string }>` (`requireTeacher`; copy per the table).
  - `maybeCleanUp(): Promise<void>` (reads `last_cleanup_at`; runs only if 6+ hours old or missing; swallows and logs errors) called from the dashboard with `after()`.
  - Dashboard: the `Clean up files` button (client, `useHydrated`), the result line and `Files last cleaned up …`.
- [ ] **Step 1: Write the failing tests** (api, against the test project, every object under `t_` items):
  - `replaced files older than 1 hour are removed with their rows; younger ones stay` (backdate `replaced_at`).
  - `an abandoned upload older than 1 hour is removed` (backdate is not possible for storage `created_at` via the API; use an injected `nowMs` = real now + 2 h).
  - `a recent orphan and every live file are kept` (Review Focus 2; `nowMs` = real now).
  - `teacher orphans in questions/solutions/lectures are removed after 1 hour`.
  - `maybeCleanUp runs at most once every 6 hours` (set `last_cleanup_at` 1 h ago → no run; 7 h ago → runs).
  - unit `admin-client is imported only by teacher-students.ts and maintenance.ts`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement. `runCleanup` always works over the whole project (it has no test-only mode). Because the tests inject `nowMs` = now + 2 h, `cleanup.test.ts` must run when no other suite is using the test project (parallel rule).
- [ ] **Step 4:** `npm test && npx vitest run tests/api/cleanup.test.ts` → PASS; `npm run test:api` → PASS; `npm run lint`.
- [ ] **Step 5: Commit** `feat: file clean-up on the dashboard and every 6 hours`

---

### Task 5: Octet-stream uploads (carried k)

**Files:**
- Create: `supabase/migrations/20261202000002_octet_stream.sql`
- Modify: `src/lib/files/upload.ts`, `tests/api/storage.test.ts`, and every test helper that uploads (`tests/api/helpers.ts` `adminSeed*` / `uploadObject`, `tests/db/committed.ts` `uploadObject`, e2e file fixtures) so they send `application/octet-stream`; `grep -rn "contentType\|upload(" tests/` must show none left with another type.

**Interfaces:** Decision 10. `uploadObject` passes `contentType: "application/octet-stream"` for the standard upload and TUS metadata `contentType` the same; the migration sets `allowed_mime_types = '{application/octet-stream}'` on the four buckets.
- [ ] **Step 1: Write the failing test** (api): `an upload with a non-octet-stream content type is refused by the bucket`; `a 5 MB notebook and a 25 MB lecture still upload` (existing upload-proof stays green).
- [ ] **Step 2:** Run → FAIL. **Step 3:** Migration + code; `npm run db:push:test`.
- [ ] **Step 4:** `npm run test:api && npm run test:e2e -- upload-proof submit lectures` → PASS.
- [ ] **Step 5:** Mark (k) DONE. **Commit** `feat: uploads are octet-stream only (carried k)`

---

### Task 6: Full run, docs, deploy, live checks

- [ ] **Step 1:** `npm run lint && npm test && npm run test:db && npm run test:api && npm run test:e2e && npm run build && npm run test:sweep` → all PASS, 0 left.
- [ ] **Step 2: Docs.** README (*Students who leave*: Deactivate → `Deactivated on` → `Due for deletion` after 12 months → `Delete…`; *Exporting a student's data*; *Clean-up*; take a backup before deleting once Phase 6 backups exist); Total Project Introduction (5B current, 5C next); `project-settings.md` (**22** migrations through `20261202000003_storage_listing.sql`, ruling B6); `carried-requirements.md` ((k), (s) DONE; (e) → Phase 6). Commit `docs: Phase 5B README, restore list, carried requirements`.
- [ ] **Step 3: Deploy once**, only after the teacher says go: `npm run db:push` (live: 22), then fast-forward `main` and push; wait for Netlify `ready`.
- [ ] **Step 4: Live checks:** `ALLOW_LIVE_DB=1 BASE_URL=https://codeclass-tuition.netlify.app npx playwright test retention export students submit login` → PASS. Clean-up is checked live with `ALLOW_LIVE_DB=1 npx vitest run tests/api/cleanup.test.ts` (it only ever deletes files no row points to, so real files are safe by design); then the live sweep shows 0 and `miraz` (and any lecture files of theirs) is unchanged.
- [ ] **Step 5:** Record the deploy in the README. Commit `docs: Phase 5B deploy record`.

## Done when

- Every suite passes locally; the 5B e2e specs pass live.
- On the live site, with `t_` accounts: deactivating shows the date; a student backdated 13 months is flagged and counted on the dashboard; Delete with the typed username erases them completely; Export downloads a ZIP with both CSVs and the latest files; Clean up files removes a replaced file and keeps live ones.
- Carried (k) and (s) are done. At most 1 production deploy. No real student data exists anywhere.
