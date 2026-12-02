-- Phase 6 Task 1 (carried t): refuse attaching an upload whose newest stamp is older than 50 minutes.
-- Clean-up deletes objects no row points to once max(created_at, updated_at) is more than 1 hour old. Refusing
-- anything older than 50 minutes means an object clean-up has picked can never become live between clean-up's
-- last re-check and its delete. Same stamp rule as clean-up: the newer of created_at / updated_at; a missing
-- created_at counts as brand new (clean-up never deletes it, so it is safe to attach).
-- The refusal reuses the existing copy for an unusable upload: 'That upload wasn''t found. Please try again.'
--  * check_file_object (called by attach_file and replace_file): redefined from 20261025000002_files_lectures.sql
--    (its only definition); the only change is the age check, after the 'attached' check. It has no access to a
--    caller's clock, so it reads clock_timestamp() itself; both callers call it after their locks, so the read
--    is still lock-then-clock.
--  * finalize_submission (does NOT call check_file_object; it has its own path check): redefined from
--    20261202000001_housekeeping.sql; the only change is the age check using the existing t (read after the
--    locks), placed after the idempotent "same path already submitted" return so a retried finalize of a live
--    submission still succeeds.

create or replace function public.check_file_object(p_bucket text, p_parent_id uuid, p_object_path text)
returns bigint
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_size bigint;
  v_created timestamptz;
  v_updated timestamptz;
begin
  if p_object_path is null
     or p_object_path !~ ('^' || p_parent_id::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[a-z0-9]{1,10}$') then
    raise exception 'That upload wasn''t found. Please try again.' using errcode = 'P0001';
  end if;
  select (o.metadata->>'size')::bigint, o.created_at, o.updated_at into v_size, v_created, v_updated
  from storage.objects o
  where o.bucket_id = p_bucket and o.name = p_object_path;
  if not found or v_size is null then
    raise exception 'That upload wasn''t found. Please try again.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.lecture_files where object_path = p_object_path)
     or exists (select 1 from public.assignment_files where object_path = p_object_path)
     or exists (select 1 from public.submissions where object_path = p_object_path)
     or exists (select 1 from public.replaced_files where bucket = p_bucket and object_path = p_object_path) then
    raise exception 'That file is already attached.' using errcode = 'P0001';
  end if;
  -- Carried (t): clean-up may already have picked anything older than 50 minutes.
  if v_created is not null and greatest(v_created, v_updated) < clock_timestamp() - interval '50 minutes' then
    raise exception 'That upload wasn''t found. Please try again.' using errcode = 'P0001';
  end if;
  return v_size;
end;
$$;
revoke execute on function public.check_file_object(text, uuid, text) from public, anon, authenticated;

create or replace function public.finalize_submission(p_assignment_id uuid, p_object_path text, p_original_name text)
returns uuid
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  s public.assignment_students%rowtype;
  a public.assignments%rowtype;
  cur public.submissions%rowtype;
  t timestamptz;
  v_opens timestamptz;
  v_due timestamptz;
  v_ext text;
  v_size bigint;
  v_name text;
  v_id uuid;
  v_assigned boolean;
  v_created timestamptz;
  v_updated timestamptz;
begin
  if v_uid is null or not (select public.is_active_student()) then
    raise exception 'Your account is not active.' using errcode = 'P0001';
  end if;

  -- Locks first: the assignment (key share), then this student's assignment_students row.
  perform 1 from public.assignments where id = p_assignment_id for key share;
  if not found then
    raise exception 'That item no longer exists.' using errcode = 'P0001';
  end if;
  select * into s from public.assignment_students
    where assignment_id = p_assignment_id and student_id = v_uid for update;
  v_assigned := found;
  -- Then the clock, once. Everything below uses t.
  t := clock_timestamp();

  if not (select public.is_active_student()) then
    raise exception 'Your account is not active.' using errcode = 'P0001';
  end if;
  if not v_assigned or s.excused then
    raise exception 'This isn''t assigned to you.' using errcode = 'P0001';
  end if;

  -- Read after the lock so a concurrent update_assignment that committed is visible.
  select * into a from public.assignments where id = p_assignment_id;

  if p_object_path is null
     or p_object_path !~ ('^' || p_assignment_id::text || '/' || v_uid::text
                          || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(ipynb|py)$') then
    raise exception 'That upload wasn''t found. Please try again.' using errcode = 'P0001';
  end if;
  select (o.metadata->>'size')::bigint, o.created_at, o.updated_at into v_size, v_created, v_updated
    from storage.objects o
    where o.bucket_id = 'submissions' and o.name = p_object_path and o.owner_id = v_uid::text;
  if not found or v_size is null
     or exists (select 1 from public.replaced_files where bucket = 'submissions' and object_path = p_object_path) then
    raise exception 'That upload wasn''t found. Please try again.' using errcode = 'P0001';
  end if;

  select * into cur from public.submissions where assignment_id = p_assignment_id and student_id = v_uid;
  if found and cur.object_path = p_object_path then
    return cur.id;
  end if;

  -- Carried (t): clean-up may already have picked anything older than 50 minutes.
  if v_created is not null and greatest(v_created, v_updated) < t - interval '50 minutes' then
    raise exception 'That upload wasn''t found. Please try again.' using errcode = 'P0001';
  end if;

  v_opens := coalesce(s.opens_at_override, a.opens_at);
  v_due := coalesce(s.due_at_override, a.due_at);
  -- Carried (s): nothing is accepted before show-from, whatever the personal start.
  if t < a.visible_from then
    raise exception 'This isn''t open yet.' using errcode = 'P0001';
  end if;
  if t < v_opens then
    raise exception 'This isn''t open yet.' using errcode = 'P0001';
  end if;
  if a.kind = 'test' and t >= v_due then
    raise exception 'The test has closed. Uploads that finish after the end time are not accepted.' using errcode = 'P0001';
  end if;
  if cur.id is not null then
    if cur.mark is not null or cur.marked_at is not null then
      raise exception 'This has already been marked, so it can''t be replaced.' using errcode = 'P0001';
    end if;
    if t >= v_due then
      if cur.submitted_at < v_due then
        raise exception 'Your on-time submission can''t be replaced after the deadline.' using errcode = 'P0001';
      end if;
      raise exception 'This was uploaded after the deadline, so it can''t be replaced.' using errcode = 'P0001';
    end if;
  end if;

  -- Stored name: cleaned, and forced to end with the path extension.
  v_ext := substring(p_object_path from '\.([a-z]+)$');
  v_name := public.clean_file_name(p_original_name);
  if lower(coalesce(substring(v_name from '\.([^.]*)$'), '')) <> v_ext then
    v_name := public.clean_file_name(v_name || '.' || v_ext);
  end if;

  if cur.id is null then
    insert into public.submissions (assignment_id, student_id, original_name, object_path, size_bytes, submitted_at, revision)
      values (p_assignment_id, v_uid, v_name, p_object_path, v_size, t, 1)
      returning id into v_id;
  else
    update public.submissions
      set object_path = p_object_path, original_name = v_name, size_bytes = v_size, submitted_at = t,
          revision = cur.revision + 1, mark = null, feedback = null, marked_at = null
      where id = cur.id;
    v_id := cur.id;
    insert into public.replaced_files (bucket, object_path, replaced_at)
      values ('submissions', cur.object_path, t) on conflict do nothing;
  end if;
  return v_id;
end;
$$;

revoke execute on function public.finalize_submission(uuid, text, text) from public, anon;
grant execute on function public.finalize_submission(uuid, text, text) to authenticated;
