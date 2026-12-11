-- =====================================================================
-- Examly · 006 · Phase 2
--   • New question types: short answer, written (essay), fill in the blanks,
--     matching, ordering, file upload  (+ images and explanations)
--   • Per-question results, manual grading with comments, rubrics
--   • Random question set per student, practice mode, adaptive exams
--   • Extra time / late access / new attempt for one student
--   • Review (appeal) requests on results
--   • Storage buckets for question images and uploaded answers
-- Run once in: Supabase Dashboard → SQL Editor → New query → Run
-- Run it AFTER 001–005.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. QUESTIONS: more types, public data, image, secrets
-- ---------------------------------------------------------------------
alter table questions drop constraint if exists questions_type_check;
alter table questions add constraint questions_type_check check (type in (
  'mcq_single', 'mcq_multi', 'true_false',
  'short_answer', 'essay', 'fill_blank', 'matching', 'ordering', 'file_upload'));

-- What students may see besides the body and options:
--   fill_blank: {"segments": ["text before", "text between", "text after"]}
--   matching:   {"left": [{"id","text"}], "right": [{"id","text"}]}   (right is shuffled)
--   ordering:   {"items": [{"id","text"}]}                             (shuffled)
alter table questions add column if not exists data jsonb not null default '{}'::jsonb;
alter table questions add column if not exists image_path text;

-- Answers and notes students must never read before results:
--   short_answer: {"accepted": ["dhaka"], "case_sensitive": false}
--   fill_blank:   {"blanks": [["dhaka"], ["padma", "the padma"]]}
--   matching:     {"pairs": {"<left id>": "<right id>"}}
--   ordering:     {"order": ["<item id>", ...]}
create table if not exists question_secrets (
  question_id uuid primary key references questions(id) on delete cascade,
  answer      jsonb not null default '{}'::jsonb,
  explanation text,
  rubric      jsonb          -- [{"criterion": "Grammar", "points": 2}, ...]
);
alter table question_secrets enable row level security;
drop policy if exists "teacher manages own question secrets" on question_secrets;
create policy "teacher manages own question secrets" on question_secrets for all
  using (exists (select 1 from questions q where q.id = question_id and q.teacher_id = auth.uid()))
  with check (exists (select 1 from questions q where q.id = question_id and q.teacher_id = auth.uid()));
grant select, insert, update, delete on question_secrets to authenticated;

-- Create or update one question of any type in a single step.
-- p: {"id"?, "type", "body", "topic", "difficulty", "image_path", "explanation",
--     "options": ["text", ...], "correct": [1-based positions],   (choice types)
--     "data": {...}, "answer": {...}, "rubric": [...] }            (other types)
create or replace function save_question(p jsonb) returns uuid
language plpgsql security invoker set search_path = public as $$
declare
  v_id      uuid;
  v_type    text := coalesce(p->>'type', 'mcq_single');
  v_body    text := trim(coalesce(p->>'body', ''));
  v_opts    text[] := coalesce((select array_agg(trim(x)) from jsonb_array_elements_text(coalesce(p->'options', '[]')) as x), '{}');
  v_correct int[] := coalesce((select array_agg(distinct x::int) from jsonb_array_elements_text(coalesce(p->'correct', '[]')) as x), '{}');
  v_n       int;
  v_option  uuid;
  i         int;
begin
  v_n := coalesce(array_length(v_opts, 1), 0);
  if my_role() is distinct from 'teacher' then raise exception 'Only teachers can create questions'; end if;
  if v_type not in ('mcq_single', 'mcq_multi', 'true_false', 'short_answer', 'essay',
                    'fill_blank', 'matching', 'ordering', 'file_upload') then
    raise exception 'Unknown question type';
  end if;
  if length(v_body) = 0 then raise exception 'Write the question first'; end if;

  if v_type in ('mcq_single', 'mcq_multi', 'true_false') then
    if v_type = 'true_false' and v_n <> 2 then raise exception 'A true/false question has exactly two options'; end if;
    if v_n < 2 or v_n > 6 then raise exception 'A question needs between 2 and 6 options'; end if;
    if exists (select 1 from unnest(v_opts) o where length(o) = 0) then raise exception 'Fill in every option'; end if;
    if cardinality(v_correct) = 0 or exists (select 1 from unnest(v_correct) c where c < 1 or c > v_n) then
      raise exception 'Pick the correct option';
    end if;
    if v_type <> 'mcq_multi' and cardinality(v_correct) <> 1 then raise exception 'Pick exactly one correct option'; end if;
  elsif v_type = 'short_answer' then
    if jsonb_array_length(coalesce(p->'answer'->'accepted', '[]')) = 0 then raise exception 'Add at least one accepted answer'; end if;
  elsif v_type = 'fill_blank' then
    if jsonb_array_length(coalesce(p->'answer'->'blanks', '[]')) = 0 then raise exception 'Mark at least one blank like [[answer]]'; end if;
    if jsonb_array_length(coalesce(p->'data'->'segments', '[]')) <> jsonb_array_length(p->'answer'->'blanks') + 1 then
      raise exception 'Blanks are not set up correctly';
    end if;
  elsif v_type = 'matching' then
    if jsonb_array_length(coalesce(p->'data'->'left', '[]')) < 2 then raise exception 'Add at least two pairs'; end if;
  elsif v_type = 'ordering' then
    if jsonb_array_length(coalesce(p->'data'->'items', '[]')) < 2 then raise exception 'Add at least two items'; end if;
  end if;

  if p->>'id' is not null then
    v_id := (p->>'id')::uuid;
    if exists (select 1 from answers where question_id = v_id) then
      raise exception 'Students have already answered this question, so it can no longer be changed';
    end if;
    update questions set type = v_type, body = v_body,
      topic = nullif(trim(coalesce(p->>'topic', '')), ''),
      difficulty = case when (p->>'difficulty')::int between 1 and 5 then (p->>'difficulty')::smallint end,
      image_path = nullif(p->>'image_path', ''),
      data = case when v_type in ('fill_blank', 'matching', 'ordering') then coalesce(p->'data', '{}') else '{}' end
    where id = v_id and teacher_id = auth.uid();
    if not found then raise exception 'Question not found'; end if;
    delete from question_options where question_id = v_id;   -- answer_keys go with them
  else
    insert into questions (teacher_id, type, body, topic, difficulty, image_path, data)
    values (auth.uid(), v_type, v_body, nullif(trim(coalesce(p->>'topic', '')), ''),
            case when (p->>'difficulty')::int between 1 and 5 then (p->>'difficulty')::smallint end,
            nullif(p->>'image_path', ''),
            case when v_type in ('fill_blank', 'matching', 'ordering') then coalesce(p->'data', '{}') else '{}' end)
    returning id into v_id;
  end if;

  if v_type in ('mcq_single', 'mcq_multi', 'true_false') then
    for i in 1..v_n loop
      insert into question_options (question_id, body, position)
      values (v_id, v_opts[i], i) returning id into v_option;
      if i = any(v_correct) then
        insert into answer_keys (question_id, correct_option_id) values (v_id, v_option);
      end if;
    end loop;
  end if;

  insert into question_secrets (question_id, answer, explanation, rubric)
  values (v_id,
          case when v_type in ('short_answer', 'fill_blank', 'matching', 'ordering') then coalesce(p->'answer', '{}') else '{}' end,
          nullif(trim(coalesce(p->>'explanation', '')), ''),
          case when jsonb_typeof(p->'rubric') = 'array' and jsonb_array_length(p->'rubric') > 0 then p->'rubric' end)
  on conflict (question_id) do update
    set answer = excluded.answer, explanation = excluded.explanation, rubric = excluded.rubric;

  return v_id;
end;
$$;
grant execute on function save_question(jsonb) to authenticated;


-- ---------------------------------------------------------------------
-- 2. EXAM SETTINGS: mode and question count
-- ---------------------------------------------------------------------
--   standard: normal exam
--   practice: students see right/wrong and the explanation after each answer;
--             results show immediately after submitting
--   adaptive: one question at a time, no going back; the next question gets
--             harder after a right answer and easier after a wrong one
alter table exams add column if not exists mode text not null default 'standard';
alter table exams drop constraint if exists exams_mode_check;
alter table exams add constraint exams_mode_check check (mode in ('standard', 'practice', 'adaptive'));
-- Give each student this many questions picked from the exam's list (null = all)
alter table exams add column if not exists question_count int;
alter table exams drop constraint if exists exams_question_count_check;
alter table exams add constraint exams_question_count_check check (question_count is null or question_count >= 1);


-- ---------------------------------------------------------------------
-- 3. ATTEMPTS: own question set, several attempts, extra time
-- ---------------------------------------------------------------------
alter table attempts add column if not exists question_ids uuid[];   -- null = every exam question
alter table attempts add column if not exists archived_at timestamptz;  -- set when a new attempt is allowed

alter table attempts drop constraint if exists attempts_exam_id_student_id_key;
create unique index if not exists attempts_one_active on attempts (exam_id, student_id) where archived_at is null;

-- Per-student exception: extra minutes and/or a later closing time
create table if not exists exam_overrides (
  exam_id       uuid not null references exams(id) on delete cascade,
  student_id    uuid not null references profiles(id) on delete cascade,
  extra_minutes int  not null default 0 check (extra_minutes between 0 and 600),
  closes_at     timestamptz,
  primary key (exam_id, student_id)
);
alter table exam_overrides enable row level security;
drop policy if exists "teacher manages overrides" on exam_overrides;
create policy "teacher manages overrides" on exam_overrides for all
  using (exists (select 1 from exams e where e.id = exam_id and is_class_teacher(e.class_id)))
  with check (exists (select 1 from exams e where e.id = exam_id and is_class_teacher(e.class_id))
              and exists (select 1 from exams e join enrollments en on en.class_id = e.class_id
                          where e.id = exam_id and en.student_id = exam_overrides.student_id));
drop policy if exists "student reads own overrides" on exam_overrides;
create policy "student reads own overrides" on exam_overrides for select using (student_id = auth.uid());
grant select, insert, update, delete on exam_overrides to authenticated;

-- The latest moment anyone can still be writing this exam
-- (closing time, any student still writing with extra time, any later personal closing time)
create or replace function exam_effective_end(p_exam uuid) returns timestamptz
language sql stable security definer set search_path = public as $$
  select greatest(
    e.ends_at,
    (select max(a.deadline) from attempts a where a.exam_id = e.id and a.archived_at is null and a.submitted_at is null),
    (select max(o.closes_at) from exam_overrides o where o.exam_id = e.id))
  from exams e where e.id = p_exam;
$$;
grant execute on function exam_effective_end(uuid) to authenticated;

-- Results: practice exams show at once; others after everyone is done and published
create or replace function results_visible(p_exam uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select e.mode = 'practice'
        or (now() >= exam_effective_end(e.id)
            and (e.results_published
                 or (e.results_publish_at is not null and now() >= e.results_publish_at)))
    from exams e where e.id = p_exam
  ), false);
$$;

create or replace function guard_results_publish() returns trigger
language plpgsql set search_path = public as $$
declare v_end timestamptz;
begin
  v_end := greatest(new.ends_at,
    (select max(deadline) from attempts where exam_id = new.id and archived_at is null and submitted_at is null),
    (select max(closes_at) from exam_overrides where exam_id = new.id));
  if new.results_published and not coalesce(old.results_published, false) and now() < v_end then
    raise exception 'Results can be published after the exam closes';
  end if;
  return new;
end;
$$;

-- Teacher: give a student who is writing now some extra minutes
create or replace function extend_attempt(p_attempt uuid, p_minutes int) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare v_deadline timestamptz;
begin
  if p_minutes is null or p_minutes < 1 or p_minutes > 600 then raise exception 'Choose between 1 and 600 minutes'; end if;
  update attempts a set deadline = a.deadline + make_interval(mins => p_minutes)
  from exams e
  where a.id = p_attempt and e.id = a.exam_id and is_class_teacher(e.class_id)
    and a.submitted_at is null and a.archived_at is null
  returning a.deadline into v_deadline;
  if v_deadline is null then raise exception 'Only an attempt that is still being written can get extra time'; end if;
  return v_deadline;
end;
$$;
grant execute on function extend_attempt(uuid, int) to authenticated;

-- Teacher: let a student take the exam again (the old attempt is kept as history)
create or replace function allow_new_attempt(p_attempt uuid, p_closes_at timestamptz default null) returns void
language plpgsql security definer set search_path = public as $$
declare a attempts; e exams;
begin
  select * into a from attempts where id = p_attempt;
  select * into e from exams where id = a.exam_id;
  if a.id is null or not is_class_teacher(e.class_id) then raise exception 'Attempt not found'; end if;
  if a.submitted_at is null then raise exception 'The student is still writing this attempt'; end if;
  if a.archived_at is not null then raise exception 'This attempt is already in the history'; end if;
  -- After closing time the student needs a new closing time, or they couldn't start
  if p_closes_at is null and now() >= greatest(e.ends_at, coalesce(
       (select closes_at from exam_overrides where exam_id = a.exam_id and student_id = a.student_id), e.ends_at)) then
    raise exception 'The exam has closed. Choose until when this student can take it again';
  end if;
  if p_closes_at is not null and p_closes_at <= now() then
    raise exception 'Choose a time in the future';
  end if;

  update attempts set archived_at = now() where id = p_attempt;
  if p_closes_at is not null then
    insert into exam_overrides (exam_id, student_id, closes_at)
    values (a.exam_id, a.student_id, p_closes_at)
    on conflict (exam_id, student_id) do update set closes_at = excluded.closes_at;
  end if;
end;
$$;
grant execute on function allow_new_attempt(uuid, timestamptz) to authenticated;


-- ---------------------------------------------------------------------
-- 4. SCORING ONE QUESTION
--    Choice types: right = marks, wrong = −negative mark.
--    Fill in the blanks and matching: part marks for each right part.
--    Short answer: compared with the accepted answers (no negative mark).
--    Ordering: right only when the whole order is right.
--    Written and file answers: waiting for the teacher ("pending").
-- ---------------------------------------------------------------------
create or replace function norm_text(t text, case_sensitive boolean default false) returns text
language sql immutable as $$
  select case when case_sensitive then regexp_replace(trim(coalesce(t, '')), '\s+', ' ', 'g')
              else lower(regexp_replace(trim(coalesce(t, '')), '\s+', ' ', 'g')) end;
$$;

create or replace function score_question(
  p_type text, p_secret jsonb, p_correct_ids uuid[],
  p_sel_id uuid, p_sel_ids uuid[], p_resp jsonb,
  p_marks numeric, p_neg numeric,
  out points numeric, out outcome text)
language plpgsql stable set search_path = public as $$
declare
  chosen uuid[]; n int; k int := 0; i int; txt text; cs boolean;
begin
  points := 0;
  if p_type in ('mcq_single', 'true_false', 'mcq_multi') then
    chosen := case when p_type = 'mcq_multi'
                   then (select array_agg(x order by x) from unnest(p_sel_ids) x)
                   when p_sel_id is not null then array[p_sel_id] end;
    if chosen is null then outcome := 'skipped';
    elsif chosen = (select array_agg(x order by x) from unnest(p_correct_ids) x) then points := p_marks; outcome := 'correct';
    else points := -coalesce(p_neg, 0); outcome := 'wrong';
    end if;

  elsif p_type = 'short_answer' then
    txt := p_resp->>'text';
    cs := coalesce((p_secret->>'case_sensitive')::boolean, false);
    if norm_text(txt) = '' then outcome := 'skipped';
    elsif exists (select 1 from jsonb_array_elements_text(coalesce(p_secret->'accepted', '[]')) a
                  where norm_text(a, cs) = norm_text(txt, cs)) then points := p_marks; outcome := 'correct';
    else outcome := 'wrong';
    end if;

  elsif p_type = 'fill_blank' then
    n := jsonb_array_length(coalesce(p_secret->'blanks', '[]'));
    if n = 0 or not exists (select 1 from jsonb_array_elements_text(coalesce(p_resp->'blanks', '[]')) b where norm_text(b) <> '') then
      outcome := 'skipped';
    else
      for i in 0..n - 1 loop
        if exists (select 1 from jsonb_array_elements_text(p_secret->'blanks'->i) a
                   where norm_text(a) = norm_text(p_resp->'blanks'->>i) and norm_text(a) <> '') then k := k + 1; end if;
      end loop;
      points := round(p_marks * k / n, 2);
      outcome := case when k = n then 'correct' when k > 0 then 'partial' else 'wrong' end;
    end if;

  elsif p_type = 'matching' then
    select count(*) into n from jsonb_object_keys(coalesce(p_secret->'pairs', '{}'));
    if n = 0 or coalesce(p_resp->'pairs', '{}') = '{}'::jsonb then outcome := 'skipped';
    else
      select count(*) into k from jsonb_each_text(p_secret->'pairs') s
      where p_resp->'pairs'->>s.key = s.value;
      points := round(p_marks * k / n, 2);
      outcome := case when k = n then 'correct' when k > 0 then 'partial' else 'wrong' end;
    end if;

  elsif p_type = 'ordering' then
    if jsonb_array_length(coalesce(p_resp->'order', '[]')) = 0 then outcome := 'skipped';
    elsif p_resp->'order' = p_secret->'order' then points := p_marks; outcome := 'correct';
    else outcome := 'wrong';
    end if;

  else  -- essay, file_upload
    if (p_type = 'essay' and norm_text(p_resp->>'text') <> '')
       or (p_type = 'file_upload' and coalesce(p_resp->>'path', '') <> '') then outcome := 'pending';
    else outcome := 'skipped';
    end if;
  end if;
end;
$$;


-- ---------------------------------------------------------------------
-- 5. ANSWERS: free responses, locking, checks
-- ---------------------------------------------------------------------
alter table answers add column if not exists response jsonb;
alter table answers add column if not exists locked boolean not null default false;

create or replace function check_answer() returns trigger
language plpgsql security definer set search_path = public as $$
declare a attempts; e exams;
begin
  select * into a from attempts where id = new.attempt_id;
  select * into e from exams where id = a.exam_id;

  if tg_op = 'UPDATE' and old.locked then
    raise exception 'This answer is locked';
  end if;
  if not exists (select 1 from exam_questions eq where eq.exam_id = a.exam_id and eq.question_id = new.question_id)
     or (a.question_ids is not null and not new.question_id = any(a.question_ids)) then
    raise exception 'This question is not part of the exam';
  end if;
  -- Adaptive: only the question on screen can be answered
  if e.mode = 'adaptive' and new.question_id is distinct from a.question_ids[cardinality(a.question_ids)] then
    raise exception 'This answer is locked';
  end if;

  if new.selected_option_ids is not null then
    new.selected_option_ids := (select array_agg(distinct x order by x) from unnest(new.selected_option_ids) as x);
    if exists (
      select 1 from unnest(coalesce(new.selected_option_ids, '{}')) as x
      where not exists (select 1 from question_options o where o.id = x and o.question_id = new.question_id)
    ) then
      raise exception 'Invalid option for this question';
    end if;
  end if;
  if new.response is not null and pg_column_size(new.response) > 20000 then
    raise exception 'This answer is too long';
  end if;
  return new;
end;
$$;


-- ---------------------------------------------------------------------
-- 6. PER-QUESTION RESULTS AND MANUAL GRADES
-- ---------------------------------------------------------------------
create table if not exists question_results (
  attempt_id  uuid not null references attempts(id) on delete cascade,
  question_id uuid not null references questions(id) on delete cascade,
  points      numeric(7,2) not null default 0,
  max_points  numeric(7,2) not null,
  outcome     text not null check (outcome in ('correct', 'partial', 'wrong', 'skipped', 'pending')),
  primary key (attempt_id, question_id)
);
alter table question_results enable row level security;
drop policy if exists "student sees own question results" on question_results;
create policy "student sees own question results" on question_results for select
  using (exists (select 1 from attempts a where a.id = attempt_id and a.student_id = auth.uid()
                 and a.submitted_at is not null and results_visible(a.exam_id)));
drop policy if exists "teacher sees question results" on question_results;
create policy "teacher sees question results" on question_results for select
  using (exists (select 1 from attempts a join exams e on e.id = a.exam_id
                 where a.id = attempt_id and is_class_teacher(e.class_id)));
grant select on question_results to authenticated;

alter table results add column if not exists pending_count int not null default 0;

-- Teacher's mark for one answer. Overrides the automatic mark.
create table if not exists answer_grades (
  attempt_id    uuid not null references attempts(id) on delete cascade,
  question_id   uuid not null references questions(id) on delete cascade,
  points        numeric(7,2) not null check (points >= 0),
  comment       text check (char_length(comment) <= 2000),
  rubric_scores jsonb,          -- points given for each rubric line, same order as the rubric
  graded_at     timestamptz not null default now(),
  primary key (attempt_id, question_id)
);
alter table answer_grades enable row level security;
drop policy if exists "teacher grades in own classes" on answer_grades;
create policy "teacher grades in own classes" on answer_grades for all
  using (exists (select 1 from attempts a join exams e on e.id = a.exam_id
                 where a.id = attempt_id and is_class_teacher(e.class_id)))
  with check (exists (select 1 from attempts a join exams e on e.id = a.exam_id
                      where a.id = attempt_id and is_class_teacher(e.class_id)));
drop policy if exists "student reads own grades with results" on answer_grades;
create policy "student reads own grades with results" on answer_grades for select
  using (exists (select 1 from attempts a where a.id = attempt_id and a.student_id = auth.uid()
                 and a.submitted_at is not null and results_visible(a.exam_id)));
grant select, insert, update, delete on answer_grades to authenticated;

-- Grade a whole attempt and store the mark for every question
create or replace function grade_attempt(p_attempt uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_neg numeric; q record; v_pts numeric; v_out text;
  v_score numeric := 0; v_max numeric := 0; v_pending int := 0;
begin
  select e.negative_mark into v_neg from attempts a join exams e on e.id = a.exam_id where a.id = p_attempt;

  for q in
    select eq.question_id, eq.marks, qu.type, s.answer as secret,
           (select array_agg(k.correct_option_id) from answer_keys k where k.question_id = eq.question_id) as correct_ids,
           ans.selected_option_id, ans.selected_option_ids, ans.response,
           g.points as manual_points
    from attempts a
    join exam_questions eq on eq.exam_id = a.exam_id
    join questions qu on qu.id = eq.question_id
    left join question_secrets s on s.question_id = eq.question_id
    left join answers ans on ans.attempt_id = a.id and ans.question_id = eq.question_id
    left join answer_grades g on g.attempt_id = a.id and g.question_id = eq.question_id
    where a.id = p_attempt and (a.question_ids is null or eq.question_id = any(a.question_ids))
  loop
    if q.manual_points is not null then
      v_pts := least(q.manual_points, q.marks);
      v_out := case when q.manual_points >= q.marks then 'correct' when q.manual_points > 0 then 'partial' else 'wrong' end;
    else
      select sq.points, sq.outcome into v_pts, v_out
      from score_question(q.type, coalesce(q.secret, '{}'), q.correct_ids,
                          q.selected_option_id, q.selected_option_ids, q.response, q.marks, v_neg) sq;
    end if;

    insert into question_results (attempt_id, question_id, points, max_points, outcome)
    values (p_attempt, q.question_id, v_pts, q.marks, v_out)
    on conflict (attempt_id, question_id) do update
      set points = excluded.points, max_points = excluded.max_points, outcome = excluded.outcome;

    v_score := v_score + v_pts;
    v_max := v_max + q.marks;
    if v_out = 'pending' then v_pending := v_pending + 1; end if;
  end loop;

  -- Remove marks for questions no longer in this attempt
  delete from question_results qr
  where qr.attempt_id = p_attempt
    and not exists (select 1 from attempts a join exam_questions eq on eq.exam_id = a.exam_id
                    where a.id = p_attempt and eq.question_id = qr.question_id
                      and (a.question_ids is null or eq.question_id = any(a.question_ids)));

  insert into results (attempt_id, score, max_score, pending_count)
  values (p_attempt, v_score, v_max, v_pending)
  on conflict (attempt_id) do update
    set score = excluded.score, max_score = excluded.max_score,
        pending_count = excluded.pending_count, graded_at = now();
end;
$$;
revoke execute on function grade_attempt(uuid) from public, anon, authenticated;

-- A teacher's grade must fit the question's marks, and re-grades the attempt
create or replace function after_answer_grade() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_attempt uuid := coalesce(new.attempt_id, old.attempt_id);
begin
  if exists (select 1 from attempts where id = v_attempt and submitted_at is not null) then
    perform grade_attempt(v_attempt);
  end if;
  return null;
end;
$$;

create or replace function check_answer_grade() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_marks numeric;
begin
  select eq.marks into v_marks from attempts a join exam_questions eq on eq.exam_id = a.exam_id
  where a.id = new.attempt_id and eq.question_id = new.question_id;
  if v_marks is null then raise exception 'This question is not part of the exam'; end if;
  if new.points > v_marks then raise exception 'Give at most % marks', v_marks; end if;
  new.graded_at := now();
  return new;
end;
$$;

drop trigger if exists answer_grades_check on answer_grades;
create trigger answer_grades_check before insert or update on answer_grades
  for each row execute function check_answer_grade();
drop trigger if exists answer_grades_regrade on answer_grades;
create trigger answer_grades_regrade after insert or update or delete on answer_grades
  for each row execute function after_answer_grade();

-- Re-grade everything already submitted with the new rules
do $$
declare r record;
begin
  for r in select id from attempts where submitted_at is not null loop
    perform grade_attempt(r.id);
  end loop;
end;
$$;


-- ---------------------------------------------------------------------
-- 7. STARTING AN ATTEMPT (random set, adaptive first question, overrides)
-- ---------------------------------------------------------------------
-- Next adaptive question: harder after a right answer, easier after a wrong one
create or replace function pick_adaptive(p_exam uuid, p_served uuid[], p_target int) returns uuid
language sql volatile security definer set search_path = public as $$
  select eq.question_id
  from exam_questions eq join questions q on q.id = eq.question_id
  where eq.exam_id = p_exam and not (eq.question_id = any(coalesce(p_served, '{}')))
  order by abs(coalesce(q.difficulty, 3) - p_target), random()
  limit 1;
$$;

create or replace function start_attempt(p_exam uuid) returns attempts
language plpgsql security definer set search_path = public as $$
declare e exams; a attempts; o exam_overrides; v_closes timestamptz; v_set uuid[];
begin
  select * into e from exams where id = p_exam;
  if e.id is null or not is_class_student(e.class_id) then
    raise exception 'Exam not found';
  end if;

  select * into a from attempts where exam_id = p_exam and student_id = auth.uid() and archived_at is null;
  if a.id is not null then return a; end if;          -- resume after refresh

  select * into o from exam_overrides where exam_id = p_exam and student_id = auth.uid();
  v_closes := greatest(e.ends_at, coalesce(o.closes_at, e.ends_at));

  if now() < e.starts_at then raise exception 'Exam has not started yet'; end if;
  if now() >= v_closes  then raise exception 'Exam has ended'; end if;
  if not exists (select 1 from exam_questions where exam_id = p_exam) then
    raise exception 'This exam has no questions yet';
  end if;

  if e.mode = 'adaptive' then
    v_set := array[pick_adaptive(p_exam, '{}', 3)];
  elsif e.question_count is not null then
    v_set := array(select question_id from exam_questions where exam_id = p_exam order by random() limit e.question_count);
  end if;

  insert into attempts (exam_id, student_id, deadline, question_ids)
  values (p_exam, auth.uid(),
          least(now() + make_interval(mins => e.duration_minutes + coalesce(o.extra_minutes, 0)), v_closes),
          v_set)
  returning * into a;
  return a;
end;
$$;

-- Adaptive: lock the current answer and serve the next question (null = finished)
create or replace function adaptive_next(p_attempt uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  a attempts; e exams; v_last uuid; v_diff int; v_target int; r record; v_next uuid; v_limit int;
begin
  select * into a from attempts where id = p_attempt and student_id = auth.uid() for update;
  if a.id is null then raise exception 'Attempt not found'; end if;
  select * into e from exams where id = a.exam_id;
  if e.mode <> 'adaptive' then raise exception 'Not an adaptive exam'; end if;
  if a.submitted_at is not null or now() >= a.deadline then raise exception 'Time is up'; end if;

  v_last := a.question_ids[cardinality(a.question_ids)];
  insert into answers (attempt_id, question_id, locked) values (p_attempt, v_last, true)
  on conflict (attempt_id, question_id) do nothing;
  update answers set locked = true where attempt_id = p_attempt and question_id = v_last and not locked;

  v_limit := least(coalesce(e.question_count, 1000), (select count(*) from exam_questions where exam_id = e.id));
  if cardinality(a.question_ids) >= v_limit then return null; end if;

  select coalesce(q.difficulty, 3) into v_diff from questions q where q.id = v_last;
  select sq.* into r
  from exam_questions eq
  join questions qu on qu.id = eq.question_id
  left join question_secrets s on s.question_id = eq.question_id
  left join answers ans on ans.attempt_id = p_attempt and ans.question_id = eq.question_id
  cross join lateral score_question(qu.type, coalesce(s.answer, '{}'),
      (select array_agg(k.correct_option_id) from answer_keys k where k.question_id = eq.question_id),
      ans.selected_option_id, ans.selected_option_ids, ans.response, eq.marks, 0) sq
  where eq.exam_id = e.id and eq.question_id = v_last;

  v_target := greatest(1, least(5, v_diff + case r.outcome when 'correct' then 1 when 'partial' then 0
                                                           when 'pending' then 0 else -1 end));
  v_next := pick_adaptive(e.id, a.question_ids, v_target);
  if v_next is null then return null; end if;
  update attempts set question_ids = question_ids || v_next where id = p_attempt;
  return v_next;
end;
$$;
grant execute on function adaptive_next(uuid) to authenticated;

-- Practice: check one answer, lock it and reveal the right answer and explanation
create or replace function check_practice_answer(p_attempt uuid, p_question uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a attempts; e exams; r record; v jsonb;
begin
  select * into a from attempts where id = p_attempt and student_id = auth.uid();
  if a.id is null then raise exception 'Attempt not found'; end if;
  select * into e from exams where id = a.exam_id;
  if e.mode <> 'practice' then raise exception 'Not a practice exam'; end if;
  if a.submitted_at is not null or now() >= a.deadline then raise exception 'Time is up'; end if;

  insert into answers (attempt_id, question_id, locked) values (p_attempt, p_question, true)
  on conflict (attempt_id, question_id) do nothing;
  update answers set locked = true where attempt_id = p_attempt and question_id = p_question and not locked;

  select sq.points, sq.outcome, s.answer as secret, s.explanation,
         (select coalesce(jsonb_agg(k.correct_option_id), '[]') from answer_keys k where k.question_id = qu.id) as correct_ids
  into r
  from exam_questions eq
  join questions qu on qu.id = eq.question_id
  left join question_secrets s on s.question_id = qu.id
  left join answers ans on ans.attempt_id = p_attempt and ans.question_id = qu.id
  cross join lateral score_question(qu.type, coalesce(s.answer, '{}'),
      (select array_agg(k.correct_option_id) from answer_keys k where k.question_id = qu.id),
      ans.selected_option_id, ans.selected_option_ids, ans.response, eq.marks, e.negative_mark) sq
  where eq.exam_id = e.id and eq.question_id = p_question;

  if r.outcome is null then raise exception 'This question is not part of the exam'; end if;
  v := jsonb_build_object('outcome', r.outcome, 'points', r.points,
                          'correct_option_ids', r.correct_ids,
                          'answer', coalesce(r.secret, '{}'), 'explanation', r.explanation);
  return v;
end;
$$;
grant execute on function check_practice_answer(uuid, uuid) to authenticated;

-- Which answers a student has already checked in practice mode
-- (locked answers are visible to the student through the answers table)


-- ---------------------------------------------------------------------
-- 8. REVIEW: everything a student or teacher needs to look back at an attempt
-- ---------------------------------------------------------------------
drop function if exists get_attempt_review(uuid);
create or replace function get_attempt_review(p_attempt uuid)
returns table (
  q_position          int,
  question_id         uuid,
  q_type              text,
  body                text,
  topic               text,
  image_path          text,
  data                jsonb,
  marks               numeric,
  options             jsonb,
  selected_option_ids uuid[],
  correct_option_ids  uuid[],
  response            jsonb,
  answer              jsonb,
  explanation         text,
  rubric              jsonb,
  points              numeric,
  outcome             text,
  grade_comment       text,
  rubric_scores       jsonb,
  graded              boolean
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
  select coalesce(array_position(a.question_ids, q.id), eq.position)::int, q.id, q.type, q.body, q.topic, q.image_path, q.data, eq.marks,
         (select jsonb_agg(jsonb_build_object('id', o.id, 'body', o.body) order by o.position)
            from question_options o where o.question_id = q.id),
         case
           when q.type = 'mcq_multi' then ans.selected_option_ids
           when ans.selected_option_id is not null then array[ans.selected_option_id]
         end,
         (select array_agg(k.correct_option_id order by k.correct_option_id)
            from answer_keys k where k.question_id = q.id),
         ans.response,
         s.answer, s.explanation, s.rubric,
         qr.points, qr.outcome, g.comment, g.rubric_scores, g.attempt_id is not null
  from attempts a
  join exam_questions eq on eq.exam_id = a.exam_id
  join questions q on q.id = eq.question_id
  left join question_secrets s on s.question_id = q.id
  left join answers ans on ans.attempt_id = a.id and ans.question_id = q.id
  left join question_results qr on qr.attempt_id = a.id and qr.question_id = q.id
  left join answer_grades g on g.attempt_id = a.id and g.question_id = q.id
  where a.id = p_attempt and (a.question_ids is null or q.id = any(a.question_ids))
  order by 1;
end;
$$;
grant execute on function get_attempt_review(uuid) to authenticated;


-- ---------------------------------------------------------------------
-- 9. REVIEW (APPEAL) REQUESTS
-- ---------------------------------------------------------------------
create table if not exists review_requests (
  id          uuid primary key default gen_random_uuid(),
  attempt_id  uuid not null references attempts(id) on delete cascade,
  question_id uuid references questions(id) on delete set null,
  message     text not null check (char_length(message) between 1 and 1000),
  status      text not null default 'open' check (status in ('open', 'accepted', 'rejected')),
  reply       text check (char_length(reply) <= 1000),
  created_at  timestamptz not null default now(),
  resolved_at timestamptz
);
create index if not exists review_requests_attempt_idx on review_requests (attempt_id);
alter table review_requests enable row level security;

-- How many requests on this attempt are still open (max 10 at a time)
create or replace function open_review_requests(p_attempt uuid) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from review_requests where attempt_id = p_attempt and status = 'open';
$$;
grant execute on function open_review_requests(uuid) to authenticated;

drop policy if exists "student asks for review" on review_requests;
create policy "student asks for review" on review_requests for insert
  with check (status = 'open' and reply is null and resolved_at is null
              and exists (select 1 from attempts a where a.id = attempt_id and a.student_id = auth.uid()
                          and a.submitted_at is not null and results_visible(a.exam_id))
              and open_review_requests(attempt_id) < 10);
drop policy if exists "student reads own requests" on review_requests;
create policy "student reads own requests" on review_requests for select
  using (exists (select 1 from attempts a where a.id = attempt_id and a.student_id = auth.uid()));
drop policy if exists "teacher handles requests" on review_requests;
create policy "teacher handles requests" on review_requests for select
  using (exists (select 1 from attempts a join exams e on e.id = a.exam_id
                 where a.id = attempt_id and is_class_teacher(e.class_id)));
drop policy if exists "teacher answers requests" on review_requests;
create policy "teacher answers requests" on review_requests for update
  using (exists (select 1 from attempts a join exams e on e.id = a.exam_id
                 where a.id = attempt_id and is_class_teacher(e.class_id)));
grant select, insert on review_requests to authenticated;
grant update (status, reply, resolved_at) on review_requests to authenticated;


-- ---------------------------------------------------------------------
-- 10. DUPLICATE: copy the new settings too
-- ---------------------------------------------------------------------
create or replace function duplicate_exam(
  p_exam uuid, p_class uuid, p_title text, p_starts timestamptz, p_ends timestamptz
) returns uuid
language plpgsql security invoker set search_path = public as $$
declare e exams; v_new uuid;
begin
  select * into e from exams where id = p_exam;
  if e.id is null or not is_class_teacher(e.class_id) then raise exception 'Exam not found'; end if;
  if not is_class_teacher(p_class) then raise exception 'Choose one of your own classes'; end if;
  if length(trim(coalesce(p_title, ''))) = 0 then raise exception 'Give the copy a title'; end if;
  if p_ends <= p_starts then raise exception 'The closing time must be after the opening time'; end if;

  insert into exams (class_id, title, duration_minutes, starts_at, ends_at,
                     shuffle_questions, negative_mark, mode, question_count)
  values (p_class, trim(p_title), e.duration_minutes, p_starts, p_ends,
          e.shuffle_questions, e.negative_mark, e.mode, e.question_count)
  returning id into v_new;

  insert into exam_questions (exam_id, question_id, position, marks)
  select v_new, question_id, position, marks from exam_questions where exam_id = p_exam;
  return v_new;
end;
$$;


-- ---------------------------------------------------------------------
-- 11. FILE STORAGE
--   question-images: pictures in questions (public links, teachers upload)
--   answer-files:    files students hand in (private)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('question-images', 'question-images', true, 5242880,
        array['image/png', 'image/jpeg', 'image/gif', 'image/webp'])
on conflict (id) do nothing;

insert into storage.buckets (id, name, public, file_size_limit)
values ('answer-files', 'answer-files', false, 10485760)
on conflict (id) do nothing;

-- Teachers upload into a folder named after their own id
drop policy if exists "teachers upload question images" on storage.objects;
create policy "teachers upload question images" on storage.objects for insert to authenticated
  with check (bucket_id = 'question-images' and (storage.foldername(name))[1] = auth.uid()::text
              and public.my_role() = 'teacher');
drop policy if exists "teachers manage own question images" on storage.objects;
create policy "teachers manage own question images" on storage.objects for delete to authenticated
  using (bucket_id = 'question-images' and (storage.foldername(name))[1] = auth.uid()::text);

-- Students upload into <attempt id>/<question id>/ while the attempt is open
drop policy if exists "students upload answer files" on storage.objects;
create policy "students upload answer files" on storage.objects for insert to authenticated
  with check (bucket_id = 'answer-files' and exists (
    select 1 from public.attempts a
    where a.id::text = (storage.foldername(name))[1] and a.student_id = auth.uid()
      and a.submitted_at is null and now() < a.deadline));
drop policy if exists "students replace answer files" on storage.objects;
create policy "students replace answer files" on storage.objects for update to authenticated
  using (bucket_id = 'answer-files' and exists (
    select 1 from public.attempts a
    where a.id::text = (storage.foldername(name))[1] and a.student_id = auth.uid()
      and a.submitted_at is null and now() < a.deadline));
drop policy if exists "read answer files" on storage.objects;
create policy "read answer files" on storage.objects for select to authenticated
  using (bucket_id = 'answer-files' and exists (
    select 1 from public.attempts a join public.exams e on e.id = a.exam_id
    where a.id::text = (storage.foldername(name))[1]
      and (a.student_id = auth.uid() or public.is_class_teacher(e.class_id))));
