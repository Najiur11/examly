-- =====================================================================
-- Examly · 004 · Phase 1
--   • Results: can only be published after the exam closes; optional
--     automatic publish time (works without pg_cron)
--   • Exam questions lock once any student has started
--   • Expired attempts are submitted and graded on page load (no pg_cron needed)
--   • Question types: single answer, multiple answers, true/false
--   • Duplicate an exam
--   • Teacher comment on a student's attempt
--   • Full-screen exits are logged next to tab switches
-- Run once in: Supabase Dashboard → SQL Editor → New query → Run
-- Run it AFTER 001, 002 and 003.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. RESULTS: WHEN STUDENTS MAY SEE THEM
-- ---------------------------------------------------------------------
alter table exams add column if not exists results_publish_at timestamptz;

alter table exams drop constraint if exists exams_results_publish_at_check;
alter table exams add constraint exams_results_publish_at_check
  check (results_publish_at is null or results_publish_at >= ends_at);

-- Results are visible only after the exam has closed, and only when the teacher
-- published them by hand or the scheduled publish time has passed.
create or replace function results_visible(p_exam uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select now() >= e.ends_at
       and (e.results_published
            or (e.results_publish_at is not null and now() >= e.results_publish_at))
    from exams e where e.id = p_exam
  ), false);
$$;
grant execute on function results_visible(uuid) to authenticated;

-- Stop results being switched on while students are still writing
create or replace function guard_results_publish() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.results_published and not coalesce(old.results_published, false) and now() < new.ends_at then
    raise exception 'Results can be published after the exam closes';
  end if;
  return new;
end;
$$;

drop trigger if exists exams_guard_results_publish on exams;
create trigger exams_guard_results_publish
  before insert or update of results_published on exams
  for each row execute function guard_results_publish();

drop policy if exists "student sees published results" on results;
create policy "student sees published results" on results for select
  using (exists (select 1 from attempts a
                 where a.id = attempt_id and a.student_id = auth.uid()
                   and results_visible(a.exam_id)));


-- ---------------------------------------------------------------------
-- 2. LOCK AN EXAM'S QUESTIONS ONCE A STUDENT HAS STARTED
-- ---------------------------------------------------------------------
create or replace function guard_exam_questions() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_exam uuid := coalesce(new.exam_id, old.exam_id);
begin
  -- The whole exam is being deleted: let the rows go
  if tg_op = 'DELETE' and not exists (select 1 from exams where id = old.exam_id) then
    return old;
  end if;
  if exists (select 1 from attempts where exam_id = v_exam) then
    raise exception 'Questions are locked because students have already started this exam';
  end if;
  return coalesce(new, old);
end;
$$;

drop trigger if exists exam_questions_guard on exam_questions;
create trigger exam_questions_guard
  before insert or update or delete on exam_questions
  for each row execute function guard_exam_questions();


-- ---------------------------------------------------------------------
-- 3. SUBMIT ATTEMPTS WHOSE TIME RAN OUT (called by the app on page load)
--    A student finalizes only their own attempts; a teacher only those
--    in their own classes. pg_cron is no longer required.
-- ---------------------------------------------------------------------
create or replace function finalize_expired_attempts(p_exam uuid default null) returns int
language plpgsql security definer set search_path = public as $$
declare r record; n int := 0;
begin
  for r in
    select a.id
    from attempts a join exams e on e.id = a.exam_id
    where a.submitted_at is null
      and now() >= a.deadline
      and (p_exam is null or a.exam_id = p_exam)
      and (a.student_id = auth.uid() or is_class_teacher(e.class_id))
    for update of a skip locked
  loop
    update attempts set submitted_at = deadline where id = r.id and submitted_at is null;
    if found then
      perform grade_attempt(r.id);
      n := n + 1;
    end if;
  end loop;
  return n;
end;
$$;
revoke execute on function finalize_expired_attempts(uuid) from public, anon;
grant execute on function finalize_expired_attempts(uuid) to authenticated;


-- ---------------------------------------------------------------------
-- 4. QUESTION TYPES: single answer, multiple answers, true/false
-- ---------------------------------------------------------------------
alter table questions drop constraint if exists questions_type_check;
alter table questions add constraint questions_type_check
  check (type in ('mcq_single', 'mcq_multi', 'true_false'));   -- more types in phase 2

-- A question can now have several correct options
alter table answer_keys drop constraint if exists answer_keys_pkey;
alter table answer_keys add primary key (question_id, correct_option_id);

-- Multiple-answer questions store the picked options here
alter table answers add column if not exists selected_option_ids uuid[];

-- Every saved answer must belong to the attempt's exam and use that question's options
create or replace function check_answer() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (
    select 1 from attempts a
    join exam_questions eq on eq.exam_id = a.exam_id
    where a.id = new.attempt_id and eq.question_id = new.question_id
  ) then
    raise exception 'This question is not part of the exam';
  end if;

  if new.selected_option_ids is not null then
    -- remove duplicates, keep a stable order; an empty list means "no answer"
    new.selected_option_ids := (select array_agg(distinct x order by x) from unnest(new.selected_option_ids) as x);
    if exists (
      select 1 from unnest(coalesce(new.selected_option_ids, '{}')) as x
      where not exists (select 1 from question_options o where o.id = x and o.question_id = new.question_id)
    ) then
      raise exception 'Invalid option for this question';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists answers_check on answers;
create trigger answers_check
  before insert or update on answers
  for each row execute function check_answer();

-- Create a question of any supported type in one step
drop function if exists create_question(text, text, int, text[], int);
create or replace function create_question(
  p_body       text,
  p_topic      text,
  p_difficulty int,
  p_options    text[],
  p_correct    int[],                   -- 1-based positions of the correct options
  p_type       text default 'mcq_single'
) returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_question uuid;
  v_option   uuid;
  v_count    int := coalesce(array_length(p_options, 1), 0);
  v_correct  int[] := (select array_agg(distinct c) from unnest(coalesce(p_correct, '{}')) as c);
  v_ncorrect int;
  i          int;
begin
  v_ncorrect := coalesce(array_length(v_correct, 1), 0);

  if my_role() is distinct from 'teacher' then
    raise exception 'Only teachers can create questions';
  end if;
  if p_type not in ('mcq_single', 'mcq_multi', 'true_false') then
    raise exception 'Unknown question type';
  end if;
  if length(trim(coalesce(p_body, ''))) = 0 then
    raise exception 'Write the question first';
  end if;
  if p_type = 'true_false' and v_count <> 2 then
    raise exception 'A true/false question has exactly two options';
  end if;
  if v_count < 2 or v_count > 6 then
    raise exception 'A question needs between 2 and 6 options';
  end if;
  if exists (select 1 from unnest(p_options) as o where length(trim(coalesce(o, ''))) = 0) then
    raise exception 'Fill in every option';
  end if;
  if v_ncorrect = 0 or exists (select 1 from unnest(v_correct) as c where c < 1 or c > v_count) then
    raise exception 'Pick the correct option';
  end if;
  if p_type in ('mcq_single', 'true_false') and v_ncorrect <> 1 then
    raise exception 'Pick exactly one correct option';
  end if;

  insert into questions (teacher_id, type, body, topic, difficulty)
  values (auth.uid(), p_type, trim(p_body), nullif(trim(coalesce(p_topic, '')), ''),
          case when p_difficulty between 1 and 5 then p_difficulty::smallint end)
  returning id into v_question;

  for i in 1..v_count loop
    insert into question_options (question_id, body, position)
    values (v_question, trim(p_options[i]), i)
    returning id into v_option;

    if i = any(v_correct) then
      insert into answer_keys (question_id, correct_option_id)
      values (v_question, v_option);
    end if;
  end loop;

  return v_question;
end;
$$;
grant execute on function create_question(text, text, int, text[], int[], text) to authenticated;

-- Grading: a question is right only when the picked options are exactly the correct ones.
-- Unanswered = 0, wrong = minus the negative mark.
create or replace function grade_attempt(p_attempt uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_score numeric; v_max numeric; v_neg numeric;
begin
  select e.negative_mark into v_neg
  from attempts a join exams e on e.id = a.exam_id where a.id = p_attempt;

  with q as (
    select
      eq.marks,
      (select array_agg(k.correct_option_id order by k.correct_option_id)
         from answer_keys k where k.question_id = eq.question_id) as correct_ids,
      case
        when qu.type = 'mcq_multi' then
          (select array_agg(x order by x) from unnest(ans.selected_option_ids) as x)
        when ans.selected_option_id is not null then array[ans.selected_option_id]
      end as chosen
    from attempts a
    join exam_questions eq on eq.exam_id = a.exam_id
    join questions qu on qu.id = eq.question_id
    left join answers ans on ans.attempt_id = a.id and ans.question_id = eq.question_id
    where a.id = p_attempt
  )
  select
    coalesce(sum(case
      when chosen is null then 0
      when chosen = correct_ids then marks
      else -v_neg end), 0),
    coalesce(sum(marks), 0)
  into v_score, v_max
  from q;

  insert into results (attempt_id, score, max_score)
  values (p_attempt, v_score, v_max)
  on conflict (attempt_id) do update
    set score = excluded.score, max_score = excluded.max_score, graded_at = now();
end;
$$;
revoke execute on function grade_attempt(uuid) from public, anon, authenticated;

-- Answer review. Students: own submitted attempt, once results are visible.
-- Teachers: any attempt in their own classes, at any time.
drop function if exists get_attempt_review(uuid);
create or replace function get_attempt_review(p_attempt uuid)
returns table (
  q_position          int,
  question_id         uuid,
  q_type              text,
  body                text,
  marks               numeric,
  options             jsonb,
  selected_option_ids uuid[],
  correct_option_ids  uuid[]
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (
    select 1 from attempts a join exams e on e.id = a.exam_id
    where a.id = p_attempt
      and (
        (a.student_id = auth.uid() and a.submitted_at is not null and results_visible(e.id))
        or is_class_teacher(e.class_id)
      )
  ) then
    raise exception 'Review is not available yet';
  end if;

  return query
  select eq.position, q.id, q.type, q.body, eq.marks,
         (select jsonb_agg(jsonb_build_object('id', o.id, 'body', o.body) order by o.position)
            from question_options o where o.question_id = q.id),
         case
           when q.type = 'mcq_multi' then ans.selected_option_ids
           when ans.selected_option_id is not null then array[ans.selected_option_id]
         end,
         (select array_agg(k.correct_option_id order by k.correct_option_id)
            from answer_keys k where k.question_id = q.id)
  from attempts a
  join exam_questions eq on eq.exam_id = a.exam_id
  join questions q on q.id = eq.question_id
  left join answers ans on ans.attempt_id = a.id and ans.question_id = q.id
  where a.id = p_attempt
  order by eq.position;
end;
$$;
grant execute on function get_attempt_review(uuid) to authenticated;


-- ---------------------------------------------------------------------
-- 5. DUPLICATE AN EXAM (settings + questions; no submissions)
-- ---------------------------------------------------------------------
create or replace function duplicate_exam(
  p_exam   uuid,
  p_class  uuid,
  p_title  text,
  p_starts timestamptz,
  p_ends   timestamptz
) returns uuid
language plpgsql security invoker set search_path = public as $$
declare e exams; v_new uuid;
begin
  select * into e from exams where id = p_exam;
  if e.id is null or not is_class_teacher(e.class_id) then
    raise exception 'Exam not found';
  end if;
  if not is_class_teacher(p_class) then
    raise exception 'Choose one of your own classes';
  end if;
  if length(trim(coalesce(p_title, ''))) = 0 then
    raise exception 'Give the copy a title';
  end if;
  if p_ends <= p_starts then
    raise exception 'The closing time must be after the opening time';
  end if;

  insert into exams (class_id, title, duration_minutes, starts_at, ends_at,
                     shuffle_questions, negative_mark)
  values (p_class, trim(p_title), e.duration_minutes, p_starts, p_ends,
          e.shuffle_questions, e.negative_mark)
  returning id into v_new;

  insert into exam_questions (exam_id, question_id, position, marks)
  select v_new, question_id, position, marks from exam_questions where exam_id = p_exam;

  return v_new;
end;
$$;
grant execute on function duplicate_exam(uuid, uuid, text, timestamptz, timestamptz) to authenticated;


-- ---------------------------------------------------------------------
-- 6. TEACHER COMMENT ON AN ATTEMPT
--    Students see it together with their result.
-- ---------------------------------------------------------------------
create table if not exists attempt_feedback (
  attempt_id  uuid primary key references attempts(id) on delete cascade,
  comment     text not null check (char_length(comment) between 1 and 2000),
  updated_at  timestamptz not null default now()
);

alter table attempt_feedback enable row level security;

drop policy if exists "teacher manages feedback in own classes" on attempt_feedback;
create policy "teacher manages feedback in own classes" on attempt_feedback for all
  using (exists (select 1 from attempts a join exams e on e.id = a.exam_id
                 where a.id = attempt_id and is_class_teacher(e.class_id)))
  with check (exists (select 1 from attempts a join exams e on e.id = a.exam_id
                      where a.id = attempt_id and is_class_teacher(e.class_id)));

drop policy if exists "student reads own feedback when results are out" on attempt_feedback;
create policy "student reads own feedback when results are out" on attempt_feedback for select
  using (exists (select 1 from attempts a
                 where a.id = attempt_id and a.student_id = auth.uid()
                   and results_visible(a.exam_id)));

grant select, insert, update, delete on attempt_feedback to authenticated;


-- ---------------------------------------------------------------------
-- 7. FAIR-PLAY LOG: also record leaving full screen
-- ---------------------------------------------------------------------
alter table attempt_events drop constraint if exists attempt_events_kind_check;
alter table attempt_events add constraint attempt_events_kind_check
  check (kind in ('tab_hidden', 'fullscreen_exit'));
