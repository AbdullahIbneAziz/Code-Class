/** Maps a Supabase signInWithPassword error to the line shown on the login form. */
export function loginErrorMessage(err: { status?: number; code?: string } | null | undefined): string {
  if (err?.status === 429 || err?.code === "over_request_rate_limit") return "Too many attempts. Wait a minute and try again.";
  if (err?.status === 400 || err?.code === "invalid_credentials") return "Username or password is incorrect";
  return "We can't reach the class site right now. Try again in a minute.";
}
