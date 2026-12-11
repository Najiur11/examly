-- =====================================================================
-- Examly — Phases 6 & 7: rich text and AI (Gemini)
-- Run AFTER 010_papers.sql. Safe to run more than once.
--
-- * Formatted text (bold, colours, tables, pictures …) for questions, sections and
--   the paper header. Stored as cleaned HTML next to the plain text, which stays
--   for search, previews and marking.
-- * Gemini keys for the AI features. Only the server (service role key) can read them;
--   the Super admin manages them on /admin/ai.
-- =====================================================================

alter table questions     add column if not exists body_html text check (char_length(body_html) <= 200000);
alter table exam_sections add column if not exists instructions_html text check (char_length(instructions_html) <= 100000);
alter table exams         add column if not exists instructions_html text check (char_length(instructions_html) <= 100000);

-- Same as in 010, plus formatted text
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
      set_id = coalesce(v_set, set_id),
      body_html = nullif(p->>'body_html', '')
    where id = v_id and teacher_id = auth.uid();
    if not found then raise exception 'Question not found'; end if;
    delete from question_options where question_id = v_id;   -- answer_keys go with them
  else
    insert into questions (teacher_id, type, body, topic, difficulty, image_path, data, set_id, body_html)
    values (auth.uid(), v_type, v_body, nullif(trim(coalesce(p->>'topic', '')), ''),
            case when (p->>'difficulty')::int between 1 and 5 then (p->>'difficulty')::smallint end,
            nullif(p->>'image_path', ''),
            case when v_type in ('fill_blank', 'matching', 'ordering', 'coding', 'creative') then coalesce(p->'data', '{}') else '{}' end,
            v_set, nullif(p->>'body_html', ''))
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



-- The review shows formatted text too (the return type changes, so drop first)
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
  graded              boolean,
  body_html           text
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
         qr.points, qr.outcome, g.comment, g.rubric_scores, g.attempt_id is not null, q.body_html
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
-- AI KEYS (no policies: only the service role can read or change them)
-- ---------------------------------------------------------------------
create table if not exists ai_keys (
  id            uuid primary key default gen_random_uuid(),
  label         text not null default 'Gemini key' check (char_length(label) <= 80),
  api_key       text not null check (char_length(api_key) between 10 and 300),
  position      int not null default 0,
  active        boolean not null default true,
  uses          int not null default 0,
  last_used_at  timestamptz,
  last_error    text,
  last_error_at timestamptz,
  created_at    timestamptz not null default now()
);
alter table ai_keys enable row level security;
revoke all on ai_keys from anon, authenticated;

create table if not exists ai_settings (
  id    boolean primary key default true check (id),
  model text not null default 'gemini-flash-latest' check (char_length(model) between 3 and 100)
);
insert into ai_settings (id) values (true) on conflict do nothing;
alter table ai_settings enable row level security;
revoke all on ai_settings from anon, authenticated;
