/**
 * Shared look-and-feel class strings (plain constants, no runtime).
 * Colours come from the design tokens in src/app/globals.css (light and dark
 * pairs live there, so nothing here needs a `dark:` variant). Actions are at
 * least 44 px tall; borders are 2 px outlines, shadows are hard offsets.
 */

const touch = "inline-flex min-h-11 items-center justify-center";
/** "Pressed key" feel: the hard shadow shrinks as the button is pushed down. */
const key = "shadow-key active:translate-y-1 active:shadow-none";
const outline = `rounded-[14px] border-2 border-outline bg-surface px-4 font-display font-bold text-ink hover:bg-sun-soft ${key}`;

/** Outlined action button, without a text size (for sites that inherit the surrounding size). */
export const buttonBase = `${touch} ${outline}`;
/** Outlined action button. */
export const buttonClass = `${buttonBase} text-sm`;
/** Filled brand-blue button (login, password). */
export const buttonPrimary = `${touch} rounded-[14px] border-2 border-outline bg-brand px-5 py-2 font-display font-bold text-white hover:bg-brand-strong disabled:opacity-60 ${key}`;
/** Filled ink button (submit panel). */
export const buttonInverted = `${touch} rounded-[14px] border-2 border-outline bg-sun px-5 py-2 font-display text-sm font-bold text-on-fill hover:brightness-95 disabled:opacity-60 ${key}`;
/** Tab pill: the active one is filled, the others outlined. */
export const tabClass = "inline-flex min-h-11 items-center rounded-[14px] border-2 border-outline px-4 font-display text-sm font-bold";
export const tabActive = "bg-sun text-on-fill shadow-hard-sm";
export const tabIdle = "bg-surface text-ink hover:bg-sun-soft";

/** Compact text input (forms in the teacher area). */
export const inputClass = "min-h-11 rounded-xl border-2 border-outline bg-surface px-3 py-1 text-ink";
/** Full-width text input (login, account). */
export const inputFieldClass = "mt-1 min-h-11 w-full rounded-xl border-2 border-outline bg-surface px-3 py-2 text-ink";
/** Roomy input that keeps its natural width (date and time fields). */
export const inputRoomyClass = "mt-1 min-h-11 rounded-xl border-2 border-outline bg-surface px-3 py-2 text-ink";

/** Bordered card (p-4) and the tighter variant (p-3). */
export const cardClass = "rounded-[22px] border-2 border-outline bg-surface p-4 shadow-hard";
export const cardCompactClass = "rounded-[14px] border-2 border-outline bg-surface p-3 shadow-hard-sm";
export const cardHover = "hover:bg-sun-soft";

/** Error text. */
export const alertError = "text-danger-text";
/** Success text. */
export const statusOk = "text-ok-text";
/** Warning box (countdown). */
export const alertWarn = "border-outline bg-sun-soft text-ink";
/** Secondary text. */
export const muted = "text-muted";
/** Smaller, fainter note (suffixes like "UK time"). */
export const mutedFaint = "text-faint";
/** Small neutral chip: mono, uppercase, outlined. */
export const badge = "rounded-lg border-2 border-outline bg-info px-2 py-0.5 font-mono text-xs font-bold uppercase text-ink";
/** Lets file names, usernames and display names with no spaces break instead of pushing the page sideways. */
export const breakText = "[overflow-wrap:anywhere]";
/** Underlined text-link action with a 44 px tap height. */
export const linkButton = "inline-flex min-h-11 items-center font-semibold text-link underline underline-offset-2";

/** Tinted panels: temp-password box (ok) and delete / due-for-deletion notices (danger). */
export const noticeOk = "rounded-[14px] border-2 border-outline bg-ok-soft p-3 text-ink";
export const noticeDanger = "rounded-[14px] border-2 border-danger bg-danger-soft p-3 text-ink";
/** Small red chip. */
export const chipDanger = `rounded-lg border-2 border-danger bg-danger-soft px-2 py-0.5 font-mono text-xs font-bold uppercase ${alertError}`;

/** Page container: centred, 16 px gutters, 40 px top on desktop. */
export const pageWrap = "mx-auto w-full max-w-6xl px-4 py-6 sm:pt-10";
/** Big page title: Bricolage, tight tracking. */
export const titleDisplay = "font-display text-[40px] font-extrabold leading-[1.05] tracking-[-0.03em] text-ink sm:text-5xl lg:text-[56px]";
/** Section heading inside a page. */
export const sectionTitle = "font-display text-2xl font-extrabold tracking-[-0.02em] text-ink";
/** Usernames, times, dates, file names, scores. */
export const monoText = "font-mono text-sm";
