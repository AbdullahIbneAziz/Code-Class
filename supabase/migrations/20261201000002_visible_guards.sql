-- Phase 5A fix (ruling P3, carried a at read time): no upload and no solution before an item's 'show from' time,
-- whatever the student's personal window. set_exception checks show-from when it writes, but update_assignment
-- may later move show-from past a personal start or deadline (it does not re-check overrides).
-- Both functions are copies of their latest definitions (migration 20261024000003_rules.sql) with one added
-- condition, now() >= a.visible_from. The storage policies that call them pick the change up automatically.

-- Section 4.4: solution file exists AND item visible AND own deadline passed AND (submitted OR unlocked for all OR excused).
create or replace function public.can_read_solution(p_assignment_id uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select (select public.is_teacher())
    or exists (
      select 1
      from public.assignment_students s
      join public.assignments a on a.id = s.assignment_id
      where s.assignment_id = p_assignment_id
        and s.student_id = (select auth.uid())
        and (select public.is_active_student())
        and now() >= a.visible_from
        and now() >= coalesce(s.due_at_override, a.due_at)
        and exists (
          select 1 from public.assignment_files f
          where f.assignment_id = a.id and f.purpose = 'solution'
        )
        and (
          a.solution_unlocked_for_all
          or s.excused
          or exists (
            select 1 from public.submissions sub
            where sub.assignment_id = a.id and sub.student_id = s.student_id
          )
        )
    );
$$;

create or replace function public.can_upload_now(p_assignment_id uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.assignment_students s
    join public.assignments a on a.id = s.assignment_id
    where s.assignment_id = p_assignment_id
      and s.student_id = (select auth.uid())
      and (select public.is_active_student())
      and not s.excused
      and now() >= a.visible_from
      and now() >= coalesce(s.opens_at_override, a.opens_at)
      and (a.kind <> 'test' or now() < coalesce(s.due_at_override, a.due_at))
  );
$$;

revoke execute on function public.can_read_solution(uuid), public.can_upload_now(uuid) from public, anon;
grant execute on function public.can_read_solution(uuid), public.can_upload_now(uuid) to authenticated;
