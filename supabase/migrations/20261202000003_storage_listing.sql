-- Phase 5B ruling B6: one round trip lists storage objects for clean-up (runCleanup) and Delete
-- (deleteStudent), instead of one storage-API list call per folder (too slow for serverless limits
-- once a school year of files exists). Reads storage.objects directly, as finalize_submission does.
-- Admin-only: EXECUTE is revoked from public, anon and authenticated and granted only to service_role,
-- so neither a visitor nor the teacher's own session can enumerate object names through it.
-- p_student_id (optional) narrows to submissions/{assignment}/{p_student_id}/... only.

create or replace function public.list_storage_objects(p_buckets text[], p_student_id uuid default null)
returns table (bucket_id text, name text, created_at timestamptz, updated_at timestamptz)
language sql stable security definer
set search_path = ''
as $$
  select o.bucket_id, o.name, o.created_at, o.updated_at
  from storage.objects o
  where o.bucket_id = any(p_buckets)
    and o.bucket_id in ('lectures', 'questions', 'solutions', 'submissions')
    and (p_student_id is null
         or (o.bucket_id = 'submissions' and split_part(o.name, '/', 2) = p_student_id::text))
$$;

revoke execute on function public.list_storage_objects(text[], uuid) from public, anon, authenticated;
grant execute on function public.list_storage_objects(text[], uuid) to service_role;
