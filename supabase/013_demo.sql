-- 013: Demo mode.
-- Visitors can try Examly with one click as a teacher, a student or a parent.
-- The app creates the demo accounts with the service key and calls demo_reset()
-- to fill them with a sample school, class, questions, exams and results.
-- Everything belonging to the demo accounts is wiped and rebuilt on each reset.
-- Safe to run more than once.

alter table profiles add column if not exists is_demo boolean not null default false;

-- When the demo data was last rebuilt (one row)
create table if not exists demo_state (
  id boolean primary key default true check (id),
  reset_at timestamptz
);
alter table demo_state enable row level security;   -- no policies: only the service key reads it

-- Acts as one user inside this transaction, so the normal functions and checks run as that user
create or replace function demo_act_as(p_user uuid) returns void
language plpgsql set search_path = public as $$
begin
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end;
$$;

-- Saves one answer for a seeded attempt, right or wrong
create or replace function demo_answer(p_attempt uuid, p_question uuid, p_right boolean) returns void
language plpgsql set search_path = public as $$
declare q questions; s question_secrets; v_right uuid[]; v_wrong uuid; v_resp jsonb; v_keys text[];
begin
  select * into q from questions where id = p_question;
  select * into s from question_secrets where question_id = p_question;
  v_right := array(select correct_option_id from answer_keys where question_id = p_question order by correct_option_id);
  v_wrong := (select o.id from question_options o where o.question_id = p_question and not o.id = any(v_right) order by o.position limit 1);

  if q.type in ('mcq_single', 'true_false') then
    insert into answers (attempt_id, question_id, selected_option_id)
    values (p_attempt, p_question, case when p_right then v_right[1] else v_wrong end);
  elsif q.type = 'mcq_multi' then
    insert into answers (attempt_id, question_id, selected_option_ids)
    values (p_attempt, p_question, case when p_right then v_right else array[v_wrong] end);
  else
    if q.type = 'short_answer' then
      v_resp := jsonb_build_object('text', case when p_right then s.answer->'accepted'->>0 else 'Not sure' end);
    elsif q.type = 'fill_blank' then
      v_resp := jsonb_build_object('blanks', case when p_right
        then (select jsonb_agg(b->0) from jsonb_array_elements(s.answer->'blanks') b)
        else (select jsonb_agg('0'::text) from jsonb_array_elements(s.answer->'blanks') b) end);
    elsif q.type = 'matching' then
      v_keys := array(select jsonb_object_keys(s.answer->'pairs'));
      v_resp := jsonb_build_object('pairs', case when p_right then s.answer->'pairs'
        else jsonb_build_object(v_keys[1], s.answer->'pairs'->>v_keys[2], v_keys[2], s.answer->'pairs'->>v_keys[1]) end);
    elsif q.type = 'ordering' then
      v_resp := jsonb_build_object('order', case when p_right then s.answer->'order'
        else (select jsonb_agg(x order by i desc) from jsonb_array_elements(s.answer->'order') with ordinality as t(x, i)) end);
    else
      v_resp := jsonb_build_object('text', 'Light from the sun is scattered by the air. Blue light is scattered the most, so we see blue everywhere in the sky.');
    end if;
    insert into answers (attempt_id, question_id, response) values (p_attempt, p_question, v_resp);
  end if;
end;
$$;

-- Builds the demo world. p_students[1] is the student visitors log in as;
-- the others are classmates who make the reports and the leaderboard look real.
create or replace function demo_reset(p_teacher uuid, p_parent uuid, p_students uuid[], p_names text[])
returns void
language plpgsql security definer set search_path = public as $demo$
declare
  v_all uuid[] := array[p_teacher, p_parent] || p_students;
  v_inst uuid; v_class uuid; v_set uuid; v_sec uuid;
  v_q uuid[] := '{}'; v_id uuid;
  v_diag uuid; v_unit uuid; v_live uuid; v_practice uuid; v_final uuid;
  v_att attempts; v_skill int[] := array[9, 7, 8, 5, 6, 4];
  v_stu uuid; i int; j int; v_qs uuid[];
begin
  if p_teacher is null or p_parent is null or coalesce(array_length(p_students, 1), 0) < 2 then
    raise exception 'Demo accounts are missing';
  end if;

  -- 1. Wipe everything the demo accounts made or joined
  delete from attempts where student_id = any(v_all);
  delete from classes where teacher_id = p_teacher;
  delete from institutes where created_by = p_teacher;
  delete from questions where teacher_id = p_teacher;
  delete from question_sets where teacher_id = p_teacher;
  delete from enrollments where student_id = any(v_all);
  delete from institute_members where user_id = any(v_all);
  delete from parent_links where parent_id = any(v_all) or student_id = any(v_all);
  delete from notifications where user_id = any(v_all);
  delete from api_keys where teacher_id = p_teacher;
  delete from announcements where author_id = any(v_all);

  -- 2. Profiles
  update profiles set full_name = p_names[1], role = 'teacher', role_chosen = true, is_demo = true, email_opt_out = true, current_institute = null where id = p_teacher;
  update profiles set full_name = p_names[2], role = 'parent', role_chosen = true, is_demo = true, email_opt_out = true, current_institute = null where id = p_parent;
  for i in 1..array_length(p_students, 1) loop
    update profiles set full_name = p_names[2 + i], role = 'student', role_chosen = true, is_demo = true, email_opt_out = true, current_institute = null
    where id = p_students[i];
  end loop;

  -- 3. The teacher's school, class and questions
  perform demo_act_as(p_teacher);
  v_inst := create_institute('Examly Demo School');
  update institutes set address = 'Dhaka, Bangladesh' where id = v_inst;
  insert into classes (teacher_id, name, description, institute_id)
  values (p_teacher, 'Class 9 · Science', 'Physics, chemistry, biology and maths', v_inst)
  returning id into v_class;
  insert into question_sets (institute_id, teacher_id, name) values (v_inst, p_teacher, 'Science basics') returning id into v_set;

  v_q := v_q || save_question(jsonb_build_object('type', 'mcq_single', 'set_id', v_set, 'topic', 'Motion', 'difficulty', 2,
    'body', 'A ball is dropped from rest. How fast is it moving after 2 seconds? (g = 9.8 m/s²)',
    'options', jsonb_build_array('4.9 m/s', '9.8 m/s', '19.6 m/s', '39.2 m/s'), 'correct', jsonb_build_array(3),
    'explanation', 'v = g × t = 9.8 × 2 = 19.6 m/s.'));
  v_q := v_q || save_question(jsonb_build_object('type', 'mcq_single', 'set_id', v_set, 'topic', 'Cells', 'difficulty', 1,
    'body', 'Which part of the cell produces most of its energy?',
    'options', jsonb_build_array('Nucleus', 'Mitochondria', 'Ribosome', 'Cell wall'), 'correct', jsonb_build_array(2),
    'explanation', 'Mitochondria turn food into energy the cell can use.'));
  v_q := v_q || save_question(jsonb_build_object('type', 'mcq_single', 'set_id', v_set, 'topic', 'Algebra', 'difficulty', 2,
    'body', 'What is the value of $x$ if $3x + 7 = 22$?',
    'options', jsonb_build_array('3', '4', '5', '6'), 'correct', jsonb_build_array(3),
    'explanation', '$3x = 15$, so $x = 5$.'));
  v_q := v_q || save_question(jsonb_build_object('type', 'true_false', 'set_id', v_set, 'topic', 'Waves', 'difficulty', 2,
    'body', 'Sound travels faster in water than in air.',
    'options', jsonb_build_array('True', 'False'), 'correct', jsonb_build_array(1),
    'explanation', 'Sound moves about four times faster in water.'));
  v_q := v_q || save_question(jsonb_build_object('type', 'short_answer', 'set_id', v_set, 'topic', 'Chemistry', 'difficulty', 1,
    'body', 'What is the chemical symbol for sodium?',
    'answer', jsonb_build_object('accepted', jsonb_build_array('Na'), 'case_sensitive', false),
    'explanation', 'Na comes from its Latin name, natrium.'));
  v_q := v_q || save_question(jsonb_build_object('type', 'fill_blank', 'set_id', v_set, 'topic', 'Heat', 'difficulty', 1,
    'body', 'Water boils at ___ °C at sea level.',
    'data', jsonb_build_object('segments', jsonb_build_array('Water boils at ', ' °C at sea level.')),
    'answer', jsonb_build_object('blanks', jsonb_build_array(jsonb_build_array('100')))));
  v_q := v_q || save_question(jsonb_build_object('type', 'mcq_multi', 'set_id', v_set, 'topic', 'Motion', 'difficulty', 3,
    'body', 'Which of these are vectors? Pick all that apply.',
    'options', jsonb_build_array('Velocity', 'Speed', 'Force', 'Mass'), 'correct', jsonb_build_array(1, 3),
    'explanation', 'Velocity and force have a direction; speed and mass do not.'));
  v_q := v_q || save_question(jsonb_build_object('type', 'matching', 'set_id', v_set, 'topic', 'Chemistry', 'difficulty', 2,
    'body', 'Match each element with its symbol.',
    'data', jsonb_build_object(
      'left', jsonb_build_array(jsonb_build_object('id', 'l1', 'text', 'Oxygen'), jsonb_build_object('id', 'l2', 'text', 'Iron'), jsonb_build_object('id', 'l3', 'text', 'Gold')),
      'right', jsonb_build_array(jsonb_build_object('id', 'r2', 'text', 'Fe'), jsonb_build_object('id', 'r3', 'text', 'Au'), jsonb_build_object('id', 'r1', 'text', 'O'))),
    'answer', jsonb_build_object('pairs', jsonb_build_object('l1', 'r1', 'l2', 'r2', 'l3', 'r3'))));
  v_q := v_q || save_question(jsonb_build_object('type', 'ordering', 'set_id', v_set, 'topic', 'Space', 'difficulty', 3,
    'body', 'Put these planets in order, closest to the Sun first.',
    'data', jsonb_build_object('items', jsonb_build_array(
      jsonb_build_object('id', 'i3', 'text', 'Earth'), jsonb_build_object('id', 'i1', 'text', 'Mercury'),
      jsonb_build_object('id', 'i4', 'text', 'Mars'), jsonb_build_object('id', 'i2', 'text', 'Venus'))),
    'answer', jsonb_build_object('order', jsonb_build_array('i1', 'i2', 'i3', 'i4'))));
  v_q := v_q || save_question(jsonb_build_object('type', 'essay', 'set_id', v_set, 'topic', 'Light', 'difficulty', 3,
    'body', 'Explain why the sky looks blue on a clear day.',
    'rubric', jsonb_build_array(jsonb_build_object('criterion', 'Mentions scattering of sunlight', 'points', 2),
                                jsonb_build_object('criterion', 'Explains why blue scatters most', 'points', 2),
                                jsonb_build_object('criterion', 'Clear writing', 'points', 1))));
  v_q := v_q || save_question(jsonb_build_object('type', 'mcq_single', 'set_id', v_set, 'topic', 'Algebra', 'difficulty', 1,
    'body', 'What is $12 \div 4 + 2$?',
    'options', jsonb_build_array('2', '5', '6', '8'), 'correct', jsonb_build_array(2)));
  v_q := v_q || save_question(jsonb_build_object('type', 'mcq_single', 'set_id', v_set, 'topic', 'Cells', 'difficulty', 2,
    'body', 'Which gas do plants take in for photosynthesis?',
    'options', jsonb_build_array('Oxygen', 'Nitrogen', 'Carbon dioxide', 'Hydrogen'), 'correct', jsonb_build_array(3),
    'explanation', 'Plants use carbon dioxide and water to make sugar, and give out oxygen.'));

  -- 4. Students join the school and the class; the parent follows the main student
  insert into institute_members (institute_id, user_id, role, status)
  select v_inst, s, 'student', 'approved' from unnest(p_students) s;
  update profiles set current_institute = v_inst where id = any(p_students);
  insert into enrollments (class_id, student_id) select v_class, s from unnest(p_students) s;
  insert into parent_links (parent_id, student_id) values (p_parent, p_students[1]);
  insert into announcements (class_id, author_id, title, body)
  values (v_class, p_teacher, 'Welcome to the demo class!', 'Try the weekly quiz, then look at your results and progress. Everything resets every few hours.');

  -- 5. Exams. Past exams are created as open, answered, then moved into the past.
  insert into exams (class_id, title, subject, duration_minutes, starts_at, ends_at, shuffle_questions, show_leaderboard, certificate_min_percent)
  values (v_class, 'Diagnostic test', 'Science', 20, now() - interval '1 hour', now() + interval '1 hour', true, false, null)
  returning id into v_diag;
  insert into exams (class_id, title, subject, duration_minutes, starts_at, ends_at, shuffle_questions, negative_mark, show_leaderboard, certificate_min_percent)
  values (v_class, 'Unit test 1: Forces, cells and algebra', 'Science', 30, now() - interval '1 hour', now() + interval '1 hour', true, 0, true, 70)
  returning id into v_unit;
  insert into exams (class_id, title, subject, duration_minutes, starts_at, ends_at, shuffle_questions, instructions)
  values (v_class, 'Weekly quiz (try it!)', 'Science', 15, now() - interval '10 minutes', now() + interval '60 days', true,
          'Answer every question. Your answers save by themselves.')
  returning id into v_live;
  insert into exams (class_id, title, subject, duration_minutes, starts_at, ends_at, mode)
  values (v_class, 'Practice: check yourself', 'Science', 20, now() - interval '10 minutes', now() + interval '60 days', 'practice')
  returning id into v_practice;
  insert into exams (class_id, title, subject, duration_minutes, starts_at, ends_at, block_copy)
  values (v_class, 'Final exam', 'Science', 60, now() + interval '3 days', now() + interval '3 days 3 hours', true)
  returning id into v_final;

  -- Each exam gets a folder, sections and questions
  perform setup_paper(v_diag, '[{"title": "Multiple choice", "kind": "mcq"}]');
  v_sec := (select id from exam_sections where exam_id = v_diag order by position limit 1);
  insert into exam_questions (exam_id, question_id, position, marks, section_id)
  select v_diag, v_q[k], k, 1, v_sec from unnest(array[1, 2, 3, 4, 11]) with ordinality as x(k, pos);

  perform setup_paper(v_unit, '[{"title": "Section A: Multiple choice", "kind": "mcq"}, {"title": "Section B: Short questions", "kind": "short"}]');
  v_sec := (select id from exam_sections where exam_id = v_unit order by position limit 1);
  insert into exam_questions (exam_id, question_id, position, marks, section_id)
  select v_unit, v_q[k], pos, 1, v_sec from unnest(array[1, 2, 3, 4, 7, 12]) with ordinality as x(k, pos);
  v_sec := (select id from exam_sections where exam_id = v_unit order by position desc limit 1);
  insert into exam_questions (exam_id, question_id, position, marks, section_id)
  select v_unit, v_q[k], 6 + pos, 2, v_sec from unnest(array[5, 6, 8, 9]) with ordinality as x(k, pos);

  perform setup_paper(v_live, '[{"title": "Section A: Multiple choice", "kind": "mcq"}, {"title": "Section B: Short and written answers", "kind": "mixed"}]');
  v_sec := (select id from exam_sections where exam_id = v_live order by position limit 1);
  insert into exam_questions (exam_id, question_id, position, marks, section_id)
  select v_live, v_q[k], pos, 1, v_sec from unnest(array[1, 2, 3, 4, 7, 11, 12]) with ordinality as x(k, pos);
  v_sec := (select id from exam_sections where exam_id = v_live order by position desc limit 1);
  insert into exam_questions (exam_id, question_id, position, marks, section_id)
  select v_live, v_q[k], 7 + pos, case when k = 10 then 5 else 2 end, v_sec from unnest(array[5, 6, 8, 9, 10]) with ordinality as x(k, pos);

  perform setup_paper(v_practice, '[{"title": "Practice", "kind": "mixed"}]');
  v_sec := (select id from exam_sections where exam_id = v_practice order by position limit 1);
  insert into exam_questions (exam_id, question_id, position, marks, section_id)
  select v_practice, v_q[k], pos, 1, v_sec from unnest(array[1, 2, 4, 5, 6, 7, 12]) with ordinality as x(k, pos);

  perform setup_paper(v_final, '[{"title": "Section A", "kind": "mcq"}, {"title": "Section B", "kind": "mixed"}]');
  v_sec := (select id from exam_sections where exam_id = v_final order by position limit 1);
  insert into exam_questions (exam_id, question_id, position, marks, section_id)
  select v_final, v_q[k], pos, 1, v_sec from unnest(array[1, 2, 3, 11, 12]) with ordinality as x(k, pos);
  v_sec := (select id from exam_sections where exam_id = v_final order by position desc limit 1);
  insert into exam_questions (exam_id, question_id, position, marks, section_id)
  select v_final, v_q[k], 5 + pos, case when k = 10 then 5 else 2 end, v_sec from unnest(array[8, 9, 10]) with ordinality as x(k, pos);

  -- 6. Every student takes the two past exams; skill decides how many answers are right
  for i in 1..array_length(p_students, 1) loop
    v_stu := p_students[i];
    perform demo_act_as(v_stu);
    foreach v_id in array array[v_diag, v_unit] loop
      v_att := start_attempt(v_id, null, null);
      v_qs := coalesce(v_att.question_ids, array(select question_id from exam_questions where exam_id = v_id order by position));
      for j in 1..array_length(v_qs, 1) loop
        -- The diagnostic was harder for everyone; the main student improves
        if ((i * 7 + j * 3) % 10) < v_skill[1 + (i - 1) % 6] - (case when v_id = v_diag then 2 else 0 end) then
          perform demo_answer(v_att.id, v_qs[j], true);
        elsif (i + j) % 4 <> 0 then
          perform demo_answer(v_att.id, v_qs[j], false);
        end if;
      end loop;
      perform submit_attempt(v_att.id);
    end loop;
  end loop;

  -- Move the past exams into the past and publish their results
  update attempts a set
    started_at = e.new_start + (interval '3 minutes' * e.rn),
    deadline = e.new_start + interval '2 hours',
    submitted_at = e.new_start + (interval '3 minutes' * e.rn) + interval '18 minutes'
  from (select a2.id, x.new_start, row_number() over (partition by a2.exam_id order by a2.student_id) as rn
        from attempts a2
        join (values (v_diag, now() - interval '21 days'), (v_unit, now() - interval '6 days')) as x(exam_id, new_start) on x.exam_id = a2.exam_id) e
  where a.id = e.id;
  update results r set graded_at = a.submitted_at from attempts a where a.id = r.attempt_id and a.exam_id in (v_diag, v_unit);
  update exams set starts_at = now() - interval '21 days', ends_at = now() - interval '21 days' + interval '2 hours' where id = v_diag;
  update exams set starts_at = now() - interval '6 days', ends_at = now() - interval '6 days' + interval '2 hours' where id = v_unit;
  perform demo_act_as(p_teacher);
  update exams set results_published = true where id in (v_diag, v_unit);
  insert into attempt_feedback (attempt_id, comment)
  select id, 'Good progress since the diagnostic. Revise vectors before the final.' from attempts where exam_id = v_unit and student_id = p_students[1];

  -- Results notifications are useful; the rest is noise
  delete from notifications where user_id = any(v_all) and link is not null and link like '%' || v_final::text || '%';
  insert into demo_state (id, reset_at) values (true, now()) on conflict (id) do update set reset_at = now();
end;
$demo$;

-- Lets every visitor take the live quiz again: an earlier, finished try is kept in history
create or replace function demo_fresh_quiz(p_student uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update attempts a set archived_at = now()
  from exams e
  where e.id = a.exam_id and a.student_id = p_student and a.archived_at is null and a.submitted_at is not null
    and e.ends_at > now() and e.starts_at < now()
    and exists (select 1 from profiles where id = p_student and is_demo);
end;
$$;

revoke all on function demo_act_as(uuid) from public, anon, authenticated;
revoke all on function demo_answer(uuid, uuid, boolean) from public, anon, authenticated;
revoke all on function demo_reset(uuid, uuid, uuid[], text[]) from public, anon, authenticated;
revoke all on function demo_fresh_quiz(uuid) from public, anon, authenticated;
grant execute on function demo_reset(uuid, uuid, uuid[], text[]) to service_role;
grant execute on function demo_fresh_quiz(uuid) to service_role;

-- Demo accounts can't change their sign-in or delete themselves (checked in the app too)
create or replace function is_demo_user() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_demo from profiles where id = auth.uid()), false);
$$;
grant execute on function is_demo_user() to authenticated;
