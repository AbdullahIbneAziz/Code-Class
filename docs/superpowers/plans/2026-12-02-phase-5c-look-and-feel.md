# CodeClass Phase 5C (Look and Feel) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every page reads well in dark mode (including native form controls) and works on a phone (360–414 px wide) with no sideways scrolling, using a small set of shared style tokens instead of copied class strings.

**Architecture:** One module of shared Tailwind class tokens (`src/lib/ui/styles.ts`) replaces the copied button / input / card / alert / muted / badge strings and fixes the missing dark pairs in one place. Dark mode keeps following the device setting (Tailwind v4's default `prefers-color-scheme` variant), now with `color-scheme: light dark` so native controls and scrollbars switch too. The phone layout is mobile-first wrapping (nav, header, forms, file rows) plus a card layout for the Students table. A Playwright phone project checks for sideways overflow on every main page. No database changes.

**Tech Stack:** Next.js 16.4.6 (App Router, `viewport` export), Tailwind CSS v4, Playwright (new mobile project), Vitest.

**Spec:** `ARCHITECTURE.md` §16 row 5 ("dark mode, phone layout"), §6 (screens), line ~391 (dark mode is a 🔵 MY CALL). UI audit with file:line inventory: `.superpowers/research/phase5c-ui-audit.md` (git-ignored; implementers read it).

**Scope:**
- **In:** shared style tokens (incl. moving `buttonClass` / `inputClass` out of `src/app/teacher/assignment-form.tsx`), dark-mode gaps, `color-scheme` + `viewport` export, phone layout of every page, touch targets, a mobile e2e project.
- **Out:** a manual Light / Dark / System switch (Decision 1); visual redesign or new colours beyond fixing contrast; Phase 6.

**Decisions recorded for this phase**

1. **Dark mode follows the device only** (ruling C1, made while the teacher was asleep, 2 Dec): no manual switch. The site already does this; a switch needs a custom variant, a no-flash script and a control, and can be added later on request.
2. **`color-scheme: light dark`** on `:root` in `src/app/globals.css`, and `export const viewport = { width: "device-width", initialScale: 1, colorScheme: "light dark" }` in `src/app/layout.tsx` (check the Next 16 `viewport` docs first).
3. **Tokens** in `src/lib/ui/styles.ts` (plain string constants, no runtime): `button`, `buttonPrimary` (if a filled variant exists today), `input`, `card`, `alertError` (`text-red-700 dark:text-red-400`), `statusOk`, `muted`, `badge`, `linkButton`. Each token is the **existing** look (same light-mode appearance) plus the missing dark pair and a ≥ 40 px touch height where it's an action (`min-h-10` / padding). Copy (text) never changes.
4. **Phone layout targets:** at 360 px wide no page scrolls sideways; nav links wrap onto a second line (no hamburger menu); the header wraps and truncates a long display name; containers use `p-4 sm:p-6`; file names and usernames break (`break-words` / `min-w-0`) instead of overflowing; the Students table becomes stacked cards below `sm` (table from `sm` up), with row actions stacked.
5. **Touch targets:** buttons and nav/action links at least 40 px tall on phones; checkboxes and radios get a larger hit area through their label (padding), not a resized control.
6. **No behaviour or copy changes.** Every existing e2e must pass unchanged, apart from selector updates that a reviewer confirms don't weaken them.
7. **Deploy:** at most 1 production deploy; no migrations. The push to `main` needs the teacher's go-ahead.

## Global Constraints

Still in force (abbreviated): test DB `codeclass-test` only; never live `db:push` (none needed); `t_` test data, cleanup registered first, `cleanupAfterAll()`; no real names; reuse, not copies; Next.js 16 rules (read `node_modules/next/dist/docs/` before changing layout/metadata/viewport; no `connection()` in layouts); `useHydrated()` gating and `onSubmit` + `startTransition` unchanged; copy marked exact stays byte-identical; e2e runs one worker; `test:api` sequential; `test:cleanup` alone; a task never runs `test:sweep` while another suite is running.

## Review Focus

1. **Native date/time pickers, checkboxes, radios and file buttons in dark mode** look dark and readable (they ignore Tailwind classes). Test: Task 1 e2e `the page declares color-scheme light dark` (computed style on `:root` and the viewport meta) plus a manual screenshot note in the report.
2. **A very long username / display name / file name on a 360 px phone** doesn't push the page sideways. Test: Task 4 mobile spec seeds a 20-char username, a 60-char display name and a 100-char file name and asserts no horizontal overflow.
3. **The teacher's 6-link nav on a 360 px phone** wraps and every link stays tappable (≥ 40 px). Test: Task 4 mobile spec.
4. **The BST/GMT radios on the clock-change night on a phone** stay usable. Test: Task 4 mobile spec opens the homework form with a repeated-hour time and asserts both radios are visible and within the viewport.
5. **The Delete panel and Students cards on a phone** fit and keep the typed-username flow working. Test: Task 4 mobile spec deactivates a `t_` student and completes Delete on the phone viewport.

## File map

```
src/lib/ui/styles.ts                         (Task 1, new)
src/app/globals.css, src/app/layout.tsx      (Task 1)
src/app/teacher/assignment-form.tsx          (Task 1: tokens moved out)
~16 files using the copied class strings     (Task 1, per the audit)
src/components/NavBar.tsx, UserBar, layouts  (Task 2)
src/app/teacher/students/page.tsx, StudentForms.tsx, file-row components (Task 3)
playwright.config.ts, tests/e2e/mobile.spec.ts (Task 4)
tests/unit/ui-tokens.test.ts                 (Task 1)
```

---

### Task 1: Shared style tokens, dark-mode gaps, color-scheme and viewport

**Files:** Create `src/lib/ui/styles.ts`, `tests/unit/ui-tokens.test.ts`; Modify `src/app/globals.css`, `src/app/layout.tsx`, `src/app/teacher/assignment-form.tsx`, `src/components/ExceptionForm.tsx` and every file the audit lists under "Duplicated colour/style patterns" and "Dark mode gaps".

**Interfaces:** Produces the tokens in Decision 3 (exported string constants). Later tasks use them.

- [ ] **Step 1: Write the failing tests:** unit `no source file uses text-red-600 (or another audited colour) without a dark: pair` (scan `src/**/*.tsx` for the audited light-only colour classes on the same className string); unit `buttonClass/inputClass are imported from @/lib/ui/styles only` (no route module exports them); e2e (in an existing spec or a small `theme.spec.ts`) `the page declares color-scheme light dark` (computed `color-scheme` on `html` and the `viewport` meta content).
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement: tokens, replace copies (no visual change in light mode except the touch height), fix dark pairs, `color-scheme`, `viewport`.
- [ ] **Step 4:** `npm test && npm run lint && npm run build`; then the full e2e (`npm run test:e2e`) → PASS (class changes touch every page).
- [ ] **Step 5: Commit** `refactor: shared UI style tokens; dark-mode gaps; color-scheme and viewport`

### Task 2: Phone shell (nav, header, containers, touch targets)

**Files:** Modify `src/components/NavBar.tsx`, the header/`UserBar` in `src/app/layout.tsx` (or its component), `src/app/(student)/layout.tsx`, `src/app/teacher/layout.tsx` and page containers listed in the audit.

- [ ] **Step 1: Write the failing tests:** a temporary mobile check is not available until Task 4, so add Playwright tests in `tests/e2e/mobile.spec.ts` now using `test.use({ viewport: { width: 360, height: 740 } })` for: `teacher nav wraps and every link is at least 40 px tall`, `student nav wraps`, `the header fits with a 60-character display name`, `the dashboard and student home have no horizontal overflow` (`document.documentElement.scrollWidth <= window.innerWidth`).
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement Decision 4–5 for the shell. **Step 4:** `npm run test:e2e -- mobile login home dashboard` → PASS; `npm run lint`.
- [ ] **Step 5: Commit** `feat: phone-friendly nav, header and page containers`

### Task 3: Tables, row actions and long strings

**Files:** Modify `src/app/teacher/students/page.tsx`, `src/app/teacher/students/StudentForms.tsx` (RowActions, Delete panel, TempPassword), and the four file-row components the audit lists (lecture/question/solution/submission rows), plus any other "breaks/cramped" item in the audit.

- [ ] **Step 1: Write the failing tests** (add to `mobile.spec.ts`, 360 px): `the Students page has no horizontal overflow and each student shows as a card with its actions`; `a 100-character file name wraps on the homework and lectures pages`; `the Delete panel fits and Delete works on a phone` (Review Focus 5); `the BST/GMT radios fit on a phone` (Review Focus 4).
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement (cards below `sm`, table from `sm`). **Step 4:** `npm run test:e2e -- mobile students retention export lectures homework-teacher` → PASS; `npm run lint`.
- [ ] **Step 5: Commit** `feat: phone-friendly Students page, row actions and long names`

### Task 4: Mobile Playwright project and full phone sweep

**Files:** Modify `playwright.config.ts`; extend `tests/e2e/mobile.spec.ts`.

- [ ] **Step 1:** Add a `mobile` project (`devices["Pixel 5"]`, `testMatch: /mobile\.spec\.ts/`) next to `chromium`, and make `chromium` ignore `mobile.spec.ts` so it isn't run twice. Keep `workers: 1`.
- [ ] **Step 2:** Extend `mobile.spec.ts` with a sweep: as teacher and as student, visit every main page (dashboard, students, lectures, homework list/detail/new, tests list/detail/new, marking, account; student home, homework, class tests, test page, progress, lectures) and assert no horizontal overflow, using seeded `t_` data with long names (Review Focus 2).
- [ ] **Step 3:** `npm run test:e2e -- mobile` (both projects pick up correctly) → PASS; fix any page that fails (smallest change, tokens first).
- [ ] **Step 4:** Full `npm run test:e2e` → PASS. **Commit** `test: phone viewport project and page sweep`

### Task 5: Full run, docs, deploy, live checks

- [ ] **Step 1:** `npm run lint && npm test && npm run test:db && npm run test:api && npm run test:cleanup && npm run test:e2e && npm run build && npm run test:sweep` → all PASS.
- [ ] **Step 2: Docs.** README: Phase 5C, "works on a phone", "dark mode follows your device setting"; Total Project Introduction (5C done, Phase 6 next); carried-requirements (move `buttonClass`/`inputClass` item DONE). Commit `docs: Phase 5C README and project status`.
- [ ] **Step 3: Deploy once, only after the teacher says go** (no migrations): fast-forward `main` and push; wait for Netlify `ready`.
- [ ] **Step 4: Live checks:** `ALLOW_LIVE_DB=1 BASE_URL=https://codeclass-tuition.netlify.app npx playwright test mobile login` → PASS; live sweep 0; `miraz` unchanged.
- [ ] **Step 5:** Deploy record in the README.

## Done when

Every suite passes locally; on a 360 px phone every main page has no sideways scroll, nav links wrap and are tappable, long names wrap, and the Students page shows cards; dark mode makes native controls dark; the mobile e2e passes live; no behaviour or copy changed.
