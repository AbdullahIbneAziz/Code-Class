-- Phase 5A Task 2: set_exception, the only write path to a student's personal deadline/window/excused flag.
-- It sets the student's whole exception state at once: a null override means "use the class time", and
-- "Clear exception" is (null, null, false).
--
-- Lock order (global): assignment, then assignment_students, then submissions, then the clock.
--  * The assignment FOR SHARE (as save_mark): conflicts with update_assignment / set_assignment_students /
--    unlock_solution_for_all / attach_file / replace_file (NO KEY UPDATE) and delete_assignment (UPDATE),
--    so the class times read below can't change underneath; it does not conflict with finalize_submission's
--    KEY SHARE, so students keep uploading.
--  * Then this one assignment_students row FOR UPDATE: serialises with finalize_submission and save_mark on
--    this student only.
--  * No clock read: no rule here depends on "now" (§4.6: allowed at any time, including after the original
--    deadline, and earlier than the class time).
-- Carried (a): a test's personal start may never be before the item's visible_from.

create function public.set_exception(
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
