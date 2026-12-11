-- =====================================================================
-- Examly · 005 · Don't let students start an exam that has no questions
-- Run once in: Supabase Dashboard → SQL Editor → New query → Run
-- Run it AFTER 004.
-- =====================================================================

-- Same as before, plus: refuse to start when the exam has no questions yet
create or replace function start_attempt(p_exam uuid) returns attempts
language plpgsql security definer set search_path = public as $$
declare e exams; a attempts;
begin
  select * into e from exams where id = p_exam;
  if e.id is null or not is_class_student(e.class_id) then
    raise exception 'Exam not found';
  end if;

  select * into a from attempts where exam_id = p_exam and student_id = auth.uid();
  if a.id is not null then return a; end if;          -- resume after refresh

  if now() < e.starts_at then raise exception 'Exam has not started yet'; end if;
  if now() >= e.ends_at  then raise exception 'Exam has ended'; end if;
  if not exists (select 1 from exam_questions where exam_id = p_exam) then
    raise exception 'This exam has no questions yet';
  end if;

  insert into attempts (exam_id, student_id, deadline)
  values (p_exam, auth.uid(),
          least(now() + make_interval(mins => e.duration_minutes), e.ends_at))
  returning * into a;
  return a;
end;
$$;

-- Clean up: unfinished attempts on exams that have no questions.
-- This unlocks those exams so the teacher can add questions; the
-- students simply start again.
delete from attempts a
where a.submitted_at is null
  and not exists (select 1 from exam_questions eq where eq.exam_id = a.exam_id);
