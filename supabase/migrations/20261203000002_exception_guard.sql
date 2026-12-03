-- QA 2026-12-03 Q10: exceptions don't move with the class.
-- Per-student exceptions (assignment_students.opens_at_override / due_at_override, set by set_exception) are fixed
-- moments. update_assignment never re-checked them, so moving the class times could leave a student with a test
-- window that ends before it starts (every upload refused), or an extended homework deadline that is now the
-- earliest in the class.
--  * update_assignment: redefined from 20261027000001_class_tests.sql (its latest definition). The only change is
--    two refusals after the class-time checks and before the save (every assignment_students row is already locked):
--      1. any student's effective window would be empty with the new class times:
--         greatest(visible_from, coalesce(opens_at_override, opens_at)) >= coalesce(due_at_override, due_at)
--         (uploads never open before show-from, 20261201000002_visible_guards.sql). Test and homework copy differ.
--      2. homework only: a personal deadline that was an extension (later than the old class deadline) would no
--         longer be later than the new class deadline. A personal deadline set earlier than the class one on
--         purpose is left alone (README: it may be earlier).
--    The copy says how many students, not who (no other refusal names a student).
--  * Nothing else can create the state: set_assignment_students inserts rows with no overrides, and set_exception
--    checks the window against the class times when it writes.

create or replace function public.update_assignment(
  p_assignment_id uuid, p_title text, p_instructions text, p_max_marks numeric,
  p_visible_from timestamptz, p_opens_at timestamptz, p_due_at timestamptz
) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  a public.assignments%rowtype;
  t timestamptz;
  v_submitted boolean;
  v_marked boolean;
  v_title text;
  v_instr text := nullif(btrim(coalesce(p_instructions, '')), '');
  n_visible timestamptz;
  n_opens timestamptz;
  n_due timestamptz;
  n_max numeric;
  v_vis_changed boolean;
  v_opens_changed boolean;
  v_due_changed boolean;
  v_count integer;
begin
  if not (select public.is_teacher()) then
    raise exception 'Teacher access required.' using errcode = '42501';
  end if;
  -- Locks first: the assignment, then every assignment_students row in student_id order.
  select * into a from public.assignments where id = p_assignment_id for no key update;
  if not found then
    raise exception 'That item no longer exists.' using errcode = 'P0001';
  end if;
  perform 1 from public.assignment_students where assignment_id = p_assignment_id order by student_id for update;
  -- Then the clock, once.
  t := clock_timestamp();

  v_title := public.check_title(p_title);
  if p_max_marks is null or p_max_marks <= 0 then
    raise exception 'The maximum mark must be more than 0.' using errcode = 'P0001';
  end if;
  v_submitted := exists (select 1 from public.submissions where assignment_id = p_assignment_id);
  v_marked := exists (select 1 from public.submissions where assignment_id = p_assignment_id and mark is not null);

  -- max_marks: locked once any mark exists (carried requirement b).
  n_max := p_max_marks;
  if n_max <> a.max_marks and v_marked then
    raise exception 'The maximum mark is locked because marking has started.' using errcode = 'P0001';
  end if;

  -- A null time means "unchanged".
  n_visible := coalesce(p_visible_from, a.visible_from);
  n_opens := coalesce(p_opens_at, a.opens_at);
  n_due := coalesce(p_due_at, a.due_at);
  v_vis_changed := not public.same_instant(n_visible, a.visible_from);
  v_opens_changed := a.kind = 'test' and not public.same_instant(n_opens, a.opens_at);
  v_due_changed := not public.same_instant(n_due, a.due_at);
  if not v_vis_changed then n_visible := a.visible_from; end if;
  if not v_due_changed then n_due := a.due_at; end if;

  if a.kind = 'homework' then
    if v_vis_changed and t >= a.visible_from then
      raise exception 'The ''show from'' time is locked because students can already see this.' using errcode = 'P0001';
    end if;
    n_opens := n_visible;
    if v_due_changed and n_due < a.due_at then
      if v_submitted then
        raise exception 'You can''t move the deadline earlier after someone has submitted. Use a per-student exception instead.' using errcode = 'P0001';
      end if;
      if n_due <= t then
        raise exception 'The new deadline can''t be in the past.' using errcode = 'P0001';
      end if;
    end if;
  else
    if not v_opens_changed then n_opens := a.opens_at; end if;
    if t >= a.due_at then
      if v_vis_changed or v_opens_changed or v_due_changed then
        raise exception 'This test has finished, so its times are locked.' using errcode = 'P0001';
      end if;
    elsif t >= a.opens_at then
      if v_vis_changed or v_opens_changed or (v_due_changed and n_due <= a.due_at) then
        raise exception 'Only the end time can be extended while the test is running.' using errcode = 'P0001';
      end if;
    else
      if v_vis_changed and t >= a.visible_from then
        raise exception 'The ''show from'' time is locked because students can already see this.' using errcode = 'P0001';
      end if;
      if v_due_changed and n_due <= t then
        raise exception 'The end time must be in the future.' using errcode = 'P0001';
      end if;
    end if;
  end if;

  if a.kind = 'test' then
    if n_visible > n_opens then
      raise exception 'The ''show from'' time can''t be after the start time.' using errcode = 'P0001';
    end if;
    if n_opens >= n_due then
      raise exception 'The end time must be after the start time.' using errcode = 'P0001';
    end if;
  elsif not (n_visible <= n_opens and n_opens < n_due) then
    raise exception 'The deadline must be after the ''show from'' time.' using errcode = 'P0001';
  end if;

  -- Q10: every student's exception must still make sense with the new class times (rows locked above).
  select count(*) into v_count from public.assignment_students s
    where s.assignment_id = p_assignment_id
      and greatest(n_visible, coalesce(s.opens_at_override, n_opens)) >= coalesce(s.due_at_override, n_due);
  if v_count > 0 then
    if a.kind = 'test' then
      raise exception 'This would leave % with a personal end time that isn''t after their start. Change or remove their exception first.',
        case when v_count = 1 then '1 student' else v_count || ' students' end
        using errcode = 'P0001';
    end if;
    raise exception 'This would leave % with a personal deadline that isn''t after the ''show from'' time. Change or remove their exception first.',
      case when v_count = 1 then '1 student' else v_count || ' students' end
      using errcode = 'P0001';
  end if;
  if a.kind = 'homework' then
    select count(*) into v_count from public.assignment_students s
      where s.assignment_id = p_assignment_id
        and s.due_at_override > a.due_at and s.due_at_override <= n_due;
    if v_count > 0 then
      raise exception 'The new deadline isn''t before % personal deadline. Change or remove their exception first.',
        case when v_count = 1 then '1 student''s' else v_count || ' students''' end
        using errcode = 'P0001';
    end if;
  end if;

  update public.assignments
    set title = v_title, instructions = v_instr, max_marks = n_max,
        visible_from = n_visible, opens_at = n_opens, due_at = n_due
    where id = p_assignment_id;
end;
$$;

revoke execute on function public.update_assignment(uuid, text, text, numeric, timestamptz, timestamptz, timestamptz) from public, anon;
grant execute on function public.update_assignment(uuid, text, text, numeric, timestamptz, timestamptz, timestamptz) to authenticated;
