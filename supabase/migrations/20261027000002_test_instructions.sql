-- Phase 4 final fix (rulings R8, R9; ARCHITECTURE 4.3): a class test's Instructions stay in the
-- database until each student's own start, on every read path.
--
-- Before this migration a student could read a test's instructions before the start in two ways:
--   1. the assignments table (RLS lets an assigned active student read the row once visible_from passes);
--   2. the student_items view (it selected a.instructions with no time check).
--
-- Design (the smallest change that closes the table path as well as the view):
--   * Column privilege: authenticated keeps SELECT on every assignments column except
--     `instructions`. RLS is per row, so it cannot hide one column of a visible row; a column
--     grant can. Teachers and students share the `authenticated` role, so nobody reads the column
--     straight from the table any more.
--   * One accessor, public.assignment_instructions(id), SECURITY DEFINER with search_path = '':
--     the teacher always gets the text; a student gets it only when public.can_see_assignment(id)
--     is true and, for kind = 'test', public.can_read_question(id) is true (their own effective
--     start, coalesce(opens_at_override, opens_at), has passed on the DB clock) - the same rule
--     that already gates the question files. Homework: unchanged (visible = readable).
--     Anyone else (anon, another student, a hidden item) gets null or no execute right.
--   * student_items is re-created with its latest definition (20261025000007) and only the
--     instructions column changed to call the accessor; column names, types and order are kept.
--   * The teacher's app read (getHomeworkForTeacher) reads the text through the same accessor.
-- No other view or function returns instructions (student_assignment_facts and student_progress
-- never selected it; create/update_assignment only write it).

-- 1. Table: every column but instructions.
revoke select on public.assignments from authenticated;
grant select (
  id, kind, title, max_marks, visible_from, opens_at, due_at, solution_unlocked_for_all, created_at
) on public.assignments to authenticated;

-- 2. The accessor.
create function public.assignment_instructions(p_assignment_id uuid) returns text
language sql stable security definer
set search_path = ''
as $$
  select a.instructions
  from public.assignments a
  where a.id = p_assignment_id
    and (
      (select public.is_teacher())
      or (
        public.can_see_assignment(a.id)
        and (a.kind <> 'test' or public.can_read_question(a.id))
      )
    );
$$;

revoke execute on function public.assignment_instructions(uuid) from public, anon;
grant execute on function public.assignment_instructions(uuid) to authenticated;

-- 3. student_items: latest definition (20261025000007), only `instructions` changed.
create or replace view public.student_items
with (security_invoker = true)
as
select
  f.assignment_id,
  f.student_id,
  p.display_name as student_name,
  a.kind,
  a.title,
  public.assignment_instructions(a.id) as instructions,
  a.max_marks,
  a.visible_from,
  f.effective_opens_at,
  f.effective_due_at,
  f.action_state,
  f.is_excused,
  f.has_submission,
  f.is_late,
  f.is_marked,
  sub.submitted_at,
  sub.original_name as submission_name,
  sub.object_path as submission_path,
  sub.revision,
  sub.id as submission_id,
  sub.mark,
  sub.feedback,
  sub.marked_at,
  f.score_pct,
  a.solution_unlocked_for_all,
  p.is_active as student_is_active
from public.student_assignment_facts f
join public.assignments a on a.id = f.assignment_id
join public.profiles p on p.id = f.student_id
left join public.submissions sub
  on sub.assignment_id = f.assignment_id and sub.student_id = f.student_id;

revoke all on public.student_items from public, anon, authenticated;
grant select on public.student_items to authenticated;
