-- QA 2026-12-03 whole-branch review (follow-up to Q10, 20261203000002_exception_guard.sql).
--  * update_assignment: redefined from 20261203000002_exception_guard.sql (its latest definition). Two changes:
--      1. The "extension overtaken" refusal now covers tests too. While a test is running only its end can be
--         extended; extending it to or past a student's personal end that was extra time (later than the old class
--         end) would leave that student with the earliest end in the class. A personal end set earlier on purpose is
--         left alone, as for homework. Test and homework copy differ.
--      2. Excused students are left out of both exception refusals: their window no longer matters (they have
--         nothing to hand in), so a stale exception on an excused student never blocks the class edit.
--         set_exception re-checks the window against the class times if the excuse is later removed.
--    Same signature, security definer, search_path and grants.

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

  -- Q10: every non-excused student's exception must still make sense with the new class times (rows locked above).
  select count(*) into v_count from public.assignment_students s
    where s.assignment_id = p_assignment_id
      and not s.excused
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
  select count(*) into v_count from public.assignment_students s
    where s.assignment_id = p_assignment_id
      and not s.excused
      and s.due_at_override > a.due_at and s.due_at_override <= n_due;
  if v_count > 0 then
    if a.kind = 'test' then
      raise exception 'The new end time isn''t before % personal end time. Change or remove their exception first.',
        case when v_count = 1 then '1 student''s' else v_count || ' students''' end
        using errcode = 'P0001';
    end if;
    raise exception 'The new deadline isn''t before % personal deadline. Change or remove their exception first.',
      case when v_count = 1 then '1 student''s' else v_count || ' students''' end
      using errcode = 'P0001';
  end if;

  update public.assignments
    set title = v_title, instructions = v_instr, max_marks = n_max,
        visible_from = n_visible, opens_at = n_opens, due_at = n_due
    where id = p_assignment_id;
end;
$$;

revoke execute on function public.update_assignment(uuid, text, text, numeric, timestamptz, timestamptz, timestamptz) from public, anon;
grant execute on function public.update_assignment(uuid, text, text, numeric, timestamptz, timestamptz, timestamptz) to authenticated;
