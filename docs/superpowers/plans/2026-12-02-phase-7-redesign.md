# Phase 7 Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give every CodeClass page the canvas's visual language (ink outlines, hard shadows, dot grid, Bricolage/Figtree/JetBrains Mono, playful voice) in light and dark, without changing any feature, data or rule.

**Architecture:** Tokens live as CSS variables in `src/app/globals.css` (light + dark) and are mirrored in `src/lib/ui/tokens.ts` for a contrast unit test. `src/lib/ui/styles.ts` constants are rewritten to the new look (45 files pick it up at once), then a small kit in `src/components/ui/` is used to rework each page group. Role headers move from the root layout into the `(student)`, `teacher` and `account` layouts.

**Tech Stack:** Next.js 16.4.6 App Router (read `node_modules/next/dist/docs/` before framework APIs), Tailwind CSS v4 (`@theme`), `next/font/google`, Vitest, Playwright (chromium + mobile 360×740).

**Spec:** `docs/superpowers/specs/2026-12-02-redesign-design.md` (approved 2 Dec 2026). Canvas source: `.superpowers/research/design-template/*.dc.html` (git-ignored; reference only).

## Global Constraints

- No new features, data, migrations, server actions or queries; presentation and copy only. Existing query results may be re-shaped for display in the page.
- Colour tokens exactly as the spec's table (light) and dark rules; every text/background pair ≥ 4.5:1, large text and UI outlines ≥ 3:1, both modes.
- Fonts via `next/font/google` only: Bricolage Grotesque 700/800, Figtree 400/500/600/700, JetBrains Mono 400/600/700, `display: "swap"`; Geist removed. No runtime requests to third-party hosts.
- Touch targets ≥ 44 px (buttons, inputs, selects, nav pills, tabs, card actions); text links inside sentences exempt.
- No sideways scroll at 360 px on any page (mobile project).
- Status never by colour alone: late = coral hatch + text, not yet = dashed outline + text, marked = green + text, to mark = yellow + text.
- Voice: playful like the canvas for titles and short lines; rules, errors, deadlines, marks and privacy text keep their exact current meaning; no jokes in errors; British English.
- Buttons and links keep their accessible names unless the plan says otherwise; any test matching changed visible text is updated in the same task.
- Icons: inline stroke SVG, decorative ones `aria-hidden="true"`; no emoji; no icon fonts.
- Dark mode follows `prefers-color-scheme`; no toggle. `prefers-reduced-motion`: no motion except the button press offset.
- Real student names never in code, tests, docs or commits (`t_` / `student1` only).
- Security headers in `next.config.ts` unchanged.
- Tests that share the test DB run one suite at a time (never two suites in parallel).

## Review Focus

1. Long unbroken names, usernames and file names at 360 px inside the new cards, tags, avatars and the status grid — must wrap or scroll inside their box, never widen the page (mobile spec gets a long-name case in Tasks 5 and 7).
2. Dark-mode status tags and notices (late hatch, excused, error, "shown once") — must keep AA contrast and stay distinguishable (Task 1 contrast test covers token pairs; Task 7 grid legend in dark is screenshot-reviewed).
3. Error and validation states (wrong login, upload refused, mark out of range, exception refused) — still visible, announced (`role="alert"` where it was) and styled as errors (existing e2e assertions stay green; Task 4 adds a login error style check).
4. The class-test countdown's warning state and "time is up" — at least as prominent as before (Task 6 keeps the existing test-clock e2e green and asserts the warning element is visible).
5. Empty states (no homework, no tests, no students, nothing to mark, never backed up) — each shows a friendly line, not an empty box (Tasks 5–10 each assert one empty state through an existing or new e2e case).

---

### Task 1: Tokens, fonts and the shared class strings

**Files:**
- Modify: `src/app/globals.css`, `src/app/layout.tsx` (fonts only), `src/lib/ui/styles.ts`
- Create: `src/lib/ui/tokens.ts`
- Test: `tests/unit/ui-tokens.test.ts`

**Interfaces:**
- Produces: CSS variables `--cc-ink --cc-page --cc-dot --cc-surface --cc-brand --cc-brand-strong --cc-link --cc-sun --cc-sun-soft --cc-lilac --cc-mint --cc-ok --cc-ok-soft --cc-ok-text --cc-late --cc-late-soft --cc-late-hatch --cc-danger --cc-danger-soft --cc-danger-text --cc-info --cc-muted --cc-secondary --cc-faint --cc-line --cc-empty --cc-outline --cc-shadow` (light in `:root`, dark in `@media (prefers-color-scheme: dark)`), exposed to Tailwind through `@theme inline` as `--color-<name>` (e.g. `bg-sun`, `text-ink`, `border-outline`), plus `--font-display`, `--font-sans`, `--font-mono` and shadow utilities `shadow-hard-sm` (3px), `shadow-hard` (5px), `shadow-hard-lg` (8px), `shadow-key` (`0 4px 0`).
- Produces: `tokens.ts` — `export type TokenName`, `export const lightTokens: Record<TokenName, string>`, `export const darkTokens: Record<TokenName, string>`, `export const contrastPairs: { fg: TokenName; bg: TokenName; min: 3 | 4.5 }[]`, `export function contrastRatio(hexA: string, hexB: string): number` (WCAG relative luminance).
- Produces: every existing export of `styles.ts` keeps its name and meaning, restyled; new exports `pageWrap` (max-w-6xl centred, 16 px gutters, 40 px top on desktop), `titleDisplay`, `sectionTitle`, `monoText`.

- [ ] **Step 1: Write the failing test** `tests/unit/ui-tokens.test.ts`: `contrastRatio("#000000","#FFFFFF")` ≈ 21; `contrastRatio("#0E1A3A","#F3F5FB") >= 4.5`; for each `{fg,bg,min}` in `contrastPairs`, in both `lightTokens` and `darkTokens`, ratio ≥ `min`; `lightTokens` values equal the spec table (`ink #0E1A3A`, `page #F3F5FB`, `brand #2B50E8`, `sun #FFD23F`, `ok #2FBF71`, `late #FF6B4A`, `danger #B0172F`, `muted #4A5574`); a test that `globals.css` declares every `--cc-<token>` for both modes with the same hex as `tokens.ts` (read the file, regex).
- [ ] **Step 2:** `npx vitest run tests/unit/ui-tokens.test.ts` → FAIL (module missing).
- [ ] **Step 3:** Implement `tokens.ts`, the CSS variables and `@theme inline` mapping, body defaults (page colour + dot grid, Figtree, ink text, `:focus-visible` 3 px brand outline offset 3), fonts in the root layout via `next/font/google` (variables `--font-display`, `--font-sans`, `--font-mono`), and rewrite `styles.ts` to the new look (2 px outline borders, radius 12/14/22, hard shadows, 44 px heights, mono badges). Dark shades per spec "Calls" 1; nudge only to pass the test.
- [ ] **Step 4:** `npx vitest run tests/unit/ui-tokens.test.ts` → PASS; `npm run lint`, `npx tsc --noEmit`, `npm test` → PASS.
- [ ] **Step 5:** `npm run test:e2e` (chromium + mobile) → all pass (no copy changed yet).
- [ ] **Step 6: Commit** `feat(ui): design tokens, fonts and restyled shared classes`.

### Task 2: The UI kit and screenshot harness

**Files:**
- Create: `src/components/ui/{Button.tsx,Card.tsx,PageHeader.tsx,StatTile.tsx,StatusTag.tsx,Avatar.tsx,Field.tsx,Notice.tsx,Logo.tsx,EmptyState.tsx}`, `src/lib/ui/avatar.ts`, `src/lib/ui/greeting.ts`, `tests/screens/screens.spec.ts`, `playwright.screens.config.ts`
- Modify: `package.json` (script `screens`), `.gitignore` (`/screens-out/`)
- Test: `tests/unit/ui-avatar.test.ts`, `tests/unit/ui-greeting.test.ts`, `tests/unit/ui-kit.test.tsx` (render with `react-dom/server` `renderToStaticMarkup`)

**Interfaces:**
- Consumes: Task 1 tokens/utilities.
- Produces (all server-safe, no `"use client"`):
  - `Button(props: ButtonHTMLAttributes & { variant?: "primary" | "secondary" | "danger"; size?: "md" | "sm" })`, `LinkButton(props: { href: string; variant?; size?; children; className? } & AnchorAttrs)` using `next/link`.
  - `Card({ tone?: "plain" | "raised" | "highlight" | "once" | "muted"; as?: "section" | "article" | "div" | "li"; className?; children })`.
  - `PageHeader({ eyebrow?: ReactNode; title: ReactNode; highlight?: ReactNode; actions?: ReactNode })` — renders ONE `<h1>` containing `title` then, if given, `highlight` in a yellow `<span>` (so the heading's accessible name is title + " " + highlight).
  - `StatTile({ label: string; value: ReactNode; sub?: ReactNode; tone?: "plain" | "sun" | "late"; href?: string })`.
  - `StatusTag({ kind: "ok" | "late" | "mark" | "open" | "excused" | "info" | "danger" | "neutral"; children })` — mono uppercase chip; `late` carries the hatch, `open` the dashed outline.
  - `Avatar({ id: string; name: string; size?: "sm" | "md" | "lg" })`, `aria-hidden` (name is shown beside it).
  - `Field({ id: string; label: ReactNode; error?: string | null; hint?: ReactNode; children })` — label above, error below with `role="alert"`.
  - `Notice({ tone: "error" | "ok" | "warn" | "once"; title?: ReactNode; children; role?: "alert" | "status" })`.
  - `Logo({ size?: "sm" | "lg"; onDark?: boolean })` — `>_` tile + "codeclass" wordmark; tile `aria-hidden`, wordmark text readable.
  - `EmptyState({ title: string; children?: ReactNode })`.
  - `avatarColor(id: string): "lilac" | "mint" | "sun" | "mist"` (stable string hash mod 4), `initialOf(name: string): string` (first letter, uppercased, `?` for empty).
  - `partOfDay(at: Date, timeZone: string): "Morning" | "Afternoon" | "Evening"` (local hour 5–11 Morning, 12–16 Afternoon, else Evening).
  - `npm run screens -- <group>` → Playwright with `playwright.screens.config.ts` (projects: `light` 1280×900, `dark` 1280×900 `colorScheme: "dark"`, `phone` 360×740) against the local dev server and the TEST project, seeding `t_` data via `tests/api/helpers`, writing `screens-out/<group>/<page>-<project>.png`; groups: `kit` (login, teacher dashboard, student home), `student`, `teacher`, `all`. No dev-only routes are added to the app.

- [ ] **Step 1: Write the failing tests:** `avatarColor` is stable for the same id and spreads 100 random UUIDs across all 4 colours; `initialOf("t_sam") === "T"`, `initialOf("") === "?"`; `partOfDay(new Date("2026-12-02T03:00:00Z"), "Asia/Dhaka") === "Morning"` (09:00 BD), `…T08:00:00Z` → `"Afternoon"` (14:00), `…T14:00:00Z` → `"Evening"` (20:00); kit render tests: `PageHeader` with `highlight="3 to mark."` produces one `h1` whose text is `"Evening, Miraz. 3 to mark."` when title is `"Evening, Miraz."`; `StatusTag kind="late"` markup contains the text and a hatch class; `Field` with `error="Too short"` renders `role="alert"`; `Button` default type is `"button"` unless `type` given.
- [ ] **Step 2:** run them → FAIL.
- [ ] **Step 3:** Implement the kit and helpers; build the screenshot spec (logs in as seeded `t_` teacher/student, visits each page of the group, `fullPage: true`, cleans up its `t_` data).
- [ ] **Step 4:** unit tests PASS; lint, tsc, `npm test` PASS; `npm run screens -- kit` writes PNGs.
- [ ] **Step 5: Commit** `feat(ui): component kit, avatar/greeting helpers, screenshot harness`.

### Task 3: Headers, navigation and layouts

**Files:**
- Modify: `src/app/layout.tsx` (remove `UserBar`/header; keep fonts, `<body>`, Suspense), `src/app/(student)/layout.tsx`, `src/app/teacher/layout.tsx`, `src/components/NavBar.tsx`
- Create: `src/app/account/layout.tsx`, `src/components/AppHeader.tsx`, `src/components/UserMenu.tsx`, `src/components/ui/UkBdClock.tsx` (`"use client"`)
- Test: `tests/unit/ui-clock.test.ts`, e2e updates in `tests/e2e/login.spec.ts`, `tests/e2e/mobile.spec.ts`

**Interfaces:**
- Consumes: `Logo`, `Avatar`/`initialOf`, `formatUk`/`formatBd` from `src/lib/time/uk.ts`.
- Produces: `AppHeader({ variant: "teacher" | "student" | "account"; links?: { href: string; label: string }[] })` (server; loads display name like the old `UserBar`); `NavBar({ links })` becomes a client component using `usePathname()` to set `aria-current="page"` on the active pill (exact match for `/` and `/teacher`, prefix match otherwise); `UkBdClock()` renders `null` until mounted, then `"HH:MM UK · HH:MM BD"` in mono, updating every 60 s, `aria-label="UK time HH:MM, Bangladesh time HH:MM"`; exported pure `clockText(at: Date): string`.
- Header contents: teacher = ink header, `Logo onDark` + lilac `TEACHER` chip, nav (Dashboard, Lectures, Homework, Tests, Marking, Students — same hrefs/labels as today), `UkBdClock`, account button (initial, links to `/account`, accessible name "My account"), Sign out button (same form POST to `/auth/signout`, name "Sign out"). Student = white header, logo, nav (Home, Homework, Class Tests, Lectures, My Progress — same labels), account initial button "My account", Sign out. Account = logo + Sign out (+ "Back" link to `/teacher` or `/` by role on `/account`).
- Nav on phones: one horizontally scrollable strip inside the header (`overflow-x-auto`), pills 44 px tall; page never scrolls sideways.

- [ ] **Step 1: Failing tests:** `clockText(new Date("2026-07-01T13:32:00Z")) === "14:32 UK · 19:32 BD"` (BST), `clockText(new Date("2026-12-02T14:32:00Z")) === "14:32 UK · 20:32 BD"` (GMT); e2e: on `/teacher` the nav link "Dashboard" has `aria-current="page"`; on `/homework` the student link "Homework" has it; "My account" and "Sign out" still reachable by role for both roles.
- [ ] **Step 2:** → FAIL. **Step 3:** Implement. **Step 4:** unit PASS; `npm run test:e2e` all PASS (mobile included).
- [ ] **Step 5:** `npm run screens -- kit` and the controller publishes the first screenshot sheet.
- [ ] **Step 6: Commit** `feat(ui): role headers with active nav and UK/BD clock`.

### Task 4: Login and account pages

**Files:** Modify `src/app/login/page.tsx`, `src/app/login/LoginForm.tsx`, `src/app/account/page.tsx`, `src/app/account/new-password/page.tsx`, `src/app/account/PasswordForm.tsx`; tests `tests/e2e/login.spec.ts`, `tests/e2e/must-change.spec.ts` (and any spec matching the changed headings).

**Interfaces:** Consumes kit (`Logo`, `Field`, `Notice`, `Button`, `Card`).

- Copy (exact): login brand panel `h1` "Practise a little, every day." (with "every day." highlighted), line "Python and competitive programming homework, lectures and feedback. One place for students, parents and your teacher."; form `h2` "Welcome back", sub "Log in with the username your teacher sent you."; forgot-password box "**Forgot your password?** Message your teacher on WhatsApp. They'll reset it and you'll choose a new one when you log in."; foot "There's no sign-up. Accounts are made by your teacher."; error text unchanged "Username or password is incorrect" in `Notice tone="error" role="alert"`. Decorative notebook code card `aria-hidden`. New-password page `h1` "Make it yours" (was "Choose your new password"), sub "You're using a temporary password from your teacher. Choose your own before you start." Account page `h1` "My account" unchanged.
- Phone: login stacks with the form first; brand panel shortened (headline + line, code card hidden below 640 px).

- [ ] **Step 1: Failing e2e:** login error notice has `role="alert"` and the danger background token; heading "Make it yours" on forced change (update must-change spec from "Choose your new password").
- [ ] **Step 2:** → FAIL. **Step 3:** Implement. **Step 4:** `npm run test:e2e -- login must-change mobile` PASS, then full `npm run test:e2e` PASS. **Step 5: Commit** `feat(ui): login and account pages`.

### Task 5: Student home, lectures and progress

**Files:** Modify `src/app/(student)/page.tsx`, `src/app/(student)/lectures/page.tsx`, `src/app/(student)/progress/page.tsx`, `src/components/{PendingCard,ProgressTiles,DownloadButton,YourMark}.tsx`; tests `tests/e2e/home.spec.ts`, `marks-student.spec.ts`, `progress.spec.ts`, `lectures.spec.ts`, `mobile.spec.ts`.

**Interfaces:** Consumes `PageHeader`, `Card`, `StatTile`, `StatusTag`, `EmptyState`, `LinkButton`.

- Home `h1`: `PageHeader title="Hi {display_name},"` with `highlight` "you have N to do" when N ≥ 1 (N = pending count the page already has; "1 thing to do" singular), else title "Hi {display_name}." and highlight "All done for now." Sections keep their `h2` names ("Pending", "Class tests", "My progress", "Recently marked"). Pending items as raised cards: title (display font), due line in mono UK time, status tag, "Open" link button.
- Lectures: cards with file name (mono, wraps), size, date, download button; empty state "No lectures yet. Your teacher will add them here."
- Progress: `ProgressTiles` → `StatTile`s; marks list as cards with mark (big mono), feedback text, status tag.
- Tests updated: "Welcome, Test student" → `/^Hi Test student/`.
- Review Focus 1: mobile spec adds a student whose display name is 40 unbroken characters and a lecture file name of 80 unbroken characters → no sideways scroll on `/` and `/lectures`.

- [ ] Steps: failing e2e (new heading regex, long-name mobile case, empty-state text on `/lectures` for a student with none) → FAIL → implement → `npm run test:e2e` PASS → commit `feat(ui): student home, lectures and progress`.

### Task 6: Student homework and class tests

**Files:** Modify `src/app/(student)/homework/page.tsx`, `homework/[id]/page.tsx`, `tests/page.tsx`, `tests/[id]/page.tsx`, `src/components/{SubmitPanel,SolutionSection,TestClock,QuestionList}.tsx`; tests `homework-student.spec.ts`, `submit.spec.ts`, `test-page.spec.ts`, `test-clock.spec.ts`, `tests-student.spec.ts`, `exceptions-*.spec.ts`, `mobile.spec.ts`.

**Interfaces:** Consumes kit.

- Homework detail: title header with due line (mono UK) and status tag; "The task" card (files), "Hand it in" card (SubmitPanel: upload states, errors in `Notice tone="error"`, success in `Notice tone="ok"` — same texts), "Solution" card ("Solution unlocks when…" wording kept from the current component), mark/feedback card.
- Test page: big mono countdown in a raised card at the top; warning state (existing threshold) uses `Notice tone="warn"` styling plus the coral border; "time is up" state unchanged in text; questions as numbered cards ("Questions" `h2` kept); hand-in panel as above.
- Lists: cards with status tags; empty states "No homework right now." / "No class tests coming up."
- Review Focus 4: test-clock spec asserts the warning element is visible and has the warn styling.

- [ ] Steps: failing e2e (warning visibility/styling; empty-state text on `/tests`) → FAIL → implement → `npm run test:e2e` PASS → `npm run screens -- student`, controller publishes the student sheet → commit `feat(ui): student homework and class tests`.

### Task 7: Teacher dashboard

**Files:** Modify `src/app/teacher/page.tsx`, `src/components/{MarkingQueue,CleanUpFiles,UnlockSolution,UkTime}.tsx`; Create `src/components/HomeworkStatusGrid.tsx`, `src/lib/homework/grid.ts`; tests `tests/unit/homework-grid.test.ts`, `tests/e2e/dashboard.spec.ts`, `mobile.spec.ts`.

**Interfaces:**
- Consumes: `listHomeworkStatus(client, 5, now)` result (each homework: `id, title, dueAt, students[{ studentId, studentName, studentIsActive, …status fields used by itemLabel }]`), `itemLabel`, `partOfDay`, kit.
- Produces: `toGrid(homework: HomeworkStatusRow[]): { columns: { id: string; title: string; dueAt: string }[]; rows: { studentId: string; name: string; inactive: boolean; cells: { label: string; kind: "ok" | "late" | "mark" | "open" | "excused" | "neutral" }[] }[] }` — columns oldest→newest due, rows by student name, a cell's `label` is `itemLabel(s)` and `kind` maps from the same status (marked → ok, late → late, submitted-unmarked → mark, not yet → open, excused → excused, missed → neutral with text "MISSED").

- Header: eyebrow "Week of {d MMMM}" (UK), `PageHeader title="{partOfDay(now,"Asia/Dhaka")}, {teacher display_name}."` highlight "{N} to mark." when queue ≥ 1, else "All marked." Actions: LinkButtons "Upload lecture", "New class test", "New homework" (primary) — accessible names drop the "+ " prefix ("+ New homework" → "New homework"); update tests that use the old names.
- Stat tiles from data already loaded: To mark (sun, links to `/teacher/marking`), Handed in / Late / Missed summed from `glance`.
- "Who's keeping up" = the grid (section `h2` "Homework status" kept for tests), legend, scroll box on phones; below it a compact per-homework list keeping title link, due line, "Solution: uploaded/not uploaded" and `UnlockSolution`.
- "Students at a glance" table restyled (kept, same headers). Marking queue card with ink title bar and count chip ("Needs marking (n)" heading text kept). Last backup line: normal = muted mono line; amber = `Notice tone="warn"`; red = `Notice tone="error"`; `data-testid` and `data-level` kept. Clean-up line and button kept. Due-for-deletion notice kept (`data-testid="due-notice"`).
- Empty: no homework → `EmptyState title="No homework yet."` with the New homework button.
- Tests: "Teacher dashboard" heading → `/^(Morning|Afternoon|Evening), /`.

- [ ] **Step 1:** failing unit tests for `toGrid` (ordering, kind mapping incl. excused and inactive student flag) and e2e (heading regex, grid cell text for a seeded late and marked submission, long student name at 360 px inside the grid's scroll box) → FAIL → implement → unit + `npm run test:e2e` PASS → commit `feat(ui): teacher dashboard with status grid`.

### Task 8: Teacher students page

**Files:** Modify `src/app/teacher/students/page.tsx`, `src/app/teacher/students/StudentForms.tsx`, `src/components/ExportButton.tsx`; tests `students.spec.ts`, `retention.spec.ts`, `export.spec.ts`, `mobile.spec.ts`.

- `PageHeader title="Students"`, sub "Only you make accounts. Each family shares one login." Add-student form in a card (fields unchanged). After creating: `Notice tone="once"` titled "{display name}'s account is ready" with a `SHOWN ONCE` tag, username and temporary password tiles in mono, and "You won't see this password again. {name} picks a new one at first login." (no copy-message button). Reset-password result uses the same panel titled "New temporary password".
- Student cards: `Avatar`, display name, mono username, status tag (`ACTIVE`, `NEW · MUST SET PASSWORD` when must-change, `DEACTIVATED`, `DUE FOR DELETION`), last login if the page has it, actions (Reset password, Rename, Deactivate/Reactivate, Export, Delete) with the same names. Deactivate/Delete confirmations in danger style with the same wording.
- Empty: "No students yet. Add the first one above."
- [ ] Steps: failing e2e (shown-once panel visible with the temp password after create; empty state) → FAIL → implement → `npm run test:e2e` PASS → `npm run screens -- teacher` (dashboard + students), controller publishes → commit `feat(ui): teacher students page`.

### Task 9: Teacher lectures, homework and tests pages

**Files:** Modify `src/app/teacher/lectures/{page.tsx,LectureForms.tsx}`, `src/app/teacher/homework/**`, `src/app/teacher/tests/**`, `src/app/teacher/assignment-form.tsx`, `src/components/{ExceptionForm,StudentStatusList,UkDateTimeField,DeleteHomework}.tsx` where present; tests `lectures.spec.ts`, `homework-teacher.spec.ts`, `solutions-teacher.spec.ts`, `tests-teacher*.spec.ts`, `exceptions-*.spec.ts`, `upload-proof.spec.ts`.

- Lists as cards with status tags (`OPENS {day}`, `DUE {day}`, `TEST · {day}` in mono, info/sun/coral), title, UK due line (+ BD small for teacher, as today). Forms in cards using `Field`; existing labels unchanged. Per-homework detail: sections as cards ("Student status" `h2` kept), exceptions form in a card, files/solution in cards, delete in a danger zone card. Headings "New homework", "New class test", "Edit class test" kept.
- Empty states: "No lectures yet.", "No homework yet.", "No class tests yet." each with its create button.
- [ ] Steps: failing e2e (one empty state per list) → FAIL → implement → `npm run test:e2e` PASS → commit `feat(ui): teacher lectures, homework and tests`.

### Task 10: Marking

**Files:** Modify `src/app/teacher/marking/page.tsx`, `src/components/{MarkForm,MarkingQueue}.tsx` (queue already restyled in Task 7 — reuse); tests `marking.spec.ts`, `marking-homework.spec.ts`.

- Page `PageHeader title="Marking"` (`exact` heading kept), queue list with rows: item title, student, status tag (ON TIME / LATE / EARLY as the data says), "Mark" link button. Mark form in a raised card: submission download, mark input (mono, big), feedback textarea, errors via `Notice tone="error"` (same texts). Empty: `EmptyState title="Nothing to mark. Nice."`.
- [ ] Steps: failing e2e (empty-state text with an empty queue) → FAIL → implement → `npm run test:e2e` PASS → `npm run screens -- all`, controller publishes the full sheet → commit `feat(ui): marking`.

### Task 11: Clean-up, docs and full run

**Files:** Modify `README.md` (short "How it looks" section: fonts, colours, dark mode follows the device; screenshot regeneration `npm run screens -- all`), `ARCHITECTURE.md` §6 (screens follow the Phase 7 design; spec link) and §19 (decision: Phase 7 visual language), `src/lib/ui/styles.ts` (remove exports no longer used).

- [ ] **Step 1:** `git grep -nE "black/|white/|bg-foreground|text-background|font-semibold text-2xl" src` → only intentional uses remain (each justified or removed).
- [ ] **Step 2:** Full local run, one suite at a time: `npm run lint`, `npx tsc --noEmit`, `npm test`, `npm run test:db`, `npm run test:api`, `npm run test:cleanup`, `npm run test:backup`, `npm run test:restore`, `npm run build`, `npm run test:e2e`, `npm run test:sweep` → all green, sweep 0.
- [ ] **Step 3: Commit** `docs: Phase 7 redesign notes`.

### Task 12: Go-live (teacher go-ahead required)

- [ ] **Step 1:** Teacher clicks through on `npm run dev` (light, dark, phone) and approves.
- [ ] **Step 2 (go-ahead):** merge to `main` (no `db:push`; no migrations), wait for the Netlify deploy (`netlify api listSiteDeploys`).
- [ ] **Step 3:** live checks: `ALLOW_LIVE_DB=1 BASE_URL=https://codeclass-tuition.netlify.app npm run test:e2e -- login dashboard mobile home`, `ALLOW_LIVE_DB=1 npm run test:sweep -- --live`; confirm real accounts untouched; README deploy record.
