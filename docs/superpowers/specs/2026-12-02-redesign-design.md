# Phase 7: CodeClass redesign — design

Date: 2 December 2026. Status: for the teacher's approval (builder check done; calls listed below).

## Intent

CodeClass works, but it has no visual design yet: the starter's black/white defaults, Arial, thin grey borders. The teacher made a design canvas some months ago ("CodeClass Platform UI", 10 screens, saved at `.superpowers/research/design-template/*.dc.html`) and wants the **whole site** redesigned **inspired by that canvas's style**. The canvas is a mood and a visual language, not a spec: since it was drawn the site gained features (class tests, exceptions, marking, housekeeping, export, backups), and those get the same look. The canvas's own invented features (courses and a week view, a progress calendar, a password-strength meter) are **not** being added.

Who it's for: two Class 7 students in England and their parents (friendly, confident, readable), and the teacher in Bangladesh (fast to scan, clear status at a glance).

What success looks like: every page looks deliberately designed and unmistakably like the canvas — playful but tidy, a coding flavour — while every existing feature, flow and test still works, on a phone and in dark mode.

## Goals

- One visual language across all 20 pages and the shared header/nav, built from the canvas.
- A small shared kit (tokens + reusable pieces) so later pages stay consistent for free.
- Light and dark versions, both meeting WCAG AA contrast (4.5:1 body text, 3:1 large text and UI edges).
- Phone-first still holds: no sideways scroll at 360 px; touch targets at least 44 px.

## Non-goals

- No new features, data, database changes or migrations. No courses/weeks, no progress calendar, no password-strength meter, no "copy WhatsApp message" button, no new analytics on the dashboard beyond what the page already computes.
- No change to rules, wording of rules, permissions, time-zone logic or flows.
- Not a pixel copy of the canvas: layouts adapt to the real content.

## Anti-goals (would be a failure even if it "works")

- A feature or a state that worked before is now hidden, harder to reach, or broken (e.g. an error message no longer shown, the test countdown less visible).
- Status shown by colour alone (late vs on time must also differ by pattern, text or shape — the canvas uses hatching and dashed borders for this).
- Text that fails contrast in either mode, or a layout that scrolls sideways on a phone.
- Fonts or assets fetched from a third-party server at run time.
- Real student names in the repo (examples and tests keep `t_` / `student1` names).

## Constraints

- Next.js 16.4.6 App Router, Tailwind CSS v4 (`@import "tailwindcss"` + `@theme` in `src/app/globals.css`), server components; read `node_modules/next/dist/docs/` before using framework APIs.
- Shared class strings live in `src/lib/ui/styles.ts` (used by 45 files); many pages also carry their own utility classes. The redesign changes both.
- Fonts via `next/font/google` (self-hosted at build time, no runtime Google requests). The root layout currently loads Geist.
- Security headers (`next.config.ts`, `frame-ancestors 'none'` etc.) stay as they are.
- Free Netlify plan: the redesign goes live in **one** production deploy at the end.
- Tests: 137 Playwright browser tests (chromium + Pixel 5 at 360×740), unit/db/api suites. Browser tests find things by role and visible text. Where a heading or label's text changes, the test is updated in the same change and the change is called out in review; accessible names of buttons/links that tests rely on stay the same unless there's a reason.
- Real names never in the repo (ARCHITECTURE Decision 7).

## Approaches considered

- **A. Tokens + shared kit, then rework every page with it (chosen).** Every screen ends up designed, borrowing the canvas's layouts where they fit; most work; safe in steps with the browser tests as the net.
- **B. Base-element restyle only** (buttons, inputs, links, headings, tables in `globals.css`). About a day and near-zero risk, but the pages keep today's plain layouts: the old site in new colours, not the canvas.
- **C. A, delivered in two deploys** (base skin first, pages second). Earlier visible change at the cost of a second deploy and a period where pages look half-done.

The teacher chose A ("I have time"), going live in one deploy.

## The visual language (from the canvas)

### Colour tokens (light)

| Token | Hex | Use |
|---|---|---|
| ink | `#0E1A3A` | text, 2 px outlines, hard shadows, dark header |
| page | `#F3F5FB` | page background, with a dot grid `radial-gradient(#D3DAEB 1.2px, transparent 1.2px)` at 22 px |
| surface | `#FFFFFF` | cards, inputs |
| brand (blue) | `#2B50E8`, hover/pressed `#1B36B0` | primary buttons, links, focus ring (3 px, offset 3) |
| sun (yellow) | `#FFD23F`; soft `#FFF3C4` | highlights behind a key phrase, "to mark" state, logo tile, "shown once" panel |
| lilac | `#B9A7FF` | teacher chip, avatar colour, accents |
| mint | `#5EE2A0` | avatar colour, code accents |
| ok (green) | `#2FBF71`; soft bg `#DDF7E8`; text `#0F7A43` | on time / marked / success |
| late (coral) | `#FF6B4A`; soft bg `#FFE0D6`; hatch `repeating-linear-gradient(-45deg, rgba(255,107,74,.45) 0 5px, transparent 5px 10px)` | late, tests |
| danger | `#B0172F`; bg `#FCE3E8`; text `#8F1026` | errors, deactivate/delete |
| info tag | `#E4EAFF` | "opens …" tags |
| text muted | `#4A5574`; secondary `#2E3A5C`; faint `#6B7591` (check AA where used small) | secondary copy |
| line | `#E3E7F0`; dashed/empty `#A3ADC7` | row dividers; "not handed in yet" |

Avatars cycle lilac / mint / sun / light grey by student order (presentation only).

### Dark mode (my call — the canvas is light-only)

Dark keeps the same personality: page `#0B1430` with a faint dot grid (`#1C2A52`), surfaces `#131F42`, text `#E3E9FF`, muted `#A9B4D6`, outlines `#C9D3F0` at 2 px, hard shadows in pure black `#000` (so the offset still reads), brand blue lifted to `#93A9FF` for text/links (buttons keep `#2B50E8` fill with white text), yellow/green/coral fills unchanged with ink text on them. Every pairing must pass AA; the builder adjusts shades that don't. Dark mode follows the device as today (`prefers-color-scheme`); no toggle.

### Type

- **Bricolage Grotesque** (800/700) — page titles, section titles, big numbers, button labels. Titles large and tight: page title ~40 px on phones up to ~56 px on desktop, letter-spacing about −0.03em.
- **Figtree** (400–700) — body and labels, 16–17 px body.
- **JetBrains Mono** (400–700) — usernames, times and dates, file names, scores, status tags (uppercase, small, bold), the logo `>_`.

### Shape and motifs

- 2 px ink outlines; radius 12 px (inputs, small buttons), 14 px (buttons), 20–22 px (cards).
- Hard offset shadows, no blur: cards `5px 5px 0 ink` (hero cards `6–8px`), buttons a "pressed key" `0 4px 0 ink` that shrinks on press.
- Key phrase in a title on a yellow highlight block (e.g. "Evening, Miraz. **3 to mark.**").
- Logo: yellow rounded tile with `>_` in mono + "codeclass" wordmark in Bricolage.
- Status tags: small mono uppercase chips with an ink border (ON TIME, LATE, TO MARK, EXCUSED…).
- Late = coral hatch; not yet = dashed outline; marked = green fill; to mark = yellow fill — never colour alone.
- Icons: inline stroke SVGs (no emoji, no icon font).
- Login: a blue brand panel with the white dot grid, the big friendly headline, and a small notebook-style code card (decorative, `aria-hidden`).

## The shared kit (in `src/lib/ui/` and `src/components/ui/`)

Tokens in `globals.css` (`@theme` + CSS variables with dark overrides) and the existing `styles.ts` constants rewritten to the new look so the 45 importing files change at once. On top of that, small server-safe components: `Button` / `LinkButton` (primary, secondary, danger; sizes), `Card` (plain, raised, highlight), `PageHeader` (eyebrow, title with optional highlighted phrase, actions), `StatTile`, `StatusTag`, `Avatar`, `Field` (label + input + error), `Notice` (error, ok, warn, "shown once"), `Logo`, the app header with nav. Exact component boundaries are the builder's call; the requirement is that pages use the kit rather than restating styles.

## The header and navigation

- **Teacher:** dark ink header (canvas style): logo + lilac `TEACHER` chip, pill nav (active pill = white on ink), a small live clock "14:32 UK · 20:32 BD" in mono (the app already shows BD time to the teacher), the account button showing the teacher's initial, and Sign out. Nav items are the teacher's existing sections (Dashboard, Students, Lectures, Homework, Tests, Marking).
- **Student:** white header with logo and the student's sections (Home, Lectures, Homework, Tests, Progress), the account initial button and Sign out. No BD clock.
- On a phone the nav wraps or scrolls inside its own strip; nothing pushes the page sideways.

## Page by page (20 pages)

Each page keeps its content and actions; this is how it should feel. "Canvas:" names the board it borrows from.

- `/login` — Canvas: Login. Two panels on desktop (brand panel left, form right), stacked on a phone (form first or the brand panel shortened so the form is on screen). Errors in the danger notice. "No sign-up; ask your teacher" note kept.
- `/account/new-password` (forced first-login change) — Canvas: Choose password. Centred raised card, "Make it yours"-style title, live "8 or more characters" and "both match" chips only if they reflect the existing validation rules exactly (no strength meter).
- `/account` — same card style, simpler.
- Student `/` home — Canvas: Student home. Friendly title with the student's display name and a highlighted count ("Hi Sam, you have **2 to do**"), the pending homework as cards with due time (UK, mono), class tests, progress tiles, recently marked.
- `/lectures` (student) and `/teacher/lectures` — lecture list as cards with file type, size and download; teacher upload form in a card.
- `/homework`, `/homework/[id]` (student) — Canvas: Homework detail. Task, files, hand-in panel (submit panel restyled; upload states and errors kept), "Solution unlocks when…" card, marks/feedback card.
- `/tests`, `/tests/[id]` (student) — Canvas: Timed class test. The countdown is prominent (big mono clock, warning state when time is short), questions as numbered cards, hand-in panel.
- `/progress` (student) — Canvas: Progress report (layout and tiles only, no calendar). Progress tiles, marks and feedback list.
- `/teacher` dashboard — Canvas: Teacher dashboard. Page header with greeting and highlighted "N to mark", quick actions (New homework, Upload lecture, New test), stat tiles from the numbers the page already has, "Students at a glance" and "Homework status" restyled; where the existing homework-status data is per student per item, it may be shown as the canvas's status grid (green/hatched/yellow/dashed cells with a legend). "Last backup" line kept with its colours (normal / amber / red) mapped to the new palette.
- `/teacher/students` — Canvas: Teacher: students. Student cards (avatar initial, name, mono username, status tag, last login if the page has it, actions). New-account temporary password in the yellow dashed "SHOWN ONCE" panel. Deactivate / delete confirmations in the danger style. Export, "due for deletion" and clean-up controls kept.
- `/teacher/homework`, `/teacher/homework/new`, `/teacher/homework/[id]` — list as cards with status tags; forms in cards with the new fields; per-student status, exceptions, files and solution sections as cards.
- `/teacher/tests`, `/teacher/tests/new`, `/teacher/tests/[id]` — same pattern as homework.
- `/teacher/marking` — Canvas: Teacher: marking. Queue in the dark-header list style ("Marking queue" + count chip), each row with item, student and status tag and a Mark button; mark form as a card.

## Voice (teacher's decision, 2 Dec 2026)

Playful, like the canvas: friendly titles and short warm lines ("Hi {name}, you have **2 to do**", "Make it yours", "Practise a little, every day.", "Welcome back", "{name}'s account is ready" + SHOWN ONCE). Rules, errors, instructions and anything about deadlines, marks or privacy keep their current exact meaning; no jokes in error messages. Plain British English, short sentences, readable for a Class 7 student.

## Accessibility and behaviour rules

- Real buttons/links/labels stay; focus ring visible (3 px brand outline) in both modes.
- Touch targets ≥ 44 px.
- `prefers-reduced-motion`: no animated effects beyond the button press offset.
- Decorative art (`>_`, code card, dot grid) hidden from screen readers.

## Testing

- All existing suites stay green; browser tests updated only where visible text deliberately changed.
- Mobile project (360 px) checks no sideways scroll on every main page, as today.
- Add a contrast check for the token pairs (a unit test over the token table, both modes).
- Before the deploy: the teacher clicks through the new look locally (`npm run dev`) and approves it.

## Delivery

Branch `phase-7-redesign`, subagent-driven tasks (tokens and kit first, then header/nav, then pages in groups), reviews per task, a final review, full local run, then the teacher's go-ahead for the single deploy (no database step).

## Calls made after the builder check (all mine; the teacher can overrule)

1. **Dark soft colours.** Strong fills (yellow, green, coral, blue buttons) stay as in light mode with ink text. The soft pastel panels and tags (`#DDF7E8`, `#FFE0D6`, `#FCE3E8`, `#FFF3C4`, `#E4EAFF`) get dark tinted versions (deep green/coral/red/amber/blue tints around 15–25 % on the dark surface) with light text, so no light block sits on the navy page. The hatch uses the coral at lower alpha on dark. The contrast unit test covers both token sets.
2. **Header placement.** The header moves out of the root layout into the `(student)` and `teacher` layouts, each with its role's header (the root layout keeps only fonts, tokens and `<body>`). `/login` has no app header (its brand panel carries the logo). `/account` and `/account/new-password` get a minimal header: logo plus Sign out (and a "Back" link on `/account` to the role's home, using the role already loaded for the page).
3. **Clock.** A live teacher-only clock ("14:32 UK · 20:32 BD"): a small client component that renders nothing until mounted (no hydration mismatch) and updates each minute. It is a display of the time zones the app already uses, not a new feature. Students get no clock.
4. **Touch targets.** 44 px minimum for buttons, inputs, selects, nav pills, tabs and card actions; text links inside sentences are exempt. All `styles.ts` constants move to 44 px.
5. **Headings and test text.** Friendlier titles are allowed where the canvas has one (the teacher chose the playful voice, see *Voice*); the meaning of each heading stays, and every test that matches changed text is updated in the same task. Buttons and links keep their accessible names.
6. **Greetings.** Student home: "Hi {display_name}" (+ highlighted "N to do" when there is something to do). Teacher dashboard: "Morning / Afternoon / Evening, {display_name}" by the teacher's Bangladesh time, + highlighted "N to mark" when there is something to mark. Names always from `display_name`; nothing hard-coded.
7. **Status grid.** The dashboard's homework status is already per student per homework, so it is shown as the canvas grid: one row per active student, one column per recent homework, each cell with text (score, `LATE`, `MARK`, `·`, `EXCUSED`) as well as colour/pattern, a legend, and a horizontal scroll box on phones. With no homework yet, an empty-state card instead.
8. **New-password chips.** Dropped. The page keeps its existing validation and error messages, restyled.
9. **Fonts.** Bricolage Grotesque 700/800, Figtree 400/500/600/700, JetBrains Mono 400/600/700 via `next/font/google` with `display: swap`; Geist removed.
10. **Avatar colours.** From a stable hash of the student's id, so a student's colour never changes.
11. **Review checkpoints.** After the kit and after each page group, a screenshot sheet (light, dark, phone) is published for the teacher; at the end the teacher clicks through on the dev server before the deploy.

## Left to the builder

Exact component boundaries and names; exact spacing scale; which canvas layout detail to drop where real content doesn't fit; dark shades that need nudging for contrast; how the nav collapses on phones (wrap vs horizontal scroll), as long as nothing scrolls the page sideways.
