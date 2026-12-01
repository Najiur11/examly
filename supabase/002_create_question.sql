-- =====================================================================
-- Examly · 002 · create a question, its options and its answer key in one step
-- Run once in: Supabase Dashboard → SQL Editor → New query → Run
-- =====================================================================

create or replace function create_question(
  p_body       text,
  p_topic      text,
  p_difficulty int,
  p_options    text[],
  p_correct    int        -- 1-based index into p_options
) returns uuid
language plpgsql
security invoker            -- normal security rules (RLS) still apply
set search_path = public
as $$
declare
  v_question uuid;
  v_option   uuid;
  v_count    int := coalesce(array_length(p_options, 1), 0);
  i          int;
begin
  if my_role() is distinct from 'teacher' then
    raise exception 'Only teachers can create questions';
  end if;
  if length(trim(coalesce(p_body, ''))) = 0 then
    raise exception 'Write the question first';
  end if;
  if v_count < 2 or v_count > 6 then
    raise exception 'A question needs between 2 and 6 options';
  end if;
  if p_correct is null or p_correct < 1 or p_correct > v_count then
    raise exception 'Pick the correct option';
  end if;

  insert into questions (teacher_id, body, topic, difficulty)
  values (auth.uid(), trim(p_body), nullif(trim(coalesce(p_topic, '')), ''),
          case when p_difficulty between 1 and 5 then p_difficulty::smallint end)
  returning id into v_question;

  for i in 1..v_count loop
    insert into question_options (question_id, body, position)
    values (v_question, trim(p_options[i]), i)
    returning id into v_option;

    if i = p_correct then
      insert into answer_keys (question_id, correct_option_id)
      values (v_question, v_option);
    end if;
  end loop;

  return v_question;
end;
$$;

grant execute on function create_question(text, text, int, text[], int) to authenticated;
