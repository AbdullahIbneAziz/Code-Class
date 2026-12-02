/** Test data is named with a literal "t_" prefix. In a LIKE pattern "_" is a wildcard, so it must be escaped. */
export const TEST_TITLE_LIKE = "t\\_%";

/** The exact check, applied in JS to every row the LIKE pattern returns, before anything is deleted. */
export function isTestTitle(title: string | null | undefined): boolean {
  return typeof title === "string" && title.startsWith("t_");
}
