/**
 * Shared look-and-feel class strings (plain constants, no runtime).
 * Light mode keeps the original appearance; every colour has its dark pair
 * (dark mode follows the device) and actions are at least 40 px tall.
 */

const outline = "rounded border border-black/20 px-3 hover:bg-black/5 dark:border-white/25 dark:hover:bg-white/10";
const touch = "inline-flex min-h-10 items-center justify-center";

/** Outlined action button, without a text size (for sites that inherit the surrounding size). */
export const buttonBase = `${touch} ${outline}`;
/** Outlined action button. */
export const buttonClass = `${buttonBase} text-sm`;
/** Filled button on the page colours (login, password). */
export const buttonPrimary =
  "inline-flex min-h-10 items-center justify-center rounded bg-foreground px-4 py-2 font-medium text-background disabled:opacity-60";
/** Filled button, inverted black/white (submit panel). */
export const buttonInverted =
  "inline-flex min-h-10 items-center justify-center rounded bg-black px-4 py-2 text-sm text-white disabled:opacity-60 dark:bg-white dark:text-black";
/** Tab pill: the active one is inverted, the others outlined. */
export const tabClass = "inline-flex min-h-10 items-center rounded px-3 text-sm";
export const tabActive = "bg-black text-white dark:bg-white dark:text-black";
export const tabIdle = "border border-black/20 dark:border-white/25";

/** Compact text input (forms in the teacher area). */
export const inputClass = "rounded border border-black/20 px-2 py-1 dark:border-white/25 dark:bg-transparent";
/** Full-width text input (login, account). */
export const inputFieldClass = "mt-1 w-full rounded border border-black/20 bg-transparent px-3 py-2 dark:border-white/25";
/** Roomy input that keeps its natural width (date and time fields). */
export const inputRoomyClass = "mt-1 rounded border border-black/20 bg-transparent px-3 py-2 dark:border-white/25";

/** Bordered card (p-4) and the tighter variant (p-3). */
export const cardClass = "rounded border border-black/15 p-4 dark:border-white/20";
export const cardCompactClass = "rounded border border-black/15 p-3 dark:border-white/20";
export const cardHover = "hover:bg-black/5 dark:hover:bg-white/10";

/** Error text; pair of text-red-700 / text-red-400 reads on both backgrounds. */
export const alertError = "text-red-700 dark:text-red-400";
/** Success text. */
export const statusOk = "text-green-700 dark:text-green-400";
/** Warning box (countdown). */
export const alertWarn = "border-amber-500 bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-100";
/** Secondary text. */
export const muted = "text-black/70 dark:text-white/70";
/** Smaller, fainter note (suffixes like "UK time"). */
export const mutedFaint = "text-black/60 dark:text-white/60";
/** Small neutral chip. */
export const badge = "rounded bg-black/10 px-2 py-0.5 text-xs dark:bg-white/15";
/** Lets file names, usernames and display names with no spaces break instead of pushing the page sideways. */
export const breakText = "[overflow-wrap:anywhere]";
/** Underlined text-link action with a 40 px tap height. */
export const linkButton = "inline-flex min-h-10 items-center underline";

/** Tinted panels: temp-password box (ok) and delete / due-for-deletion notices (danger). */
export const noticeOk = "rounded border border-green-600/40 bg-green-600/10 p-3";
export const noticeDanger = "rounded border border-red-600/40 p-3";
/** Small red chip. */
export const chipDanger = `rounded bg-red-600/15 px-2 py-0.5 text-xs ${alertError}`;
