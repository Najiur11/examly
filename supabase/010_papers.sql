-- =====================================================================
-- Examly — Phase 5: question papers
-- Run AFTER 009_institutes.sql. Safe to run more than once.
--
-- * Folders (question sets) in the question bank, e.g. "Half Yearly — Physics".
-- * Exams get a subject, sections (ক বিভাগ, খ বিভাগ …) and their own folder:
--   questions written inside an exam are saved to the bank in that folder.
-- * New question type: creative (সৃজনশীল) = a stem + parts ক/খ/গ/ঘ, marked by hand.
--     data: {"parts": [{"label": "ক", "text": "...", "marks": 1}, ...]}
--     student answer: {"parts": {"ক": "...", "খ": "..."}}
-- =====================================================================

-- Questions written into a paper go to the exam's institute (app.institute),
-- otherwise to the institute the teacher is working in
create or replace function set_institute() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    new.institute_id := old.institute_id;
    return new;
  end if;
  new.institute_id := coalesce(new.institute_id, nullif(current_setting('app.institute', true), '')::uuid, current_institute());
  if new.institute_id is null then
    if exists (select 1 from institute_members m join institutes i on i.id = m.institute_id
               where m.user_id = auth.uid() and i.status = 'suspended') then
      raise exception 'Your institute is suspended. Please contact the Examly admin.';
    elsif exists (select 1 from institute_members where user_id = auth.uid() and status = 'pending') then
      raise exception 'Waiting for the institute admin to approve you';
    end if;
    raise exception 'Join or create an institute first';
  end if;
  if not is_institute_teacher(new.institute_id) then
    raise exception 'You are not an approved teacher at this institute';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- 1. FOLDERS
-- ---------------------------------------------------------------------
create table if not exists question_sets (
  id           uuid primary key default gen_random_uuid(),
  institute_id uuid references institutes(id) on delete cascade,
  teacher_id   uuid not null default auth.uid() references profiles(id) on delete cascade,
  name         text not null check (char_length(trim(name)) between 1 and 120),
  created_at   timestamptz not null default now()
);
create unique index if not exists question_sets_name_idx on question_sets (teacher_id, institute_id, lower(name));
alter table question_sets enable row level security;
drop policy if exists "teacher manages own folders" on question_sets;
create policy "teacher manages own folders" on question_sets for all
  using (teacher_id = auth.uid()) with check (teacher_id = auth.uid());
grant select, insert, update, delete on question_sets to authenticated;

drop trigger if exists question_sets_institute on question_sets;
create trigger question_sets_institute before insert or update on question_sets
  for each row execute function set_institute();

alter table questions add column if not exists set_id uuid references question_sets(id) on delete set null;
create index if not exists questions_set_idx on questions (set_id);

-- A folder must belong to the same institute as its questions
create or replace function check_question_set() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.set_id is not null and (select institute_id from question_sets where id = new.set_id) is distinct from new.institute_id then
    raise exception 'That folder belongs to another institute';
  end if;
  return new;
end;
$$;
drop trigger if exists questions_set_check on questions;
create trigger questions_set_check before insert or update of set_id on questions
  for each row execute function check_question_set();

-- ---------------------------------------------------------------------
-- 2. EXAM PAPER: subject, folder, sections
-- ---------------------------------------------------------------------
alter table exams add column if not exists subject text check (char_length(subject) <= 120);
alter table exams add column if not exists instructions text check (char_length(instructions) <= 2000);
alter table exams add column if not exists set_id uuid references question_sets(id) on delete set null;

create table if not exists exam_sections (
  id           uuid primary key default gen_random_uuid(),
  exam_id      uuid not null references exams(id) on delete cascade,
  position     int not null default 0,
  title        text not null check (char_length(trim(title)) between 1 and 200),
  instructions text check (char_length(instructions) <= 1000),
  kind         text not null default 'mixed' check (kind in ('creative', 'mcq', 'short', 'mixed')),
  created_at   timestamptz not null default now()
);
create index if not exists exam_sections_exam_idx on exam_sections (exam_id, position);
alter table exam_sections enable row level security;
drop policy if exists "teacher manages sections" on exam_sections;
create policy "teacher manages sections" on exam_sections for all
  using (exists (select 1 from exams e where e.id = exam_id and is_class_teacher(e.class_id)))
  with check (exists (select 1 from exams e where e.id = exam_id and is_class_teacher(e.class_id)));
drop policy if exists "students read sections" on exam_sections;
create policy "students read sections" on exam_sections for select
  using (exists (select 1 from exams e where e.id = exam_id and is_class_student(e.class_id)));
grant select, insert, update, delete on exam_sections to authenticated;

alter table exam_questions add column if not exists section_id uuid references exam_sections(id) on delete set null;

-- ---------------------------------------------------------------------
-- 3. CREATIVE QUESTIONS
-- ---------------------------------------------------------------------
alter table questions drop constraint if exists questions_type_check;
alter table questions add constraint questions_type_check check (type in (
  'mcq_single', 'mcq_multi', 'true_false',
  'short_answer', 'essay', 'fill_blank', 'matching', 'ordering', 'file_upload', 'coding', 'creative'));

-- Same as in 008, plus creative questions and folders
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
  v_set     uuid;
  i         int;
begin
  v_n := coalesce(array_length(v_opts, 1), 0);
  if my_role() is distinct from 'teacher' then raise exception 'Only teachers can create questions'; end if;
  if v_type not in ('mcq_single', 'mcq_multi', 'true_false', 'short_answer', 'essay',
                    'fill_blank', 'matching', 'ordering', 'file_upload', 'coding', 'creative') then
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
  elsif v_type = 'coding' then
    if coalesce(p->'data'->>'language', '') not in ('javascript', 'python') then raise exception 'Choose JavaScript or Python'; end if;
    if jsonb_array_length(coalesce(p->'answer'->'tests', '[]')) = 0 then raise exception 'Add at least one test case'; end if;
  elsif v_type = 'creative' then
    if jsonb_array_length(coalesce(p->'data'->'parts', '[]')) not between 1 and 6 then raise exception 'A creative question needs 1 to 6 parts'; end if;
    if exists (select 1 from jsonb_array_elements(p->'data'->'parts') x
               where length(trim(coalesce(x->>'text', ''))) = 0 or coalesce((x->>'marks')::numeric, 0) <= 0) then
      raise exception 'Write every part and give it marks';
    end if;
  end if;
  -- Optional folder (question set) of this teacher
  v_set := nullif(p->>'set_id', '')::uuid;
  if v_set is not null and not exists (select 1 from question_sets where id = v_set and teacher_id = auth.uid()) then
    raise exception 'Folder not found';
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
      data = case when v_type in ('fill_blank', 'matching', 'ordering', 'coding', 'creative') then coalesce(p->'data', '{}') else '{}' end,
      set_id = coalesce(v_set, set_id)
    where id = v_id and teacher_id = auth.uid();
    if not found then raise exception 'Question not found'; end if;
    delete from question_options where question_id = v_id;   -- answer_keys go with them
  else
    insert into questions (teacher_id, type, body, topic, difficulty, image_path, data, set_id)
    values (auth.uid(), v_type, v_body, nullif(trim(coalesce(p->>'topic', '')), ''),
            case when (p->>'difficulty')::int between 1 and 5 then (p->>'difficulty')::smallint end,
            nullif(p->>'image_path', ''),
            case when v_type in ('fill_blank', 'matching', 'ordering', 'coding', 'creative') then coalesce(p->'data', '{}') else '{}' end,
            v_set)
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
          case when v_type in ('short_answer', 'fill_blank', 'matching', 'ordering', 'coding') then coalesce(p->'answer', '{}') else '{}' end,
          nullif(trim(coalesce(p->>'explanation', '')), ''),
          case when jsonb_typeof(p->'rubric') = 'array' and jsonb_array_length(p->'rubric') > 0 then p->'rubric' end)
  on conflict (question_id) do update
    set answer = excluded.answer, explanation = excluded.explanation, rubric = excluded.rubric;

  return v_id;
end;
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

  elsif p_type = 'creative' then
    -- Marked by the teacher; waits if any part was answered
    outcome := case when exists (select 1 from jsonb_each_text(coalesce(p_resp->'parts', '{}')) x where norm_text(x.value) <> '')
                    then 'pending' else 'skipped' end;

  elsif p_type = 'coding' then
    -- Marked when the teacher runs the tests; until then it waits
    outcome := case when coalesce(trim(p_resp->>'code'), '') <> '' then 'pending' else 'skipped' end;

  else  -- essay, file_upload
    if (p_type = 'essay' and norm_text(p_resp->>'text') <> '')
       or (p_type = 'file_upload' and coalesce(p_resp->>'path', '') <> '') then outcome := 'pending';
    else outcome := 'skipped';
    end if;
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- 4. BUILDING A PAPER
-- ---------------------------------------------------------------------
-- New exam from a template: makes its folder and sections.
-- p_sections: [{"title": "...", "instructions": "...", "kind": "creative|mcq|short|mixed"}]
create or replace function setup_paper(p_exam uuid, p_sections jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_title text; v_class uuid; v_inst uuid; v_set uuid; v_name text; n int := 1; x jsonb; i int := 0;
begin
  select e.title, e.class_id, c.institute_id into v_title, v_class, v_inst
  from exams e join classes c on c.id = e.class_id where e.id = p_exam;
  if v_class is null or not is_class_teacher(v_class) then raise exception 'Exam not found'; end if;

  if not exists (select 1 from exams where id = p_exam and set_id is not null) then
    v_name := left(v_title, 110);
    while exists (select 1 from question_sets where teacher_id = auth.uid() and institute_id = v_inst and lower(name) = lower(v_name)) loop
      n := n + 1; v_name := left(v_title, 110) || ' (' || n || ')';
    end loop;
    insert into question_sets (institute_id, teacher_id, name) values (v_inst, auth.uid(), v_name) returning id into v_set;
    update exams set set_id = v_set where id = p_exam;
  end if;

  for x in select * from jsonb_array_elements(coalesce(p_sections, '[]')) loop
    i := i + 1;
    insert into exam_sections (exam_id, position, title, instructions, kind)
    values (p_exam, i, left(coalesce(nullif(trim(x->>'title'), ''), 'Section ' || i), 200),
            nullif(trim(coalesce(x->>'instructions', '')), ''),
            case when x->>'kind' in ('creative', 'mcq', 'short', 'mixed') then x->>'kind' else 'mixed' end);
  end loop;
  return (select set_id from exams where id = p_exam);
end;
$$;
grant execute on function setup_paper(uuid, jsonb) to authenticated;

-- Write a question straight into a paper: saved to the bank (in the exam's folder) and added to the section
create or replace function add_paper_question(p_exam uuid, p_section uuid, p jsonb, p_marks numeric default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare v_class uuid; v_set uuid; v_q uuid; v_marks numeric; v_pos int;
begin
  select class_id, set_id into v_class, v_set from exams where id = p_exam;
  if v_class is null or not is_class_teacher(v_class) then raise exception 'Exam not found'; end if;
  if p_section is not null and not exists (select 1 from exam_sections where id = p_section and exam_id = p_exam) then
    raise exception 'Section not found';
  end if;
  if exists (select 1 from attempts where exam_id = p_exam) then
    raise exception 'Questions are locked because students have already started this exam';
  end if;
  -- Saved as the teacher, into the exam's institute
  perform set_config('app.institute', (select institute_id::text from classes where id = v_class), true);
  v_q := save_question(case when v_set is not null and coalesce(p->>'set_id', '') = '' then p || jsonb_build_object('set_id', v_set) else p end);
  v_marks := coalesce(p_marks,
    case when p->>'type' = 'creative'
         then (select sum((x->>'marks')::numeric) from jsonb_array_elements(p->'data'->'parts') x) end, 1);
  select coalesce(max(position), 0) + 1 into v_pos from exam_questions where exam_id = p_exam;
  insert into exam_questions (exam_id, question_id, position, marks, section_id) values (p_exam, v_q, v_pos, v_marks, p_section);
  return v_q;
end;
$$;
grant execute on function add_paper_question(uuid, uuid, jsonb, numeric) to authenticated;

-- Copying an exam keeps its subject, instructions, sections and folder
create or replace function duplicate_exam(
  p_exam uuid, p_class uuid, p_title text, p_starts timestamptz, p_ends timestamptz
) returns uuid
language plpgsql security invoker set search_path = public as $$
declare e exams; v_new uuid; s record; v_sec uuid;
begin
  select * into e from exams where id = p_exam;
  if e.id is null or not is_class_teacher(e.class_id) then raise exception 'Exam not found'; end if;
  if not is_class_teacher(p_class) then raise exception 'Choose one of your own classes'; end if;
  if length(trim(coalesce(p_title, ''))) = 0 then raise exception 'Give the copy a title'; end if;
  if p_ends <= p_starts then raise exception 'The closing time must be after the opening time'; end if;

  insert into exams (class_id, title, subject, instructions, set_id, duration_minutes, starts_at, ends_at, shuffle_questions, negative_mark,
                     mode, question_count, block_copy, lock_device, webcam, show_leaderboard, certificate_min_percent)
  values (p_class, trim(p_title), e.subject, e.instructions,
          case when (select institute_id from classes where id = p_class) = (select institute_id from classes where id = e.class_id) then e.set_id end,
          e.duration_minutes, p_starts, p_ends, e.shuffle_questions, e.negative_mark,
          e.mode, e.question_count, e.block_copy, e.lock_device, e.webcam, e.show_leaderboard, e.certificate_min_percent)
  returning id into v_new;

  insert into exam_questions (exam_id, question_id, position, marks)
  select v_new, question_id, position, marks from exam_questions where exam_id = p_exam;

  for s in select * from exam_sections where exam_id = p_exam order by position loop
    insert into exam_sections (exam_id, position, title, instructions, kind)
    values (v_new, s.position, s.title, s.instructions, s.kind) returning id into v_sec;
    update exam_questions set section_id = v_sec
    where exam_id = v_new and question_id in (select question_id from exam_questions where exam_id = p_exam and section_id = s.id);
  end loop;
  return v_new;
end;
$$;
