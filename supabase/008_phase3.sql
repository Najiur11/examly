-- =====================================================================
-- Examly · 008 · Phase 3
--   • Publish results early (everyone submitted) and "End exam now"
--   • Coding questions (JavaScript / Python, checked with test cases)
--   • Exam options: block copy/paste, one device only, webcam snapshots,
--     leaderboard, certificate with QR code
--   • Audit log of marks and settings
--   • Notifications (in the app, browser, email) and class announcements
--   • Parent accounts linked to a student
--   • Google sign-in (choose account type once), admin portal, public API
-- Run once in: Supabase Dashboard → SQL Editor → New query → Run
-- Run it AFTER 007_roles.sql.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. PROFILES: email copy, account type chosen yet, parent link code
-- ---------------------------------------------------------------------
alter table profiles add column if not exists email text;
alter table profiles add column if not exists role_chosen boolean not null default true;
alter table profiles add column if not exists parent_code text unique;
alter table profiles add column if not exists email_opt_out boolean not null default false;
alter table profiles add column if not exists created_at timestamptz not null default now();

update profiles p set email = u.email from auth.users u where u.id = p.id and p.email is null;

create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_role text := new.raw_user_meta_data->>'role';
begin
  insert into profiles (id, full_name, role, email, role_chosen)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', ''),
    case when v_role in ('teacher', 'parent') then v_role::user_role else 'student'::user_role end,
    new.email,
    -- Google sign-ups don't say which type of account they want yet
    coalesce(v_role in ('teacher', 'student', 'parent'), false)
  );
  return new;
end;
$$;

-- Someone who signed in with Google picks teacher, student or parent once
create or replace function choose_role(p_role text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_role not in ('teacher', 'student', 'parent') then raise exception 'Choose teacher, student or parent'; end if;
  update profiles set role = p_role::user_role, role_chosen = true
  where id = auth.uid() and not role_chosen;
  if not found then raise exception 'Your account type is already set'; end if;
end;
$$;
grant execute on function choose_role(text) to authenticated;

grant update (full_name, email_opt_out) on profiles to authenticated;

create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'admin');
$$;
grant execute on function is_admin() to authenticated;


-- ---------------------------------------------------------------------
-- 2. EXAM OPTIONS
-- ---------------------------------------------------------------------
alter table exams add column if not exists block_copy boolean not null default false;
alter table exams add column if not exists lock_device boolean not null default false;
alter table exams add column if not exists webcam boolean not null default false;
alter table exams add column if not exists show_leaderboard boolean not null default false;
alter table exams add column if not exists certificate_min_percent int
  check (certificate_min_percent is null or certificate_min_percent between 0 and 100);

alter table attempts add column if not exists device_id text;
alter table attempts add column if not exists ip text;
alter table answers add column if not exists device_id text;

alter table attempt_events add column if not exists detail text check (char_length(detail) <= 300);
alter table attempt_events drop constraint if exists attempt_events_kind_check;
alter table attempt_events add constraint attempt_events_kind_check check (kind in (
  'tab_hidden', 'fullscreen_exit', 'copy_blocked', 'paste_blocked', 'camera_off', 'ip_change', 'other_device'));


-- ---------------------------------------------------------------------
-- 3. CODING QUESTIONS
--   data:   {"language": "javascript" | "python", "starter": "...",
--            "samples": [{"input": "...", "output": "..."}]}   (students see these)
--   answer: {"tests": [{"input": "...", "output": "..."}]}       (hidden tests)
--   The student's code runs in their own browser against the samples; the
--   teacher's browser runs it against every test when marking.
-- ---------------------------------------------------------------------
alter table questions drop constraint if exists questions_type_check;
alter table questions add constraint questions_type_check check (type in (
  'mcq_single', 'mcq_multi', 'true_false',
  'short_answer', 'essay', 'fill_blank', 'matching', 'ordering', 'file_upload', 'coding'));

-- Same as in 006, plus coding questions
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
                    'fill_blank', 'matching', 'ordering', 'file_upload', 'coding') then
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
      data = case when v_type in ('fill_blank', 'matching', 'ordering', 'coding') then coalesce(p->'data', '{}') else '{}' end
    where id = v_id and teacher_id = auth.uid();
    if not found then raise exception 'Question not found'; end if;
    delete from question_options where question_id = v_id;   -- answer_keys go with them
  else
    insert into questions (teacher_id, type, body, topic, difficulty, image_path, data)
    values (auth.uid(), v_type, v_body, nullif(trim(coalesce(p->>'topic', '')), ''),
            case when (p->>'difficulty')::int between 1 and 5 then (p->>'difficulty')::smallint end,
            nullif(p->>'image_path', ''),
            case when v_type in ('fill_blank', 'matching', 'ordering', 'coding') then coalesce(p->'data', '{}') else '{}' end)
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

-- Same as in 006, plus coding questions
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
-- 4. PUBLISH EARLY / END EXAM NOW
-- ---------------------------------------------------------------------
-- Everyone in the class has submitted and nobody is still writing
create or replace function exam_all_done(p_exam uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from enrollments en join exams e on e.class_id = en.class_id where e.id = p_exam)
     and not exists (select 1 from attempts a
                     where a.exam_id = p_exam and a.archived_at is null and a.submitted_at is null)
     and not exists (
       select 1 from enrollments en join exams e on e.class_id = en.class_id
       where e.id = p_exam
         and not exists (select 1 from attempts a
                         where a.exam_id = p_exam and a.student_id = en.student_id
                           and a.archived_at is null and a.submitted_at is not null));
$$;
grant execute on function exam_all_done(uuid) to authenticated;

create or replace function results_visible(p_exam uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select e.mode = 'practice'
        or ((now() >= exam_effective_end(e.id) or exam_all_done(e.id))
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
  if new.results_published and not coalesce(old.results_published, false)
     and now() < v_end and not exam_all_done(new.id) then
    raise exception 'Results can be published after the exam closes';
  end if;
  return new;
end;
$$;

-- Teacher: close the exam now; anyone still writing is submitted with what they saved
create or replace function end_exam_now(p_exam uuid) returns int
language plpgsql security definer set search_path = public as $$
declare e exams; r record; n int := 0; v_now timestamptz;
begin
  select * into e from exams where id = p_exam;
  if e.id is null or not is_class_teacher(e.class_id) then raise exception 'Exam not found'; end if;
  if now() < e.starts_at then raise exception 'This exam hasn''t started yet'; end if;
  v_now := greatest(now(), e.starts_at + interval '1 second');

  update exams set ends_at = v_now,
                   results_publish_at = case when results_publish_at is not null then greatest(results_publish_at, v_now) end
  where id = p_exam;
  update exam_overrides set closes_at = null where exam_id = p_exam;

  for r in select id from attempts where exam_id = p_exam and archived_at is null and submitted_at is null for update loop
    update attempts set submitted_at = now(), deadline = least(deadline, now()) where id = r.id;
    perform grade_attempt(r.id);
    n := n + 1;
  end loop;
  perform audit('exam_ended', p_exam, null, jsonb_build_object('submitted_for', n));
  return n;
end;
$$;
grant execute on function end_exam_now(uuid) to authenticated;


-- ---------------------------------------------------------------------
-- 5. AUDIT LOG
-- ---------------------------------------------------------------------
create table if not exists audit_log (
  id         bigint generated always as identity primary key,
  at         timestamptz not null default now(),
  actor_id   uuid default auth.uid(),
  exam_id    uuid,
  attempt_id uuid,
  action     text not null,
  details    jsonb
);
create index if not exists audit_log_exam_idx on audit_log (exam_id, at desc);
alter table audit_log enable row level security;
drop policy if exists "teacher reads own exam log" on audit_log;
create policy "teacher reads own exam log" on audit_log for select
  using (is_admin() or exists (select 1 from exams e where e.id = exam_id and is_class_teacher(e.class_id)));
grant select on audit_log to authenticated;

create or replace function audit(p_action text, p_exam uuid, p_attempt uuid, p_details jsonb) returns void
language sql security definer set search_path = public as $$
  insert into audit_log (exam_id, attempt_id, action, details, actor_id)
  values (coalesce(p_exam, (select exam_id from attempts where id = p_attempt)), p_attempt, p_action, p_details, auth.uid());
$$;
revoke execute on function audit(text, uuid, uuid, jsonb) from public, anon, authenticated;

create or replace function audit_answer_grades() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform audit(case tg_op when 'DELETE' then 'mark_removed' when 'INSERT' then 'mark_set' else 'mark_changed' end,
                null, coalesce(new.attempt_id, old.attempt_id),
                jsonb_build_object('question_id', coalesce(new.question_id, old.question_id),
                                   'old_points', case when tg_op <> 'INSERT' then old.points end,
                                   'new_points', case when tg_op <> 'DELETE' then new.points end,
                                   'comment', case when tg_op <> 'DELETE' then new.comment end));
  return null;
end;
$$;
drop trigger if exists answer_grades_audit on answer_grades;
create trigger answer_grades_audit after insert or update or delete on answer_grades
  for each row execute function audit_answer_grades();

create or replace function audit_exams() returns trigger
language plpgsql security definer set search_path = public as $$
declare d jsonb := '{}';
begin
  if new.results_published is distinct from old.results_published then
    d := d || jsonb_build_object('results_published', new.results_published); end if;
  if new.results_publish_at is distinct from old.results_publish_at then
    d := d || jsonb_build_object('results_publish_at', new.results_publish_at); end if;
  if new.ends_at is distinct from old.ends_at then
    d := d || jsonb_build_object('ends_at', jsonb_build_array(old.ends_at, new.ends_at)); end if;
  if new.starts_at is distinct from old.starts_at then
    d := d || jsonb_build_object('starts_at', jsonb_build_array(old.starts_at, new.starts_at)); end if;
  if d <> '{}' then perform audit('exam_changed', new.id, null, d); end if;
  return null;
end;
$$;
drop trigger if exists exams_audit on exams;
create trigger exams_audit after update on exams for each row execute function audit_exams();

create or replace function audit_attempts() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.deadline > old.deadline and old.submitted_at is null and new.submitted_at is null then
    perform audit('extra_time', new.exam_id, new.id,
                  jsonb_build_object('minutes', round(extract(epoch from new.deadline - old.deadline) / 60)));
  end if;
  if new.archived_at is not null and old.archived_at is null then
    perform audit('new_attempt_allowed', new.exam_id, new.id, null);
  end if;
  if old.device_id is not null and new.device_id is null then
    perform audit('device_unlocked', new.exam_id, new.id, null);
  end if;
  return null;
end;
$$;
drop trigger if exists attempts_audit on attempts;
create trigger attempts_audit after update on attempts for each row execute function audit_attempts();

create or replace function audit_overrides() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform audit(case when tg_op = 'DELETE' then 'override_removed' else 'override_set' end,
                coalesce(new.exam_id, old.exam_id), null,
                jsonb_build_object('student_id', coalesce(new.student_id, old.student_id),
                                   'extra_minutes', case when tg_op <> 'DELETE' then new.extra_minutes end,
                                   'closes_at', case when tg_op <> 'DELETE' then new.closes_at end));
  return null;
end;
$$;
drop trigger if exists exam_overrides_audit on exam_overrides;
create trigger exam_overrides_audit after insert or update or delete on exam_overrides
  for each row execute function audit_overrides();


-- ---------------------------------------------------------------------
-- 6. DEVICE LOCK, IP AND START
-- ---------------------------------------------------------------------
drop function if exists start_attempt(uuid);
create or replace function start_attempt(p_exam uuid, p_device text default null, p_ip text default null) returns attempts
language plpgsql security definer set search_path = public as $$
declare e exams; a attempts; o exam_overrides; v_closes timestamptz; v_set uuid[];
begin
  select * into e from exams where id = p_exam;
  if e.id is null or not is_class_student(e.class_id) then
    raise exception 'Exam not found';
  end if;

  select * into a from attempts where exam_id = p_exam and student_id = auth.uid() and archived_at is null;
  if a.id is not null then
    -- Resuming: one device only, and note a changed network
    if e.lock_device and a.submitted_at is null and a.device_id is not null and a.device_id is distinct from p_device then
      insert into attempt_events (attempt_id, kind) values (a.id, 'other_device');
      raise exception 'This exam was started on another device. Ask your teacher to unlock it';
    end if;
    if a.submitted_at is null and a.device_id is null and p_device is not null then
      update attempts set device_id = p_device where id = a.id returning * into a;
    end if;
    if a.submitted_at is null and p_ip is not null and a.ip is distinct from p_ip then
      insert into attempt_events (attempt_id, kind, detail) values (a.id, 'ip_change', left(coalesce(a.ip, '?') || ' → ' || p_ip, 300));
      update attempts set ip = p_ip where id = a.id returning * into a;
    end if;
    return a;
  end if;

  select * into o from exam_overrides where exam_id = p_exam and student_id = auth.uid();
  v_closes := greatest(e.ends_at, coalesce(o.closes_at, e.ends_at));

  if now() < e.starts_at then raise exception 'Exam has not started yet'; end if;
  if now() >= v_closes  then raise exception 'Exam has ended'; end if;
  -- Once results are out nobody new can start (they could have seen the answers)
  if e.mode <> 'practice' and results_visible(p_exam) then raise exception 'Exam has ended'; end if;
  if not exists (select 1 from exam_questions where exam_id = p_exam) then
    raise exception 'This exam has no questions yet';
  end if;

  if e.mode = 'adaptive' then
    v_set := array[pick_adaptive(p_exam, '{}', 3)];
  elsif e.question_count is not null then
    v_set := array(select question_id from exam_questions where exam_id = p_exam order by random() limit e.question_count);
  end if;

  insert into attempts (exam_id, student_id, deadline, question_ids, device_id, ip)
  values (p_exam, auth.uid(),
          least(now() + make_interval(mins => e.duration_minutes + coalesce(o.extra_minutes, 0)), v_closes),
          v_set, left(p_device, 100), left(p_ip, 100))
  returning * into a;
  return a;
end;
$$;
grant execute on function start_attempt(uuid, text, text) to authenticated;

-- Teacher lets a student continue on a different device
create or replace function unlock_attempt_device(p_attempt uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update attempts a set device_id = null
  from exams e where a.id = p_attempt and e.id = a.exam_id and is_class_teacher(e.class_id);
  if not found then raise exception 'Attempt not found'; end if;
end;
$$;
grant execute on function unlock_attempt_device(uuid) to authenticated;

-- Answers must come from the device the exam was started on (when the exam asks for it)
create or replace function check_answer_device() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_lock boolean; v_dev text;
begin
  select e.lock_device, a.device_id into v_lock, v_dev
  from attempts a join exams e on e.id = a.exam_id where a.id = new.attempt_id;
  -- The app always sends the device id; a different one means a second device
  if v_lock and v_dev is not null and new.device_id is not null and new.device_id <> v_dev then
    raise exception 'This exam is open on another device';
  end if;
  return new;
end;
$$;
drop trigger if exists answers_device_check on answers;
create trigger answers_device_check before insert or update on answers
  for each row execute function check_answer_device();


-- ---------------------------------------------------------------------
-- 7. NOTIFICATIONS AND ANNOUNCEMENTS
-- ---------------------------------------------------------------------
create table if not exists notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references profiles(id) on delete cascade,
  kind       text not null,
  title      text not null,
  body       text,
  link       text,
  dedupe_key text unique,
  created_at timestamptz not null default now(),
  read_at    timestamptz
);
create index if not exists notifications_user_idx on notifications (user_id, created_at desc);
alter table notifications enable row level security;
drop policy if exists "own notifications" on notifications;
create policy "own notifications" on notifications for select using (user_id = auth.uid());
drop policy if exists "mark own notifications read" on notifications;
create policy "mark own notifications read" on notifications for update using (user_id = auth.uid());
grant select on notifications to authenticated;
grant update (read_at) on notifications to authenticated;

create or replace function notify(p_user uuid, p_kind text, p_title text, p_body text, p_link text, p_key text) returns void
language sql security definer set search_path = public as $$
  insert into notifications (user_id, kind, title, body, link, dedupe_key)
  values (p_user, p_kind, left(p_title, 200), left(p_body, 500), p_link, p_key)
  on conflict (dedupe_key) do nothing;
$$;
revoke execute on function notify(uuid, text, text, text, text, text) from public, anon, authenticated;

create table if not exists announcements (
  id         uuid primary key default gen_random_uuid(),
  class_id   uuid not null references classes(id) on delete cascade,
  author_id  uuid not null default auth.uid() references profiles(id) on delete cascade,
  title      text not null check (char_length(title) between 1 and 200),
  body       text not null default '' check (char_length(body) <= 5000),
  created_at timestamptz not null default now()
);
create index if not exists announcements_class_idx on announcements (class_id, created_at desc);
alter table announcements enable row level security;
drop policy if exists "teacher manages announcements" on announcements;
create policy "teacher manages announcements" on announcements for all
  using (is_class_teacher(class_id)) with check (is_class_teacher(class_id) and author_id = auth.uid());
drop policy if exists "students read announcements" on announcements;
create policy "students read announcements" on announcements for select using (is_class_student(class_id));
grant select, insert, update, delete on announcements to authenticated;

-- Events that create notifications right away
create or replace function notify_on_exam() returns trigger
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  if tg_op = 'INSERT' then
    for r in select student_id from enrollments where class_id = new.class_id loop
      perform notify(r.student_id, 'exam_new', 'New exam: ' || new.title,
                     'Opens ' || to_char(new.starts_at at time zone 'Asia/Dhaka', 'DD Mon, HH12:MI AM'),
                     '/exam/' || new.id, 'exam_new:' || new.id || ':' || r.student_id);
    end loop;
  elsif new.results_published and not old.results_published then
    for r in select distinct student_id from attempts where exam_id = new.id and submitted_at is not null and archived_at is null loop
      perform notify(r.student_id, 'results', 'Results are out: ' || new.title, null,
                     '/exam/' || new.id, 'results:' || new.id || ':' || r.student_id);
    end loop;
  end if;
  return null;
end;
$$;
drop trigger if exists exams_notify on exams;
create trigger exams_notify after insert or update of results_published on exams
  for each row execute function notify_on_exam();

create or replace function notify_on_announcement() returns trigger
language plpgsql security definer set search_path = public as $$
declare r record; v_class text;
begin
  select name into v_class from classes where id = new.class_id;
  for r in select student_id from enrollments where class_id = new.class_id loop
    perform notify(r.student_id, 'announcement', v_class || ': ' || new.title, left(new.body, 200),
                   '/student/classes/' || new.class_id, 'ann:' || new.id || ':' || r.student_id);
  end loop;
  return null;
end;
$$;
drop trigger if exists announcements_notify on announcements;
create trigger announcements_notify after insert on announcements
  for each row execute function notify_on_announcement();

create or replace function notify_on_review_request() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_teacher uuid; v_student uuid; v_exam uuid; v_title text; v_name text;
begin
  select c.teacher_id, a.student_id, e.id, e.title, p.full_name into v_teacher, v_student, v_exam, v_title, v_name
  from attempts a join exams e on e.id = a.exam_id join classes c on c.id = e.class_id
  join profiles p on p.id = a.student_id
  where a.id = new.attempt_id;
  if tg_op = 'INSERT' then
    perform notify(v_teacher, 'review_request', coalesce(nullif(v_name, ''), 'A student') || ' asked for a review',
                   v_title || ': ' || left(new.message, 150),
                   '/teacher/exams/' || v_exam || '/attempts/' || new.attempt_id, 'rr:' || new.id);
  elsif new.status <> 'open' and old.status = 'open' then
    perform notify(v_student, 'review_reply',
                   'Your review request was ' || case when new.status = 'accepted' then 'accepted' else 'declined' end,
                   v_title || coalesce(': ' || left(new.reply, 150), ''),
                   '/exam/' || v_exam, 'rr_reply:' || new.id);
  end if;
  return null;
end;
$$;
drop trigger if exists review_requests_notify on review_requests;
create trigger review_requests_notify after insert or update of status on review_requests
  for each row execute function notify_on_review_request();

-- Things that become due over time, created when the user opens the app:
-- exam reminders (opening within 24 hours or open now) and scheduled results
create or replace function notify_due() returns int
language plpgsql security definer set search_path = public as $$
declare r record; n int := 0;
begin
  for r in
    select e.id, e.title, e.starts_at from exams e join enrollments en on en.class_id = e.class_id
    where en.student_id = auth.uid()
      and e.starts_at < now() + interval '24 hours' and now() < e.ends_at
      and not exists (select 1 from attempts a where a.exam_id = e.id and a.student_id = auth.uid())
  loop
    perform notify(auth.uid(), 'reminder',
                   case when r.starts_at <= now() then 'Open now: ' else 'Coming up: ' end || r.title,
                   'Starts ' || to_char(r.starts_at at time zone 'Asia/Dhaka', 'DD Mon, HH12:MI AM'),
                   '/exam/' || r.id, 'remind:' || r.id || ':' || auth.uid());
    n := n + 1;
  end loop;
  for r in
    select distinct e.id, e.title from exams e join attempts a on a.exam_id = e.id
    where a.student_id = auth.uid() and a.submitted_at is not null and a.archived_at is null
      and e.mode <> 'practice' and results_visible(e.id)
  loop
    perform notify(auth.uid(), 'results', 'Results are out: ' || r.title, null,
                   '/exam/' || r.id, 'results:' || r.id || ':' || auth.uid());
  end loop;
  return n;
end;
$$;
grant execute on function notify_due() to authenticated;

-- Emails for the app to send (only students who haven't turned email off)
create or replace function class_student_emails(p_class uuid) returns table (email text, full_name text)
language sql stable security definer set search_path = public as $$
  select p.email, p.full_name from enrollments en join profiles p on p.id = en.student_id
  where en.class_id = p_class and is_class_teacher(p_class) and p.email is not null and not p.email_opt_out;
$$;
grant execute on function class_student_emails(uuid) to authenticated;

create or replace function exam_result_emails(p_exam uuid) returns table (email text, full_name text)
language sql stable security definer set search_path = public as $$
  select distinct p.email, p.full_name from attempts a join exams e on e.id = a.exam_id join profiles p on p.id = a.student_id
  where a.exam_id = p_exam and a.submitted_at is not null and a.archived_at is null
    and is_class_teacher(e.class_id) and p.email is not null and not p.email_opt_out;
$$;
grant execute on function exam_result_emails(uuid) to authenticated;


-- ---------------------------------------------------------------------
-- 8. PARENTS
-- ---------------------------------------------------------------------
create table if not exists parent_links (
  parent_id  uuid not null references profiles(id) on delete cascade,
  student_id uuid not null references profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (parent_id, student_id)
);
alter table parent_links enable row level security;
drop policy if exists "see own parent links" on parent_links;
create policy "see own parent links" on parent_links for select using (parent_id = auth.uid() or student_id = auth.uid());
drop policy if exists "student removes a parent" on parent_links;
create policy "student removes a parent" on parent_links for delete using (student_id = auth.uid() or parent_id = auth.uid());
grant select, delete on parent_links to authenticated;

-- Parents can see their linked children's names
drop policy if exists "parent sees children" on profiles;
create policy "parent sees children" on profiles for select
  using (exists (select 1 from parent_links pl where pl.student_id = profiles.id and pl.parent_id = auth.uid()));
-- Students can see the names of parents linked to them
drop policy if exists "student sees own parents" on profiles;
create policy "student sees own parents" on profiles for select
  using (exists (select 1 from parent_links pl where pl.parent_id = profiles.id and pl.student_id = auth.uid()));

-- Student: get (or create) the code a parent types in
create or replace function my_parent_code() returns text
language plpgsql security definer set search_path = public as $$
declare v text;
begin
  if my_role() is distinct from 'student' then raise exception 'Only students have a parent code'; end if;
  select parent_code into v from profiles where id = auth.uid();
  if v is null then
    loop
      v := upper(substr(md5(gen_random_uuid()::text), 1, 8));
      exit when length(v) = 8 and not exists (select 1 from profiles where parent_code = v);
    end loop;
    update profiles set parent_code = v where id = auth.uid();
  end if;
  return v;
end;
$$;
grant execute on function my_parent_code() to authenticated;

create or replace function link_child(p_code text) returns text
language plpgsql security definer set search_path = public as $$
declare v_student uuid; v_name text;
begin
  if my_role() is distinct from 'parent' then raise exception 'Only parent accounts can add a child'; end if;
  select id, full_name into v_student, v_name from profiles where parent_code = upper(trim(p_code)) and role = 'student';
  if v_student is null then raise exception 'No student with that code'; end if;
  insert into parent_links (parent_id, student_id) values (auth.uid(), v_student) on conflict do nothing;
  return v_name;
end;
$$;
grant execute on function link_child(text) to authenticated;

-- Everything a parent sees about one child (only results the child can see)
create or replace function parent_child_report(p_student uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  if not exists (select 1 from parent_links where parent_id = auth.uid() and student_id = p_student) then
    raise exception 'Not linked to this student';
  end if;
  select jsonb_build_object(
    'name', (select full_name from profiles where id = p_student),
    'classes', coalesce((select jsonb_agg(jsonb_build_object('name', c.name, 'teacher', tp.full_name) order by c.name)
                         from enrollments en join classes c on c.id = en.class_id join profiles tp on tp.id = c.teacher_id
                         where en.student_id = p_student), '[]'),
    'exams', coalesce((select jsonb_agg(x order by x->>'starts_at' desc) from (
        select jsonb_build_object(
          'id', e.id, 'title', e.title, 'class', c.name, 'starts_at', e.starts_at, 'ends_at', e.ends_at,
          'attempted', a.id is not null, 'submitted_at', a.submitted_at,
          'score', case when results_visible(e.id) then r.score end,
          'max_score', case when results_visible(e.id) then r.max_score end,
          'pending', case when results_visible(e.id) then r.pending_count end) as x
        from exams e join classes c on c.id = e.class_id join enrollments en on en.class_id = c.id and en.student_id = p_student
        left join attempts a on a.exam_id = e.id and a.student_id = p_student and a.archived_at is null
        left join results r on r.attempt_id = a.id) s), '[]'),
    'topics', coalesce((select jsonb_agg(t) from (
        select jsonb_build_object('topic', coalesce(q.topic, 'No topic'), 'earned', sum(greatest(qr.points, 0)),
                                  'possible', sum(qr.max_points), 'answered', count(*)) as t
        from question_results qr join attempts a on a.id = qr.attempt_id join questions q on q.id = qr.question_id
        where a.student_id = p_student and qr.outcome <> 'pending' and results_visible(a.exam_id)
        group by coalesce(q.topic, 'No topic')) s), '[]')
  ) into v;
  return v;
end;
$$;
grant execute on function parent_child_report(uuid) to authenticated;


-- ---------------------------------------------------------------------
-- 9. LEADERBOARD AND CERTIFICATES
-- ---------------------------------------------------------------------
-- Top 10 of an exam (only if the teacher turned it on and results are out)
create or replace function exam_leaderboard(p_exam uuid)
returns table (rank int, name text, score numeric, max_score numeric, is_me boolean)
language sql stable security definer set search_path = public as $$
  with ranked as (
    select rank() over (order by r.score desc, a.submitted_at - a.started_at) ::int as rank,
           p.full_name as name, r.score, r.max_score, a.student_id = auth.uid() as is_me
    from attempts a join results r on r.attempt_id = a.id join profiles p on p.id = a.student_id
    where a.exam_id = p_exam and a.submitted_at is not null and a.archived_at is null
  )
  select * from ranked
  where exists (select 1 from exams e where e.id = p_exam and e.show_leaderboard and results_visible(e.id)
                  and (is_class_student(e.class_id) or is_class_teacher(e.class_id)))
    and (rank <= 10 or is_me)
  order by rank;
$$;
grant execute on function exam_leaderboard(uuid) to authenticated;

create table if not exists certificates (
  code       text primary key,
  attempt_id uuid not null unique references attempts(id) on delete cascade,
  issued_at  timestamptz not null default now()
);
alter table certificates enable row level security;
drop policy if exists "own certificates" on certificates;
create policy "own certificates" on certificates for select
  using (exists (select 1 from attempts a where a.id = attempt_id and a.student_id = auth.uid()));
grant select on certificates to authenticated;

-- Student: get the certificate for a passed exam (created the first time)
create or replace function issue_certificate(p_attempt uuid) returns text
language plpgsql security definer set search_path = public as $$
declare a attempts; e exams; r results; v text;
begin
  select * into a from attempts where id = p_attempt and student_id = auth.uid();
  select * into e from exams where id = a.exam_id;
  select * into r from results where attempt_id = p_attempt;
  if a.id is null or e.certificate_min_percent is null then raise exception 'No certificate for this exam'; end if;
  if not results_visible(e.id) or r.attempt_id is null then raise exception 'Results are not out yet'; end if;
  if r.pending_count > 0 then raise exception 'Some answers are still being marked'; end if;
  if r.max_score <= 0 or r.score * 100 < e.certificate_min_percent * r.max_score then
    raise exception 'A certificate needs at least % percent', e.certificate_min_percent;
  end if;
  select code into v from certificates where attempt_id = p_attempt;
  if v is null then
    v := upper(substr(md5(gen_random_uuid()::text), 1, 12));
    insert into certificates (code, attempt_id) values (v, p_attempt);
  end if;
  return v;
end;
$$;
grant execute on function issue_certificate(uuid) to authenticated;

-- Anyone with the code (from the QR) can check a certificate is real
create or replace function verify_certificate(p_code text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'code', c.code, 'student', sp.full_name, 'exam', e.title, 'class', cl.name, 'teacher', tp.full_name,
    'score', r.score, 'max_score', r.max_score, 'issued_at', c.issued_at, 'submitted_at', a.submitted_at)
  from certificates c join attempts a on a.id = c.attempt_id join exams e on e.id = a.exam_id
  join classes cl on cl.id = e.class_id join profiles sp on sp.id = a.student_id
  join profiles tp on tp.id = cl.teacher_id join results r on r.attempt_id = a.id
  where c.code = upper(trim(p_code));
$$;
grant execute on function verify_certificate(text) to anon, authenticated;


-- ---------------------------------------------------------------------
-- 10. ADMIN PORTAL (make someone admin by hand:
--     update profiles set role = 'admin' where email = 'you@example.com';)
-- ---------------------------------------------------------------------
create or replace function admin_overview() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Admins only'; end if;
  return jsonb_build_object(
    'teachers', (select count(*) from profiles where role = 'teacher'),
    'students', (select count(*) from profiles where role = 'student'),
    'parents',  (select count(*) from profiles where role = 'parent'),
    'classes',  (select count(*) from classes),
    'exams',    (select count(*) from exams),
    'questions',(select count(*) from questions),
    'attempts', (select count(*) from attempts where submitted_at is not null),
    'attempts_7d', (select count(*) from attempts where started_at > now() - interval '7 days'),
    'avg_percent', (select round(avg(case when max_score > 0 then greatest(score, 0) * 100 / max_score end)) from results));
end;
$$;
grant execute on function admin_overview() to authenticated;

create or replace function admin_users(p_search text default null)
returns table (id uuid, full_name text, email text, role text, created_at timestamptz,
               classes bigint, exams bigint, attempts bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Admins only'; end if;
  return query
  select p.id, p.full_name, p.email, p.role::text, p.created_at,
         (select count(*) from classes c where c.teacher_id = p.id) +
         (select count(*) from enrollments en where en.student_id = p.id),
         (select count(*) from exams e join classes c on c.id = e.class_id where c.teacher_id = p.id),
         (select count(*) from attempts a where a.student_id = p.id)
  from profiles p
  where p_search is null or p.full_name ilike '%' || p_search || '%' or p.email ilike '%' || p_search || '%'
  order by p.created_at desc
  limit 500;
end;
$$;
grant execute on function admin_users(text) to authenticated;

create or replace function admin_set_role(p_user uuid, p_role text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Admins only'; end if;
  if p_user = auth.uid() then raise exception 'You can''t change your own account type'; end if;
  if p_role not in ('teacher', 'student', 'parent', 'admin') then raise exception 'Unknown account type'; end if;
  update profiles set role = p_role::user_role, role_chosen = true where id = p_user;
  insert into audit_log (action, details) values ('role_changed', jsonb_build_object('user_id', p_user, 'role', p_role));
end;
$$;
grant execute on function admin_set_role(uuid, text) to authenticated;

create or replace function admin_classes()
returns table (id uuid, name text, teacher text, students bigint, exams bigint, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Admins only'; end if;
  return query
  select c.id, c.name, p.full_name, (select count(*) from enrollments en where en.class_id = c.id),
         (select count(*) from exams e where e.class_id = c.id), c.created_at
  from classes c join profiles p on p.id = c.teacher_id
  order by c.created_at desc limit 500;
end;
$$;
grant execute on function admin_classes() to authenticated;


-- ---------------------------------------------------------------------
-- 11. PUBLIC API KEYS (teachers)
--     The app stores only a SHA-256 hash of each key.
-- ---------------------------------------------------------------------
create table if not exists api_keys (
  id           uuid primary key default gen_random_uuid(),
  teacher_id   uuid not null default auth.uid() references profiles(id) on delete cascade,
  name         text not null check (char_length(name) between 1 and 80),
  key_hash     text not null unique,
  prefix       text not null,
  created_at   timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at   timestamptz
);
alter table api_keys enable row level security;
drop policy if exists "teacher manages own keys" on api_keys;
create policy "teacher manages own keys" on api_keys for all
  using (teacher_id = auth.uid()) with check (teacher_id = auth.uid() and my_role() = 'teacher');
grant select, insert, delete on api_keys to authenticated;
grant update (revoked_at) on api_keys to authenticated;

-- Which teacher a key belongs to (null if unknown or revoked)
create or replace function api_teacher(p_hash text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  update api_keys set last_used_at = now()
  where key_hash = p_hash and revoked_at is null
  returning teacher_id into v;
  return v;
end;
$$;
revoke execute on function api_teacher(text) from public, authenticated;

create or replace function api_call(p_hash text, p_action text, p_args jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public as $$
declare t uuid; v jsonb; v_id uuid;
begin
  t := api_teacher(p_hash);
  if t is null then raise exception 'Invalid API key'; end if;

  if p_action = 'classes' then
    select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'description', c.description,
             'join_code', c.join_code, 'students', (select count(*) from enrollments en where en.class_id = c.id),
             'created_at', c.created_at) order by c.created_at), '[]')
    into v from classes c where c.teacher_id = t;

  elsif p_action = 'students' then
    select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.full_name, 'joined_at', en.joined_at)), '[]')
    into v from enrollments en join classes c on c.id = en.class_id join profiles p on p.id = en.student_id
    where c.teacher_id = t and c.id = (p_args->>'class_id')::uuid;

  elsif p_action = 'exams' then
    select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'title', e.title, 'class_id', e.class_id,
             'starts_at', e.starts_at, 'ends_at', e.ends_at, 'duration_minutes', e.duration_minutes,
             'mode', e.mode, 'questions', (select count(*) from exam_questions eq where eq.exam_id = e.id),
             'results_published', e.results_published) order by e.starts_at), '[]')
    into v from exams e join classes c on c.id = e.class_id where c.teacher_id = t;

  elsif p_action = 'results' then
    select coalesce(jsonb_agg(jsonb_build_object('attempt_id', a.id, 'student_id', a.student_id, 'student', p.full_name,
             'started_at', a.started_at, 'submitted_at', a.submitted_at,
             'score', r.score, 'max_score', r.max_score, 'pending', r.pending_count) order by p.full_name), '[]')
    into v from attempts a join exams e on e.id = a.exam_id join classes c on c.id = e.class_id
    join profiles p on p.id = a.student_id left join results r on r.attempt_id = a.id
    where c.teacher_id = t and e.id = (p_args->>'exam_id')::uuid and a.archived_at is null;

  elsif p_action = 'questions' then
    select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'type', q.type, 'body', q.body, 'topic', q.topic,
             'difficulty', q.difficulty, 'options', (select jsonb_agg(o.body order by o.position)
                                                     from question_options o where o.question_id = q.id),
             'created_at', q.created_at) order by q.created_at), '[]')
    into v from questions q where q.teacher_id = t;

  elsif p_action = 'create_question' then
    -- Act as the key's teacher for this call only
    perform set_config('request.jwt.claim.sub', t::text, true);
    v_id := save_question(p_args);
    v := jsonb_build_object('id', v_id);

  else
    raise exception 'Unknown action';
  end if;
  return v;
end;
$$;
revoke execute on function api_call(text, text, jsonb) from public, authenticated;
grant execute on function api_call(text, text, jsonb) to anon;


-- ---------------------------------------------------------------------
-- 12. STORAGE: webcam snapshots (private)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('proctor-snapshots', 'proctor-snapshots', false, 524288, array['image/jpeg', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists "students upload snapshots" on storage.objects;
create policy "students upload snapshots" on storage.objects for insert to authenticated
  with check (bucket_id = 'proctor-snapshots' and exists (
    select 1 from public.attempts a join public.exams e on e.id = a.exam_id
    where a.id::text = (storage.foldername(name))[1] and a.student_id = auth.uid()
      and e.webcam and a.submitted_at is null and now() < a.deadline));
drop policy if exists "teachers read snapshots" on storage.objects;
create policy "teachers read snapshots" on storage.objects for select to authenticated
  using (bucket_id = 'proctor-snapshots' and exists (
    select 1 from public.attempts a join public.exams e on e.id = a.exam_id
    where a.id::text = (storage.foldername(name))[1] and public.is_class_teacher(e.class_id)));


-- ---------------------------------------------------------------------
-- 13. DUPLICATE: copy the new options too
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

  insert into exams (class_id, title, duration_minutes, starts_at, ends_at, shuffle_questions, negative_mark,
                     mode, question_count, block_copy, lock_device, webcam, show_leaderboard, certificate_min_percent)
  values (p_class, trim(p_title), e.duration_minutes, p_starts, p_ends, e.shuffle_questions, e.negative_mark,
          e.mode, e.question_count, e.block_copy, e.lock_device, e.webcam, e.show_leaderboard, e.certificate_min_percent)
  returning id into v_new;

  insert into exam_questions (exam_id, question_id, position, marks)
  select v_new, question_id, position, marks from exam_questions where exam_id = p_exam;
  return v_new;
end;
$$;
