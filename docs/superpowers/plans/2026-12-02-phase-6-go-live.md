# CodeClass Phase 6 (Go-Live) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** CodeClass is safe to use with real students: a weekly encrypted backup runs from the teacher's PC and is verified, a full backup→restore has been proven, the live site passes the access checks, the dashboard shows "Last backup", and the two real student accounts exist.

**Architecture:** Node/TypeScript scripts under `scripts/` (run with `tsx`, like the existing ones) drive the PostgreSQL 17 client tools and 7-Zip on the teacher's Windows PC. The backup is a `pg_dump` of the app's data (public schema, auth users/identities, migration history) plus every storage file downloaded with the admin key, a SHA-256 manifest, and the settings file — zipped with AES-256 into a Google Drive–synced folder. Verification gates `app_meta.last_backup_at`, which the dashboard reads. The restore test loads a backup into `codeclass-test` (the only spare project on the free plan), checks it, then wipes it back to a clean test database.

**Tech Stack:** Node 22 + `tsx`, `pg`, `@supabase/supabase-js` (admin client in scripts only), PostgreSQL 17.11 client tools (`pg_dump`, `psql`), 7-Zip 26 (`7z`), Windows Task Scheduler, Next.js 16.4.6 (dashboard), Vitest, Playwright.

**Spec:** `ARCHITECTURE.md` §13 (retention), §14 (backups, verification, "Last backup", restore recipe), §16 row 6, §17.2 / §17.4 / §17.5 (live access tests, backup→restore, broken backup, trial week), §18. Research extract with file:line detail: `.superpowers/research/phase6-extract.md` (git-ignored).

**Teacher decisions (2 Dec 2026), binding:**
- Free Supabase plan only. **`codeclass-dev` = production**; **`codeclass-test` = automated tests AND the restore target**. No third project.
- Backups are **AES-256 password-protected** with 7-Zip (installed: `C:\Program Files\7-Zip\7z.exe`).
- Backups go to a folder synced by **Google Drive for Desktop** (the teacher installs it and signs in; path in `.env.local` as `BACKUP_DIR`).
- The password is stored in **`.env.local` as `BACKUP_PASSWORD`** (git-ignored) and the teacher keeps a copy elsewhere.
- **Weekly at Sunday 21:00** (PC local time, Asia/Dhaka) via Windows Task Scheduler, "run as soon as possible after a missed start".
- PostgreSQL 17.11 client tools are installed and on the user PATH; `pg_dump` reaches the live DB through the session pooler (`DATABASE_URL`).
- The real student usernames are known to the controller privately. **They never appear in the repo** (code, docs, tests, commits). Task 8 takes them as command-line input at go-live only.

**Decisions recorded for this phase**

1. **Backup contents** (`codeclass-backup-YYYY-MM-DD.zip`, UK date):
   - `data.sql`: `pg_dump --data-only` of schema `public` (all app tables incl. `app_meta`), tables `auth.users` and `auth.identities`, and `supabase_migrations.schema_migrations`. **Not** `storage.objects` rows (the restore re-creates them by uploading the files).
   - `files/<bucket>/<object path>`: every object in the four buckets, downloaded with the admin client.
   - `manifest.json`: backup time, source project ref, row counts per table, and per file `{bucket, path, bytes, sha256}`.
   - `migrations/` (copies of `supabase/migrations/*.sql`) and `project-settings.md`.
2. **Verification (§14.2) before anything is marked done:** the zip opens with the password; `data.sql` is non-empty and contains a `COPY`/`INSERT` for every app table; every manifest file is present with matching size and SHA-256; row counts in `data.sql` match the manifest. Only then: write `app_meta.last_backup_at` (ISO) with the admin client, and delete zips beyond the newest **12**. A failed verification exits non-zero, writes nothing, deletes nothing.
3. **Safety gates:** `backup` refuses to run unless the target is the live project ref (`LIVE_PROJECT_REF` from `tests/env.ts`); `restore` refuses the live ref and requires `--target codeclass-test` + typing `RESTORE` at a prompt (or `--yes` for the scripted test). Connection strings and passwords are never printed (mask like `scripts/db-push.ts`).
4. **Carried (e) (replay-safe storage policies)** is closed **by procedure**, not by editing applied migrations (forward-only rule): the restore always starts from a reset `codeclass-test` and replays all migrations onto an empty schema, which the restore test proves. Recorded in `carried-requirements.md`.
5. **Carried (t):** new migration `20261203000001_attach_age_guard.sql` redefines `check_file_object` (latest definition, exact copy) to refuse an object whose `storage.objects.created_at` is older than **50 minutes** with the existing copy for an invalid file, so clean-up (1 h) can never delete a file that later becomes live.
6. **"Last backup" on the dashboard (§14.2):** `Last backup: N days ago` (`today` when 0, `1 day ago`), amber after **8** days, red after **14**, and `Last backup: never` in red when the key is missing. Colour is never the only signal (the text carries `— overdue` when amber/red).
7. **Restore test order (§14.4 adapted):** run it **before** the real accounts exist, so the copy in `codeclass-test` holds only `miraz` and `t_` data. After verifying (row counts, file hashes, `miraz` can sign in on a local dev server pointed at the restored project, a `t_` student sees only their work), wipe `codeclass-test` and re-apply migrations; confirm 0 non-`t_` users remain; the test suites run green again.
8. **Live access checks (§17.2)** are a dedicated, live-safe Vitest file `tests/live/access.live.test.ts` run by `npm run test:live` (`ALLOW_LIVE_DB=1` required), using only `t_` users it creates and removes: anon reads nothing; student A can't read or sign B's work; a deactivated student gets nothing; public sign-up is refused; a solution isn't readable before the student's deadline; a wrong-type / non-octet-stream upload is refused. Nothing else is ever pointed at the live DB from Vitest; `tests/env.ts` must refuse `.env.local` unless the file is under `tests/live/`.
9. **Real accounts (Task 8):** created on the live site with the existing `createStudent` path through a one-off script `scripts/create-real-students.ts` that takes usernames and display names as arguments, prints each temporary password once, and stores nothing in the repo; first login forces a new password.
10. **Deploy:** 1 production deploy (migration `20261203000001` + dashboard indicator). The live `db:push` and the push to `main` need the teacher's go-ahead; creating real accounts needs a separate go-ahead.

## Global Constraints

Still in force: test DB `codeclass-test` for every suite (except `test:live`, Decision 8); never run live `db:push` inside a task; `t_` test data, cleanup registered first, instants computed once; no real student names anywhere in the repo; migrations forward-only, copy latest definitions exactly, re-state grants; admin client only in `scripts/`, `tests/`, and the existing allowlisted actions (the admin-boundary test stays green); never print `.env.local`, `.env.test.local`, `DATABASE_URL`, keys or `BACKUP_PASSWORD`; scripts run on Windows (paths with spaces, `.exe` tools on PATH, use `execFile`/`spawn` with argument arrays — never a shell string); Next.js 16 rules for the dashboard change; tokens from `src/lib/ui/styles.ts`; `test:api` sequential, `test:cleanup` alone; never run `test:sweep` while another suite runs.

**Teacher setup before Task 2 can run against live (Task 2 itself is built and tested with fixtures and the test project):** install Google Drive for Desktop and sign in; add to `.env.local`: `BACKUP_DIR=<path inside the synced Google Drive folder>` and `BACKUP_PASSWORD=<a long passphrase>`; keep a copy of the passphrase outside the PC.

## Review Focus

1. **A backup with a missing file or an empty `data.sql`** fails verification and does **not** update "Last backup" or delete old zips (§17.4). Test: Task 3 unit `a broken backup is rejected and nothing is marked done`.
2. **The wrong password, or a corrupted zip,** is reported clearly and never treated as a good backup. Test: Task 3 unit `a zip that won't open with the password fails verification`.
3. **The restore script pointed at the live project** refuses before touching anything. Test: Task 5 unit `restore refuses the live project ref`.
4. **Large files** (25 MB lectures) round-trip byte-for-byte through backup and restore. Test: Task 5 restore test seeds a 25 MB lecture in the test project and compares SHA-256 after restore.
5. **The scheduled run at 21:00 when the PC was off** runs at next start-up, and a failed run leaves the dashboard amber/red rather than silently green. Test: Task 7 checks the created task's settings (`StartWhenAvailable`), plus Task 4's threshold tests.

## File map

```
supabase/migrations/20261203000001_attach_age_guard.sql     (Task 1)
tests/db/attach-age.test.ts                                (Task 1)
scripts/backup.ts                                          (Task 2)
scripts/lib/backup/{dump,files,manifest,zip,retention}.ts  (Task 2)
scripts/lib/backup/verify.ts                               (Task 3)
tests/unit/backup-verify.test.ts, backup-*.test.ts         (Tasks 2, 3)
src/lib/maintenance/last-backup.ts + src/app/teacher/page.tsx (Task 4)
scripts/restore.ts, scripts/lib/backup/restore.ts          (Task 5)
tests/live/access.live.test.ts, tests/env.ts, package.json (Task 6)
scripts/schedule-backup.ps1                                (Task 7)
README.md, ARCHITECTURE.md §14, docs/superpowers/carried-requirements.md, supabase/project-settings.md (Task 7)
scripts/create-real-students.ts                            (Task 8)
```

---

### Task 1: Attach age guard (carried t)
- [ ] **Step 1: Failing tests** (`tests/db/attach-age.test.ts`, `withTx`): `attach_file refuses an object older than 50 minutes` (backdate `storage.objects.created_at`), `replace_file and finalize_submission refuse it too` (they call `check_file_object`), `a fresh object is still accepted`.
- [ ] **Step 2:** RED. **Step 3:** Migration (exact copy of the latest `check_file_object` + the age check); `npm run db:push:test`. **Step 4:** `npm run test:db` → PASS.
- [ ] **Step 5:** Mark (t) DONE and (e) closed by procedure (Decision 4). Commit `feat(db): refuse attaching uploads older than 50 minutes (carried t)`.

### Task 2: Backup script
**Interfaces (produces):** `runBackup(opts: { env: BackupEnv; now: Date; outDir: string; password: string }): Promise<{ zipPath: string; manifest: Manifest }>` and pure helpers `backupFileName(now)`, `buildManifest(...)`, `retentionToDelete(files: string[], keep: 12): string[]`; `npm run backup` (`tsx scripts/backup.ts`).
- [ ] **Step 1: Failing tests:** unit `backupFileName uses the UK date`, `retentionToDelete keeps the newest 12`, `pg_dump arguments include public, auth.users, auth.identities and the migrations table and exclude storage.objects` (argument builder is pure), `the connection string never appears in logged output`; an integration test against **codeclass-test** (`tests/backup/backup.int.test.ts`, run with `npm run test:backup`, alone) that seeds `t_` rows + two files, runs `runBackup` to a temp dir, and checks the zip lists `data.sql`, `manifest.json`, both files with matching SHA-256.
- [ ] **Step 2:** RED. **Step 3:** Implement (Decisions 1, 3; `execFile` with arg arrays; 7z `a -tzip -mem=AES256 -p<pw>` via args, never echoed). **Step 4:** PASS + `npm test`, `npm run lint`.
- [ ] **Step 5:** Commit `feat: encrypted weekly backup script`.

### Task 3: Verification and "Last backup" write
- [ ] **Step 1: Failing tests** (`tests/unit/backup-verify.test.ts` with small fixture zips built in the test): good backup passes; missing file / size mismatch / sha mismatch / empty `data.sql` / missing table section / wrong password / corrupt zip each fail with a clear reason; on failure `markBackupDone` is not called and retention deletes nothing (Review Focus 1, 2).
- [ ] **Step 2–4:** RED → implement `verifyBackup(zipPath, password): Promise<{ ok: true } | { ok: false; reason: string }>` and wire it into `npm run backup` (write `app_meta.last_backup_at` only on success, then retention) → PASS.
- [ ] **Step 5:** Commit `feat: verify each backup before marking it done`.

### Task 4: Dashboard "Last backup"
- [ ] **Step 1: Failing tests:** unit `lastBackupView(iso | null, nowMs)` → text and level for never / today / 1 day / 7 / 8 (amber) / 14 (red); e2e `the dashboard shows Last backup` (seed `app_meta` in the test project: none → `never`, 9 days → amber text with `— overdue`).
- [ ] **Step 2–4:** RED → implement (read with the teacher's client like `last_cleanup_at`, clock read after `connection()`, tokens) → PASS; `npm run test:e2e -- dashboard mobile`.
- [ ] **Step 5:** Commit `feat: Last backup on the teacher dashboard`.

### Task 5: Restore script and the restore test
**Interfaces:** `npm run restore -- --zip <path> --target codeclass-test [--yes]`.
- [ ] **Step 1: Failing tests:** unit `restore refuses the live project ref` (Review Focus 3), `restore requires --target codeclass-test and the RESTORE confirmation`.
- [ ] **Step 2–3:** Implement: reset `codeclass-test` (drop app data, auth users, storage objects via admin API), `npm run db:push:test` (all migrations on an empty schema — proves carried e), `psql -f data.sql`, upload every file with the admin client to its original path, then verify row counts and file SHA-256 against the manifest.
- [ ] **Step 4: The restore test (controller runs it with the teacher's go-ahead, before real accounts exist):** take a real backup of live (`npm run backup`), seed a 25 MB `t_` lecture first if needed for Review Focus 4, restore into `codeclass-test`, verify; sign in as `miraz` on `npm run dev` pointed at the restored project (a temporary env file in the scratchpad — never committed) and open the dashboard; then **wipe `codeclass-test` back to a clean test DB** (`npm run restore -- --reset-only`, then `npm run db:push:test`), confirm 0 non-`t_` users and 0 non-`t_` storage objects, and run `npm test && npm run test:db` green.
- [ ] **Step 5:** Commit `feat: restore script; backup→restore proven`.

### Task 6: Live access checks (§17.2)
- [ ] **Step 1:** `tests/env.ts` refuses to load `.env.local` for any Vitest file outside `tests/live/` (unit test for the guard).
- [ ] **Step 2:** `tests/live/access.live.test.ts` (Decision 8) + `npm run test:live`; every case creates `t_` users/items and cleans up in `afterAll`.
- [ ] **Step 3:** Run against **codeclass-test** first (`ALLOW_LIVE_DB=1` pointed at test via an override) → PASS; the live run happens in Task 8 with the deploy.
- [ ] **Step 4:** Commit `test: live access checks`.

### Task 7: Scheduling and docs
- [ ] **Step 1:** `scripts/schedule-backup.ps1` creates/updates a Task Scheduler task `CodeClass weekly backup` (weekly Sunday 21:00, StartWhenAvailable, run only when the user is logged on, action `npm run backup` in the project folder, log to `BACKUP_DIR\backup.log`); a `-WhatIf`-style dry run prints the task definition (Review Focus 5).
- [ ] **Step 2: Docs.** README: *Backups* (setup: Drive for Desktop, `.env.local` keys, keep the password safe; `npm run backup`; the schedule; what "Last backup" colours mean), *Restoring* (the restore procedure into a project; never into live), *Live checks* (`npm run test:live`), *Usage check* (where to read Netlify credits and Supabase DB/storage/MAU), *Trial week checklist* (§17.5) and *Go-live checklist*. ARCHITECTURE §14 updated to the decided design (pg_dump not Docker, codeclass-test as restore target, free plan facts). `project-settings.md`: 23 migrations; restore notes. `carried-requirements.md`: (e) closed by procedure, (t) done.
- [ ] **Step 3:** Commit `docs: backups, restore, live checks and go-live checklist`.

### Task 8: Go-live (teacher go-aheads required)
- [ ] **Step 1:** Full local run (lint, unit, db, api, cleanup, backup, e2e, build, sweep) → green.
Order (Ruling G9): backup live, restore test, reset test, live `db:push`, merge, live checks, real accounts, schedule, dashboard/usage.
- [ ] **Step 2:** `npm run backup` against live → verified (teacher confirms Google Drive for Desktop + `.env.local` keys).
- [ ] **Step 3 (go-ahead: restore test):** restore that backup into `codeclass-test` and verify (Task 5 Step 4).
- [ ] **Step 4 (mandatory after ANY restore test):** `npm run restore -- --reset-only --target codeclass-test`, then `npm run db:push:test`; confirm 0 non-`t_` users and 0 non-`t_` storage objects, so `codeclass-test` never keeps real data.
- [ ] **Step 5 (go-ahead: db:push and merge):** live `db:push` (23 migrations) and push `main`; wait for the new build.
- [ ] **Step 6:** live e2e (`dashboard mobile login`; the "Last backup" describe is skipped when `BASE_URL` is set) + `npm run test:live` + live sweep → green.
- [ ] **Step 7 (go-ahead: real accounts):** `scripts/create-real-students.ts` with the two usernames and display names given at the prompt; temporary passwords shown once to the teacher for WhatsApp; nothing written to the repo.
- [ ] **Step 8:** controller runs `scripts/schedule-backup.ps1`; start it once → a line in `backup.log`.
- [ ] **Step 9:** dashboard shows `Last backup: today`; usage check. Hand over the trial-week checklist (§17.5); record the deploy and go-live in the README (no student names).

## Done when

A verified, encrypted backup of the live site exists in the Drive-synced folder and the weekly task is scheduled; the dashboard shows "Last backup"; a backup was restored into `codeclass-test`, checked, and the test project wiped clean again; the live access checks pass; carried (e) and (t) are closed; the two real student accounts exist with forced password change; no real student data or names are in the repo or the test project.
