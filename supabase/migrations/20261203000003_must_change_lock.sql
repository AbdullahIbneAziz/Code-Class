-- QA 2026-12-03 Q17: a student's temporary password worked against the Supabase API before they changed it (the
-- forced change was only enforced by the website proxy).
--  * is_active_student(): redefined from 20261024000002_access.sql (its only definition); the only change is
--    "and not p.must_change_password". Same signature, volatility, security definer, search_path and grants. Every
--    student read rule, storage policy and student RPC goes through it, so until the flag is cleared a student sees
--    no lectures, items, files, submissions or progress and can't finalize an upload.
--  * profiles_select: a student's own row stays readable while they must change their password: the proxy reads
--    role / is_active / must_change_password to send them to /account/new-password (no row = treated as inactive =
--    signed out), and the page header reads display_name. The old condition was "own row and is_active_student()",
--    which is the row's own role = 'student' and is_active; the new one tests those columns directly (no helper,
--    no recursion), so it is the old rule minus the flag.
--  * Unchanged on purpose: is_teacher() (a teacher reset by reset-teacher keeps API access; the proxy still forces
--    the change), touch_last_seen() (checks is_active itself), and the password change (auth API plus the
--    service-role client, which bypasses RLS).

create or replace function public.is_active_student() returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'student' and p.is_active and not p.must_change_password
  );
$$;

revoke execute on function public.is_active_student() from public, anon;
grant execute on function public.is_active_student() to authenticated;

drop policy profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using ((id = (select auth.uid()) and role = 'student' and is_active) or (select public.is_teacher()));
