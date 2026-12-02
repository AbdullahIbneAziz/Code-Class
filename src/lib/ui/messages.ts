/** Shown when a server action or upload rejects (network drop, server error) instead of returning a result. */
export const GENERIC_ERROR = "Something went wrong. Please try again.";

/** Awaits an action that normally returns `{ ok, message }`; a rejection becomes a failure result, so typed input is kept. */
export async function settle<T extends { ok: boolean }>(run: Promise<T>): Promise<T | { ok: false; message: string }> {
  try {
    return await run;
  } catch {
    return { ok: false, message: GENERIC_ERROR };
  }
}
