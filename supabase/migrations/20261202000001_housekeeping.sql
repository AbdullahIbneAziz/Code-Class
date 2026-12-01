-- Phase 5B Task 1: housekeeping.
--  * Decision 1: profiles.deactivated_at (the leaving date). Set when the teacher deactivates a student, cleared on
--    reactivation (Task 2). Students already inactive now get now(): the 12-month clock starts at this migration
--    (the safe direction). Covered by the existing table-level SELECT grant and the profiles_select policy.
--  * Decision 8 (carried s): finalize_submission refuses before the item's visible_from with the existing copy
--    'This isn''t open yet.', whatever the student's personal start. Redefined from 20261026000001_late_upload_lock.sql;
--    the only change is that check, placed with the existing "not open yet" check (after the locks and the clock read).
--  * Decision 9 (5A follow-up): set_exception refuses a null p_excused (22004, programmer error; no user copy).
--    Redefined from 20261201000001_set_exception.sql; the only change is that check, after is_teacher().

alter table public.profiles add column deactivated_at timestamptz null;

update public.profiles set deactivated_at = now() where not is_active and role = 'student';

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
  select (o.metadata->>'size')::bigint into v_size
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

create or replace function public.set_exception(
  p_assignment_id uuid, p_student_id uuid, p_opens_override timestamptz, p_due_override timestamptz, p_excused boolean
) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  a public.assignments%rowtype;
begin
  if not (select public.is_teacher()) then
    raise exception 'Teacher access required.' using errcode = '42501';
  end if;
  -- Decision 9: a null excused flag is a programmer error, not "un-excuse".
  if p_excused is null then
    raise exception 'excused must not be null' using errcode = '22004';
  end if;

  select * into a from public.assignments where id = p_assignment_id for share;
  if not found then
    raise exception 'That item no longer exists.' using errcode = 'P0001';
  end if;
  perform 1 from public.assignment_students
    where assignment_id = p_assignment_id and student_id = p_student_id for update;
  if not found then
    raise exception 'That student isn''t on this item.' using errcode = 'P0001';
  end if;

  if a.kind = 'homework' then
    -- Homework opens at its 'show from' time (§8.2); only the deadline is personal.
    if p_opens_override is not null then
      raise exception 'Homework has no start time. Set a personal deadline instead.' using errcode = 'P0001';
    end if;
    if p_due_override is not null and p_due_override <= a.visible_from then
      raise exception 'The deadline must be after the ''show from'' time.' using errcode = 'P0001';
    end if;
  else
    if coalesce(p_opens_override, a.opens_at) < a.visible_from then
      raise exception 'The ''show from'' time can''t be after the start time.' using errcode = 'P0001';
    end if;
    if coalesce(p_opens_override, a.opens_at) >= coalesce(p_due_override, a.due_at) then
      raise exception 'The end time must be after the start time.' using errcode = 'P0001';
    end if;
  end if;

  update public.assignment_students
    set opens_at_override = p_opens_override,
        due_at_override = p_due_override,
        excused = coalesce(p_excused, false)
    where assignment_id = p_assignment_id and student_id = p_student_id;
end;
$$;

revoke execute on function public.set_exception(uuid, uuid, timestamptz, timestamptz, boolean) from public, anon;
grant execute on function public.set_exception(uuid, uuid, timestamptz, timestamptz, boolean) to authenticated;
