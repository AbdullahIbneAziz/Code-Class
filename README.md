# CodeClass

A private homework platform for one teacher and their students. Students log in with a username and password, and the teacher manages their accounts. The site runs on Netlify; accounts, data and files live in Supabase (London). The UI is English only.

Design details: [ARCHITECTURE.md](ARCHITECTURE.md). Live site: https://codeclass-tuition.netlify.app

## What this is

It is a web app written with Next.js (a JavaScript framework; think of it as Flask or Django for the browser, with the pages and the server code in one project). You do not need to know Next.js for day-to-day use. This file covers what you need to run and look after it.

Phase 1 included: username login, forced password change at first login, and a teacher page to add, reset, rename and deactivate students.

Phase 2 included:

- Lectures: the teacher uploads, edits and deletes lectures; students download them.
- Homework: the teacher creates it, schedules when it appears, chooses which students get it, attaches question files, edits it under fixed rules and deletes it.
- UK time entry, with BD time shown beside it on teacher screens.
- Student homework list and detail pages with downloads. Hidden or unassigned homework simply shows "not found".
- Student upload: on time, late, replace until marked or the deadline passes, and missed work.
- A student home page with a "pending homework" banner.

Phase 3 includes:

- Marking: a queue of work waiting for a mark, and a mark and comment for each student.
- Solutions: the teacher uploads a solution and students see it under fixed rules.
- Progress: marks, averages and counts for the teacher dashboard and for each student.

Phase 3 went live on 26 October 2026. All 58 browser tests for solutions, marking, the dashboard, student marks, progress, the home page, submitting and login passed on the live site, and the test accounts were removed afterwards.

Phase 4 includes:

- Class tests: the teacher creates and schedules a timed test; students see the title and times first, then the questions at the start; submission closes completely at the end.
- A countdown on the test page with warnings at 10, 5 and 1 minutes.
- Marking a test after it has ended, and the same progress numbers as homework.
- The app now runs on Next.js 16.4.6 (a security upgrade; nothing changes in how you use it).

Phase 5A (live since 1 December 2026) added per-student exceptions: a personal deadline for one student's homework, a personal start and end for one student's test, and excusing a student from an item. See *Exceptions* below.

Phase 5B (live since 2 December 2026) adds housekeeping: the date a student was deactivated, a "Due for deletion" flag after 12 months, permanent Delete, a one-click export of one student's data, and file clean-up. See *Students who leave*, *Exporting a student's data* and *Clean-up* below. It is live.

Phase 5C (live since 2 December 2026) makes the site phone-friendly and polishes dark mode. See *On a phone / dark mode* below.

Phase 6 (live since 2 December 2026) was go-live: encrypted weekly backups to Google Drive, a tested restore, a "Last backup" line on the dashboard, live safety checks, and the real student accounts. See *Backups*, *Restoring*, *Live checks* and *Trial week checklist* below.

Phase 7 (current, live since 3 December 2026) is the redesign of every screen (new look, status tags, marking queue). Phases 1 to 7 are all live.

## On a phone / dark mode

The site works on a phone. Menus wrap onto more than one line instead of running off the screen, the Students list shows as cards instead of a wide table, and long names and titles wrap. Nothing needs sideways scrolling.

Dark mode follows your device's setting: if your phone or computer is set to dark, the site is dark. There is no switch in the app; ask if you want one.

Developer note: `npm run test:e2e` now also runs a `mobile` project (Pixel 5 emulation, 360 px wide) for `tests/e2e/mobile.spec.ts`.

## How it looks

Phase 7 (live since 3 December 2026) gives the whole site one look, inspired by your design canvas. Headings use Bricolage Grotesque, text uses Figtree, and times, usernames and file names use JetBrains Mono. The fonts are bundled with the site, so nothing is fetched from Google when a page opens. Colours are an ink-blue and sunny-yellow palette; a late item is shown with a coral hatch plus the word "Late", an item not yet done with a dashed outline plus words, and a marked one in green plus words, so colour is never the only clue.

Dark mode follows the device, as before. There is still no switch.

To regenerate the screenshots of every page (they go to the test project, never the live one), run `npm run screens -- all`. You can also run `npm run screens -- kit`, `student` or `teacher` for one group. The design is described in `docs/superpowers/specs/2026-12-02-redesign-design.md`.

## Settings you need

Settings live in a file called `.env.local` in the project folder. It is never committed to git. Copy `.env.example` to `.env.local` and fill in the values from supabase.com (Project Settings → API).

| Name | What it is | Secret? |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Address of the Supabase project | No |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public (publishable) Supabase key | No |
| `SUPABASE_SERVICE_ROLE_KEY` | Admin key; can do anything. Never share it or paste it in chat | Yes |
| `DATABASE_URL` | Database connection string; used only on your computer for tests and `db:push` | Yes |
| `NEXT_PUBLIC_LOGIN_EMAIL_DOMAIN` | Fake email ending used for logins: username `student1` becomes `student1@<domain>` | No |

On Netlify the first four (not `DATABASE_URL`) are already set. `NEXT_PUBLIC_` values are baked in when the site is built, so if you change one, deploy again.

## Run it on your computer

1. Install Node.js 22 (nodejs.org, the LTS version).
2. In the project folder run `npm install`.
3. Create `.env.local` as described above.
4. Run `npm run dev` and open http://localhost:3000.

Useful commands:

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the site locally |
| `npm run build` | Production build (what Netlify runs) |
| `npm run lint` | Style and mistake checker |
| `npm test` | Unit tests |
| `npm run test:db` | Database tests |
| `npm run test:api` | API tests (the files run one at a time, so Supabase's sign-in rate limit is not hit) |
| `npm run test:cleanup` | The file clean-up test. It looks at the whole test project, so run it **alone**, never at the same time as another suite |
| `npm run test:backup` | The backup test (backs up the test project). Run it **alone** |
| `npm run test:restore` | The backup-then-restore round trip into `codeclass-test`. It wipes that project, so run it **alone** |
| `npm run test:live` | Safety checks against the live database (see *Live checks*). Run it **alone** |
| `npm run backup` | Make an encrypted backup (see *Backups*) |
| `npm run restore` | Restore a backup into `codeclass-test` only (see *Restoring*) |
| `npm run test:e2e` | Browser tests (Playwright) |
| `npm run db:push` | Apply database migrations to the live Supabase project |
| `npm run db:push:test` | Apply database migrations to the test project |
| `npm run test:sweep` | Delete leftover `t_` test data from the test project |
| `npm run phase0` | Check that username login works against Supabase |
| `npm run create-teacher` | Create the teacher account |
| `npm run reset-teacher-password` | Set a new temporary password for the teacher |

## Test database

All the tests (database, API and browser) use a separate Supabase project called `codeclass-test` (in Frankfurt). The live site never uses it, and the tests refuse to run if they are pointed at the live project.

Set it up once:

1. Create the `codeclass-test` project on supabase.com (Frankfurt, eu-central-1).
2. Copy `.env.test.example` to `.env.test.local` and fill in its values from that project. The file is never committed to git.
3. Set the same Auth options as `supabase/project-settings.md`: public sign-up OFF, Confirm email OFF, Secure password change OFF, no custom SMTP, minimum password length 8.
4. Run `npm run db:push:test` to build the database tables.

After that, `npm run test:db`, `npm run test:api` and `npm run test:e2e` all run against the test project. The browser tests start their own copy of the site on http://localhost:3100, so close nothing: your normal `npm run dev` on port 3000 is left alone (but stop it if the browser tests complain that a server is already running).

Tests clean up after themselves. If one is interrupted, run `npm run test:sweep` to remove leftover `t_` test data from the test project.

Running the browser tests against the live website is possible, but only on purpose. Set `BASE_URL` to the site address and also `ALLOW_LIVE_DB=1`. These tests write `t_` test accounts and homework into the live database (and remove them afterwards), so without `ALLOW_LIVE_DB=1` they stop with the message "Live-site e2e needs ALLOW_LIVE_DB=1". To clear leftovers on the live database use `npm run test:sweep -- --live` with `ALLOW_LIVE_DB=1` set; it only ever deletes things whose name starts with `t_`.

## Create the teacher account

Run this once per Supabase project, from the project folder:

```
npm run -s create-teacher -- --username miraz --name "Your Name" --password <temp>
```

Replace `<temp>` with a temporary password of at least 8 characters. The `-s` flag stops npm from printing the full command back on screen, which would show the password.

In the Windows Command Prompt (cmd), do not use any of these characters in the password: `<` `>` `&` `|` `^` `%`. cmd treats them as special commands and will cut the password short or fail. Use letters, numbers and characters such as `-`, `_`, `.` or `!` instead (or use PowerShell). You will be forced to choose a new password the first time you log in, so the temporary one is only used once.

## Add / reset / rename / deactivate a student

Log in, then open **Students** (`/teacher/students`).

- **Add:** enter a username (lowercase letters, numbers, underscore; starts with a letter; 3 to 20 characters, for example `student1`), a display name, and a temporary password of at least 8 characters. The temporary password is shown once on screen. Copy it and send it to the family on WhatsApp. If you reload the page it is gone. The student must choose a new password at first login.
- **Never give a real student a username starting with `t_`:** the automated test clean-up deletes those accounts.
- **Reset password:** type a new temporary password in the student's row and press Reset password. It is shown once and the student must change it at next login.
- **Rename:** type the new username in the row and press Rename. The student logs in with the new name from then on.
- **Deactivate:** press Deactivate, then Confirm deactivate. The student can no longer log in, but nothing is deleted. Press Reactivate to undo it.

## Students who leave

When a student stops coming, open **Students** and follow these steps.

1. **Deactivate** the student (Deactivate, then Confirm deactivate). They can no longer log in, and nothing is deleted. The row now shows the date under **Deactivated on**.
2. After **12 months** the row gets a **Due for deletion** badge, and the dashboard shows a notice such as "1 student due for deletion. See Students." The 12 months count from the deactivation date.
3. **Reactivate** brings the student back and clears the date. If you deactivate them again later, the 12 months start again from that day.
4. Every deactivated row has a **Delete…** button (a family may ask for deletion before the 12 months are up). It opens a panel. Type the student's username to confirm, then press **Delete permanently**. This erases their login, work, marks, feedback and files for good. It cannot be undone, and weekly backups keep a copy for up to 3 months.
5. Before deleting, use **Export their data first** in the same panel if the family wants a copy.

Once Phase 6 backups exist, take a backup before deleting a student.

Only a deactivated student can be deleted, and only when the typed username matches.

## Exporting a student's data

Every student's row has an **Export data** button (the same export is offered inside the Delete panel). It downloads one ZIP named `codeclass-<username>-<date>.zip` (the date is UK time) holding:

- `profile.csv`: username, display name, joined, last login, active, and the deactivated date;
- `items.csv`: one row per homework and test, with status, times, mark, feedback, whether it was excused, and the file name;
- a `files` folder with the latest file the student submitted for each item (replaced older versions are not included).

The CSV files open in Excel. The ZIP is built in your own browser while you are logged in, so it can take a moment ("Preparing export…") and your computer must stay on the page. If any one file fails to download, the whole export fails with "The export failed. Please try again." so you never get a ZIP with a file missing. Just press the button again.

## Clean-up

Replaced files and abandoned uploads stay in storage until clean-up removes them.

- **Clean up files** (on the dashboard) runs it now and says how many files it removed, or "Nothing to clean up."
- It also runs by itself when you open the dashboard, at most once every 6 hours. The dashboard shows **Files last cleaned up** with the time.
- It only removes files that were replaced, or that nothing points to, and only when they are more than an hour old. A file a homework, lecture, solution or submission still uses is never removed.
- Uploads are now stored under a generic file type. You will not see any change, and downloads keep their original names.

## I forgot my own password

The Supabase dashboard cannot set a password for you here: no emails are sent in this project (your login address, `miraz@email.com`, is not a real mailbox). Use the reset script instead. It runs on your own computer, which holds `.env.local` with the admin key:

```
npm run -s reset-teacher-password -- --username miraz --password <temp>
```

Replace `<temp>` with a temporary password of at least 8 characters (the `-s` flag stops npm from printing it back). The script only needs the username `miraz`. It works for the teacher account only. Then log in with the temporary password: you will be asked to choose a new one straight away.

## Upload a lecture

Log in, open **Lectures**, fill in the inline **Upload lecture** form with a title and the files. Allowed types are `.ipynb`, `.py`, `.pdf`, `.pptx`, `.png` and `.jpg`, up to 25 MB each. Students see it straight away and can download the files. You can edit the title, add or replace files, or delete the lecture later. Deleting is permanent.

## Create and schedule homework

Open **Homework**, then New homework. Fill in the title, instructions, maximum mark, the **show from** time and the **deadline**, and attach question files (`.ipynb`, `.py`, `.pdf`, `.txt`, `.zip`, up to 25 MB).

- Leave **show from** blank to publish now. Otherwise students cannot see it until that time.
- Every active student is ticked by default. Untick anyone who should not get it.
- New students only get work created after they join. Older homework is not added to them automatically.

## Class tests

A class test is a timed piece of work. Open **Tests** (`/teacher/tests`), then **+ New class test**.

- **Create and schedule:** give it a title, instructions, a maximum mark, a **start** and an **end** time (UK time), and attach the question files. **Show from** is optional: leave it blank and students see the test straight away. Students see the title and the start and end times before the test starts, but not the questions.
- **Put the questions in the attached question files, not in the Instructions box.** A student cannot see a test's Instructions until their own start time, and the database enforces this too, but the question files are the proper place for the questions.
- **Countdown and warnings:** once the test is running, the student's page shows a countdown to the end. It warns them at 10, 5 and 1 minutes: "Upload now. Uploads that finish after the end time will not be accepted." The countdown is timed from the server, so on a slow connection it may run a second or two behind. The end time printed in the warning is the authoritative one.
- **Uploads must finish before the end.** There is no grace period. An upload that is still in progress when the end time arrives is refused, and the page closes completely. A student with no accepted upload is shown as missed.
- **Editing a test:** the database enforces the same rules as the form.

| What | When you can change it |
| --- | --- |
| Title and instructions | Any time |
| Maximum mark | Any time until a mark exists; locked once any work has been marked |
| Students (add, or remove one who has not submitted) and question files | Any time |
| Show from | Only while students cannot see the test yet |
| Start time | Only before the start |
| End time | Before the start, or later while it is running (it can only be moved later). Locked after the end |

  Before the start, an end time that is already in the past is refused.
- **Marking:** a student's test can be marked only once that student's test has ended. Then mark it from **Marking** exactly like homework.
- **Deleting:** you can delete a test only until someone has submitted work for it.
- **A sick student:** give that student an exception (see *Exceptions* below). It moves their window, or excuses them, without changing the test for everyone else.

## Exceptions

An exception changes one item for one student, without touching it for the rest of the class.

- **Where:** open the homework's page (or the test's page). Each student's row has an **Exception…** link. Press it to open the form.
- **Homework:** set a **Personal deadline**. It can be later or earlier than the class deadline, and you can set it after the class deadline has passed. Late work can become on time if the new deadline is later.
- **Test:** set a **Personal start** and a **Personal end** (for example, a new window for a student who was ill). The student sees the questions and can upload only inside their own window, and you can mark their work only after their own end.
- **Blank means the class time.** Leave a time blank to use the class time. If you fill in only one of the two test times, the other stays at the class time.
- **Excused:** tick **Excused (doesn't count)**. The item leaves that student's pending list and their averages and counts. If they already uploaded, the file is kept but ignored in the averages. Excused students are not in the marking queue.
- **Save and clear:** **Save exception** saves exactly what the form shows (it replaces the previous exception). **Clear exception** removes the whole exception, including the excuse, and the student goes back to the class times.
- **Limits:** times are UK time, as everywhere else. A test's personal start cannot be before the test's **show from** time. Whatever personal times you set, a student can never upload, or see a solution, before the item's show-from time.
- **Class times can't overtake an exception:** if a change to the class times would leave a student with a test window that ends before it starts, a homework deadline before show-from, or an extended homework deadline that is no longer later than the class deadline, the change is refused and says how many students it affects. Change or remove their exception first.
- **Removing a student loses their exception:** if you remove a student from an item and add them again later, their exception is gone and you must set it again. (Removing is blocked once the student has submitted. Excuse them instead.)
- **Tell the family on WhatsApp.** The student only sees their own times, not that it is an exception, and nothing is sent to them automatically.

## Edit homework after it's published

The database enforces these rules, so the pages cannot get around them.

| What you change | Before anyone has submitted | After someone has submitted |
| --- | --- | --- |
| Title, instructions | Any time | Any time |
| Question file (replace) | Allowed | Allowed, with a warning (see below) |
| Show from | Allowed before it is visible | Locked once visible |
| Deadline later | Allowed | Allowed (late work may become on time) |
| Deadline earlier | Allowed (not before now) | Blocked |
| Maximum mark | Allowed | Locked once any work has been marked |
| Add a student | Allowed | Allowed |
| Remove a student | Allowed | Blocked for a student who has submitted |
| Delete the homework | Allowed | Blocked once anyone has submitted |

If moving the deadline would catch up with a student's extended personal deadline, the change is refused until you change or remove that student's exception (see *Exceptions*).

Replacing a question file shows this warning: students who already downloaded the old file will not see the change, so tell them in class.

## UK time and clock changes

All times you type are UK time. On teacher screens the same moment in Bangladesh time is shown in grey beside it.

- In March, when the clocks go forward, one hour does not exist (01:00 to 02:00). A time in that hour is refused; choose another.
- In October, when the clocks go back, one hour happens twice. If you pick a time in it, the form asks whether you mean BST (the first time) or GMT (the second).

## What students see

- The home page starts with a banner such as "You have 2 pending homeworks" ("1 pending homework" for one).
- Each homework shows as pending, on time, late or overdue. "Late" means handed in after the deadline. "Overdue" means the deadline has passed and nothing is handed in yet; the student can still hand it in and it will count as late. A class test that ended with nothing handed in shows as "Missed", because a test cannot be handed in late.
- A student uploads a `.ipynb` or `.py` file (up to 5 MB). Before the deadline it counts as on time; after it, late.
- A student can replace their file until you mark it or their deadline passes.
- After the deadline, whatever was uploaded is final, whether it was on time or late, so it cannot be swapped for a different file later. A student who has not uploaded yet can still make a first (late) upload. If a student needs to fix a mistake, give them extra time with an exception (see *Exceptions* below).
- If nothing is uploaded by the deadline, the homework shows as overdue (and as "OVERDUE" in your status grid; the grid legend says Overdue). The Submitted and Marked tabs list newest deadline first. Excused work that was never handed in is not listed under Submitted; it appears under a separate Excused tab (shown only when there is some).

## Marking

Work waiting for a mark is listed at **Marking** (`/teacher/marking`). The dashboard shows the same list as **Needs marking (N)**.

1. Download the student's notebook first.
2. Type the mark and a comment (up to 2000 characters).
3. Press **Save**.

- If you see "This student uploaded a new version. Please download it again.", the student has uploaded again since you opened the page. Download the new file, then press Save.
- To correct a mark, change it and press **Update mark**.
- Marking locks the student's file. They cannot replace it any more.
- A class test cannot be marked until that student's test has ended.
- Excused students and deactivated students are not in the queue. You can still mark them from the homework's own page.

## Solutions

On a homework's page, press **Upload solution**. Press **Replace solution** to swap the file later.

A student sees the solution when both of these are true:

1. Their own deadline has passed.
2. They have submitted, they have been excused, or you pressed **Unlock solution for everyone**.

Unlocking cannot be undone. Even after you unlock, each student still waits for their own deadline.

## Progress numbers

The teacher dashboard (**Students at a glance**), the student's home page and the student's **My progress** page (`/progress`) all show the same numbers.

- Late work counts in **Submitted** too.
- Work not handed in (overdue homework, missed tests) counts as 0%. The tiles and the dashboard column call it **Not handed in**.
- Excused work and work not yet marked are left out of the averages.
- There is no automatic penalty for late work.
- A brand-new student shows zeros and dashes.

## Upload proof

25 October 2026, on the live site (https://codeclass-tuition.netlify.app): a 25 MB lecture file uploaded by the teacher (resumable upload) and a 5 MB notebook uploaded and submitted by a student both worked. All 39 other browser tests for login, students, lectures, homework, submitting and the home page also passed on the live site. Test accounts were removed afterwards.

## Backups

Supabase's free plan has no downloadable backups, so CodeClass makes its own: one password-protected zip with the whole database (including logins) and every uploaded file.

**One-time setup**

1. Install **Google Drive for Desktop** and sign in. Make a folder inside the synced Drive folder for the backups.
2. Add two lines to `.env.local`:
   - `BACKUP_DIR=` the full path of that folder
   - `BACKUP_PASSWORD=` a long passphrase, **wrapped in single quotes** (for example `BACKUP_PASSWORD='my long passphrase'`). Without quotes a `#` in it silently cuts the password short, so the scripts refuse to run if that would happen.
3. **Keep a copy of the password somewhere that is not this PC** (a password manager or paper). Without it no backup can ever be opened or restored.
4. PostgreSQL's command-line tools (`pg_dump` and, for restoring, `psql`), 7-Zip and the Supabase CLI must be installed (they already are on this PC).
5. Google Drive must be running (the folder mounted) at Sunday 21:00. If it is not, the scheduled run cannot open its log in `BACKUP_DIR`, so it does not run at all. Nothing is recorded, and the dashboard's *Last backup* turns amber after 8 days.

**Note on the password:** the backup password is passed to 7-Zip on its command line, so another program running as the same Windows user could read it while a backup is running. This is accepted on a single-user PC.

**Making a backup:** run `npm run backup` in the project folder. It writes `codeclass-backup-YYYY-MM-DD.zip` into `BACKUP_DIR`, opens it again with the password, and checks that the data is not empty and every file is present with the right size and checksum. Only then does it record the time (the dashboard's *Last backup*) and delete all but the newest 12 zips (about three months). If a check fails it says so, the dashboard date does not change, nothing old is deleted, and the zip is renamed `*.failed.zip` and kept so you can see what went wrong. Failed zips are never deleted automatically; remove them by hand when you are done with them.

**Weekly schedule:** the backup runs by itself every **Sunday at 21:00** (this PC's time) through Windows Task Scheduler, and runs as soon as the PC is next on if it was off at 21:00. It only runs while you are logged on to Windows. To install or update the task, open PowerShell in the project folder and run:

```
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/schedule-backup.ps1 -DryRun
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/schedule-backup.ps1
```

The first line only shows what would be created. The second creates the task `CodeClass weekly backup`. Each run adds its output to `backup.log` in `BACKUP_DIR` (look there if a backup seems to have failed).

**The "Last backup" line on the teacher dashboard**

| What you see | Meaning |
| --- | --- |
| Normal text, "Last backup: today" or "3 days ago" | All good (7 days or less) |
| Amber, "Last backup: 8 days ago — overdue" | A week has been missed. Run `npm run backup` |
| Red, "Last backup: 14 days ago — overdue" or "never — overdue" | Two weeks missed, or no backup has ever finished. Run `npm run backup` now and check `backup.log` |

If a Sunday backup fails, the date simply stops moving, so it turns amber and then red. It never shows a false green.

## Restoring

A restore only ever goes into the **test** project, `codeclass-test`. The script refuses to touch the live project. This is deliberate: it lets you prove a backup works without risking the real site. If the live project is ever lost (disaster recovery), the script still only restores into `codeclass-test`, because that is the one other project the free plan allows. In plain words:

1. Restore the newest backup into `codeclass-test` with the command below, and check it (teacher login, a student login, a few files).
2. In Netlify, open the `codeclass-tuition` site's environment variables and change the three Supabase values (URL, anon key, service-role key) to those of `codeclass-test`, then redeploy. `codeclass-test` is now the real site.
3. Repoint the safety checks at the new production project (they would otherwise refuse to work, or still treat the dead project as live):
   - In `tests/env.ts` set `LIVE_PROJECT_REF` to the `codeclass-test` project ref. Also search `scripts/` and `tests/` for the old live ref `xkwilscvfsneiovelfil` and for the test ref `ugfdvclccrfbazolmvsw` (`TEST_PROJECT_REF` in `scripts/lib/backup/restore-plan.ts`) and update every hard-coded guard you find (the unit tests that quote them too).
   - Point `.env.local` at the new project (URL, keys, `DATABASE_URL`).
   - Rename or remove `.env.test.local` until a new test project exists, so no test can run against production. The automated tests and `npm run restore` need a separate test project, so set a new one up later (the free plan allows two projects, so the lost live project must be deleted first), then set its ref in `TEST_PROJECT_REF`.
   - Check that the scheduled backup still uses `.env.local` and the right `BACKUP_DIR` (re-run `scripts/schedule-backup.ps1` if the task needs to change).
   - Run `npm run backup` once and check that the dashboard says "Last backup: today".

Files that were mid-upload when the live project was lost cannot be finished; those students upload again. See `ARCHITECTURE.md` section 14.4.

```
npm run restore -- --zip "C:\path\to\codeclass-backup-2026-12-06.zip" --target codeclass-test
```

- It asks you to type `RESTORE` before it does anything. It then **wipes `codeclass-test`** (all its data and files), replays every migration onto the empty project, loads the data, and uploads every file again, checking each one.
- It uses `BACKUP_PASSWORD` from `.env.local` and the test project's keys from `.env.test.local`.
- If a restore stops half-way, the test project may be in a mixed state. Fix the cause (the message says what failed) and run the same command again; it always starts by wiping.
- An older backup is loaded into the **current** database layout. If a newer migration has since added a required column, loading an old backup can fail; the message will say so.
- **After ANY restore test this reset is mandatory**, so `codeclass-test` never keeps real student data and the test suites work again:

```
npm run restore -- --reset-only --target codeclass-test
npm run db:push:test
```

## Live checks

`npm run test:live` runs a small set of safety checks against the **live** site's database: a visitor who is not logged in can read nothing, one student cannot read or sign another's work, a deactivated student gets nothing, public sign-up is refused, a solution is not readable before the student's deadline, and a wrong kind of upload is refused. It only starts when you set `ALLOW_LIVE_DB=1` on purpose (in PowerShell: `$env:ALLOW_LIVE_DB=1; npm run test:live`; add `$env:LIVE_SUITE_TARGET='test'` to rehearse against `codeclass-test` instead). Afterwards clear the two settings so they cannot leak into a later command in the same window: `Remove-Item Env:LIVE_SUITE_TARGET, Env:ALLOW_LIVE_DB -ErrorAction SilentlyContinue`. It uses only temporary accounts whose names start with `t_`, which it creates and removes, and never touches real accounts. Run it alone, and only after a deploy.

## Usage check

Look at these now and then (monthly is plenty), and always before and after the trial week:

- **Netlify credits:** Netlify, open the `codeclass-tuition` team, then Usage. The free plan is 300 credits a month.
- **Supabase:** open the project, then Reports or Settings, then Usage. Check **Database size** (limit 500 MB), **Storage size** (limit 1 GB), **Monthly active users** (limit 50,000) and that the project is not **paused**. If it is paused, see *Supabase project paused*.

## Trial week checklist

Before real students start, spend a week using the live site as the teacher and with two test students (names starting with `t_`):

1. Create, schedule and publish a homework; check a student sees it only after the show-from time.
2. Upload a lecture and a question file; open them as a student.
3. Submit on time, and submit late; check the late rules.
4. Mark the work; check the student sees the marks, and that a solution unlocks only after their deadline.
5. Run a class test with a hard close; check an upload after the close is refused.
6. Give one student an exception (extended deadline) and check it.
7. Export a student's data.
8. Run `npm run backup`, check the dashboard says "Last backup: today". The restore test into `codeclass-test` (see *Restoring*) is done once before go-live, in the go-live checklist below; if you repeat it, always run the reset afterwards.
9. Run `npm run test:live`, then the usage check above.
10. Delete the test students afterwards.

## Go-live checklist

In plain words, in this order (steps 2, 4, 5 and 7 each need your go-ahead):

1. Make a fresh backup of the live site and check it passes (`npm run backup`).
2. **Restore test** (needs your go-ahead): restore that backup into `codeclass-test` (see *Restoring*) and check it: teacher login, a student login, files open.
3. **Reset `codeclass-test`, always, straight after step 2:** `npm run restore -- --reset-only --target codeclass-test`, then `npm run db:push:test`. Confirm there are 0 users and 0 stored files that do not start with `t_`. The test project must never keep real data.
4. Apply the new database migration to the live project (`npm run db:push`) (needs your go-ahead).
5. Merge to `main` so Netlify deploys (one deploy) (needs your go-ahead).
6. Run `npm run test:live` and the browser tests against the live site.
7. Create the real student accounts on the live site and give each family their first password; each student must choose a new one at first login (needs your go-ahead).
8. Install the weekly schedule (`scripts/schedule-backup.ps1`) and start it once by hand to see a line in `backup.log`.
9. Check the dashboard shows "Last backup" as today, check the usage numbers, and keep a copy of the backup password somewhere off this PC.

## Supabase project paused

The free Supabase plan pauses a project after a week with no activity. If the site shows errors or nobody can log in after a quiet spell:

1. Go to supabase.com and open the project.
2. Press **Restore** and wait a few minutes.
3. Try the site again. Nothing is lost.

## Deploying

The site is on Netlify as `codeclass-tuition`. Netlify rebuilds the live site automatically whenever `main` changes on GitHub. Since 25 October 2026 `main` is the production branch, and branch deploys are set to "Deploy only the production branch". You do not need to run a deploy command.

Keep it to a few deploys a month: each deploy uses Netlify credits on the free plan. Check Netlify → Usage now and then. Before merging, run `npm run lint`, `npm test` and `npm run build` so you do not spend a deploy on a broken build.

After a deploy, `ALLOW_LIVE_DB=1 BASE_URL=https://codeclass-tuition.netlify.app npm run test:e2e -- login must-change students upload-proof lectures homework-teacher homework-student submit home solutions-teacher marking marking-homework marks-student dashboard progress tests-teacher test-page test-clock tests-student` runs the browser tests against the live site (`ALLOW_LIVE_DB=1` is required because they create and remove `t_` test data in the live database; in PowerShell set `$env:ALLOW_LIVE_DB=1; $env:BASE_URL='https://codeclass-tuition.netlify.app'` first and clear both afterwards). Then run `ALLOW_LIVE_DB=1 npm run test:sweep -- --live` to remove any leftover `t_` data.

To check the security headers, request a page such as `/login` (for example `curl -sI https://codeclass-tuition.netlify.app/login`). The redirect on `/` has an empty body, so it carries no frame headers, and that is harmless.

Replaced or deleted files stay in storage until the clean-up removes them (see *Clean-up*), so they still count toward the 1 GB budget until then, but students can no longer open them.

## Running costs

Netlify free plan: 300 credits a month (billing period 22nd to 21st).

- 25 October 2026, after the Phase 1 and Phase 2 deploys plus the live browser tests: **15 credits used** this period (2 builds, about 2,300 web requests, 21 MB bandwidth). Each production deploy costs a few credits, so about 10 deploys a month stays well inside the free limit.
- 26 October 2026, after the Phase 3 deploy and its live browser tests: Netlify shows **253 credits available** (it was 269 after Phase 2), so Phase 3's deploy and tests used about 16 credits.
- 1 December 2026, Phase 4 (class tests) deploy: one production deploy of `main` at commit `dcd76b5` (Netlify deploy `6b0eb6ac`, built in 43 s), after the live database got migrations `20261027000001` and `20261027000002` (17 in total). Live checks: 57 browser tests against https://codeclass-tuition.netlify.app all pass (one test-only timing fix, `6c62f0e`, re-run live 5/5), `/` redirects to `/login` with the security headers on the login page, and no `t_` test data was left in the live database. Credits used: read them in Netlify → Usage (the Netlify tools used here can't report them). This was deploy 1 of at most 2 for Phase 4.
- 1 December 2026, Phase 5A (per-student exceptions) deploy: one production deploy of `main` at commit `d8b0017` (Netlify deploy `6b0f0ac0`, built in 29 s), after the live database got migrations `20261201000001` and `20261201000002` (19 in total). Live checks: 38 browser tests (exceptions on homework and tests, marking, test page, login) all pass, the login page has the security headers, no `t_` test data was left, and `miraz` is unchanged. Credits used: read them in Netlify → Usage. This was the only deploy for Phase 5A.
- 2 December 2026, Phase 5B (data housekeeping) deploy: one production deploy of `main` at commit `ebb8e49` (Netlify deploy `6b0f2dec`, built in 31 s), after the live database got migrations `20261202000001`–`000003` (22 in total). Live checks: 20 browser tests (retention, export, students, submit, login) and the 8 clean-up tests all pass against the live project, the login page has the security headers, no `t_` test data was left, and `miraz` is unchanged. Credits used: read them in Netlify → Usage. This was the only deploy for Phase 5B.
- 2 December 2026, Phase 5C (look and feel) deploy: one production deploy of `main` at commit `c0dad8f`; no database changes (still 22 migrations). The new build was serving about 30 s after the push. Live checks: 18 browser tests (the phone sweep of every main page at 360 px, login, and the dark-mode `color-scheme` check) all pass against https://codeclass-tuition.netlify.app, the login page has the security headers, no `t_` test data was left, and `miraz` is unchanged. Credits used: read them in Netlify → Usage. This was the only deploy for Phase 5C.
- 2 December 2026, Phase 6 (go-live): a live backup (`codeclass-backup-2026-12-02.zip`, 12 tables, verified) was restored into `codeclass-test` (23 migrations replayed, every row and checksum matched), then `codeclass-test` was wiped and re-migrated with 0 real users or files left. The live database got migration `20261203000001` (23 in total) and `main` was deployed at commit `cf00fd2`. Live checks: 22 browser tests (dashboard, phone layout, login; the "Last backup" tests are skipped on live) and the 7 live access checks all pass, no `t_` test data was left, and `miraz` is unchanged. The two real student accounts were created with forced password change. The weekly backup task is installed (Sundays 21:00) and its first hand-started run saved and verified `codeclass-backup-2026-12-02-2.zip`. Credits used: read them in Netlify → Usage. This was the only deploy for Phase 6.
- 3 December 2026, Phase 7 (redesign) deploy: one production deploy of `main` at commit `fd31263` (fast-forward from `cf00fd2`); no database changes (still 23 migrations). Live checks: 56 browser tests (login, dashboard, phone layout, student home) against https://codeclass-tuition.netlify.app: 53 passed, 3 skipped (the "Last backup" tests), and 1 phone-sweep test timed out on a slow page load during the 10-minute run and passed when re-run alone. The live clean-up sweep found no `t_` test data, and the 3 real accounts are unchanged. Credits used: read them in Netlify → Usage. This was the only deploy for Phase 7.
- 3 December 2026, QA fixes deploy: the live database got migrations `20261203000002`–`000004` (26 in total), then `main` was fast-forwarded to `a77ad58`. That Netlify build failed (the old site kept serving): the build now runs `npm test`, and the 7-Zip backup tests can't run on Netlify's Linux machine. Fixed in `8c11fc9` (those tests skip when 7-Zip is missing on a non-Windows machine), checked in a Linux Node 22 container, and deployed (Netlify deploy `6b110b23`, built in 45 s). Live checks: 61 browser tests (login, dashboard, phone layout, student home) against https://codeclass-tuition.netlify.app: 58 passed, 3 skipped (the "Last backup" tests). The live clean-up sweep found no `t_` test data, and the 3 real accounts are unchanged (both students still have to change their password at first login). Credits used: read them in Netlify → Usage. This took 2 deploys (1 failed build).
- Supabase: free plan, £0.
