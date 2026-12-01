-- =====================================================================
-- Examly · MVP database schema (Supabase / PostgreSQL)
-- Run once in: Supabase Dashboard → SQL Editor → New query → Run
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- 1. TYPES
-- ---------------------------------------------------------------------
create type user_role as enum ('teacher', 'student');

-- ---------------------------------------------------------------------
-- 2. TABLES
-- ---------------------------------------------------------------------

-- One row per signed-up user (linked to Supabase Auth)
create table profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  full_name   text not null default '',
  role        user_role not null,
  created_at  timestamptz not null default now()
);

-- A teacher's class; students join with join_code
create table classes (
  id          uuid primary key default gen_random_uuid(),
  teacher_id  uuid not null references profiles(id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 120),
  description text,
  join_code   text not null unique
              default upper(substr(encode(gen_random_bytes(6), 'hex'), 1, 6)),
  created_at  timestamptz not null default now()
);

-- Which student is in which class
create table enrollments (
  class_id    uuid not null references classes(id) on delete cascade,
  student_id  uuid not null references profiles(id) on delete cascade,
  joined_at   timestamptz not null default now(),
  primary key (class_id, student_id)
);

-- Question bank (owned by a teacher, reusable across exams)
create table questions (
  id          uuid primary key default gen_random_uuid(),
  teacher_id  uuid not null references profiles(id) on delete cascade,
  type        text not null default 'mcq_single'
              check (type in ('mcq_single')),          -- more types later
  body        text not null,
  topic       text,
  difficulty  smallint check (difficulty between 1 and 5),
  created_at  timestamptz not null default now()
);

-- Answer options for a question (NO correct flag here: students can read this table)
create table question_options (
  id          uuid primary key default gen_random_uuid(),
  question_id uuid not null references questions(id) on delete cascade,
  body        text not null,
  position    smallint not null default 0,
  unique (id, question_id)
);

-- The correct answer lives in its own table that students can never read
create table answer_keys (
  question_id       uuid primary key references questions(id) on delete cascade,
  correct_option_id uuid not null,
  foreign key (correct_option_id, question_id)
    references question_options(id, question_id) on delete cascade
);

-- An exam belongs to a class
create table exams (
  id                 uuid primary key default gen_random_uuid(),
  class_id           uuid not null references classes(id) on delete cascade,
  title              text not null check (char_length(title) between 1 and 200),
  duration_minutes   int  not null check (duration_minutes between 1 and 600),
  starts_at          timestamptz not null,
  ends_at            timestamptz not null,
  shuffle_questions  boolean not null default true,
  negative_mark      numeric(5,2) not null default 0 check (negative_mark >= 0),
  results_published  boolean not null default false,
  created_at         timestamptz not null default now(),
  check (ends_at > starts_at)
);

-- Which questions are in which exam, in what order, worth how much
create table exam_questions (
  exam_id     uuid not null references exams(id) on delete cascade,
  question_id uuid not null references questions(id) on delete restrict,
  position    int  not null default 0,
  marks       numeric(5,2) not null default 1 check (marks > 0),
  primary key (exam_id, question_id)
);

-- One attempt per student per exam
create table attempts (
  id            uuid primary key default gen_random_uuid(),
  exam_id       uuid not null references exams(id) on delete cascade,
  student_id    uuid not null references profiles(id) on delete cascade,
  started_at    timestamptz not null default now(),
  deadline      timestamptz not null,
  submitted_at  timestamptz,
  unique (exam_id, student_id)
);

-- A student's chosen option for each question (auto-saved on every click)
create table answers (
  attempt_id          uuid not null references attempts(id) on delete cascade,
  question_id         uuid not null references questions(id) on delete cascade,
  selected_option_id  uuid,
  updated_at          timestamptz not null default now(),
  primary key (attempt_id, question_id),
  foreign key (selected_option_id, question_id)
    references question_options(id, question_id)
);

-- Score is kept apart so students only see it once results are published
create table results (
  attempt_id  uuid primary key references attempts(id) on delete cascade,
  score       numeric(7,2) not null,
  max_score   numeric(7,2) not null,
  graded_at   timestamptz not null default now()
);

create index on classes (teacher_id);
create index on enrollments (student_id);
create index on questions (teacher_id);
create index on question_options (question_id);
create index on exams (class_id);
create index on attempts (student_id);

-- ---------------------------------------------------------------------
-- 3. HELPER FUNCTIONS (used inside security rules)
-- ---------------------------------------------------------------------
create or replace function my_role() returns user_role
language sql stable security definer set search_path = public as $$
  select role from profiles where id = auth.uid();
$$;

create or replace function is_class_teacher(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from classes where id = cid and teacher_id = auth.uid());
$$;

create or replace function is_class_student(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from enrollments where class_id = cid and student_id = auth.uid());
$$;

-- Can the current student see this question? (enrolled + exam has started)
create or replace function student_can_see_question(qid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from exam_questions eq
    join exams e on e.id = eq.exam_id
    join enrollments en on en.class_id = e.class_id
    where eq.question_id = qid
      and en.student_id = auth.uid()
      and now() >= e.starts_at
  );
$$;

-- ---------------------------------------------------------------------
-- 4. AUTO-CREATE A PROFILE ON SIGN-UP
--    Front-end sends: supabase.auth.signUp({ email, password,
--      options: { data: { full_name: 'Rahim', role: 'teacher' } } })
-- ---------------------------------------------------------------------
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, full_name, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    case when new.raw_user_meta_data->>'role' = 'teacher'
         then 'teacher'::user_role else 'student'::user_role end
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();

-- ---------------------------------------------------------------------
-- 5. ROW LEVEL SECURITY (who can read/write what)
-- ---------------------------------------------------------------------
alter table profiles         enable row level security;
alter table classes          enable row level security;
alter table enrollments      enable row level security;
alter table questions        enable row level security;
alter table question_options enable row level security;
alter table answer_keys      enable row level security;
alter table exams            enable row level security;
alter table exam_questions   enable row level security;
alter table attempts         enable row level security;
alter table answers          enable row level security;
alter table results          enable row level security;

-- profiles: see yourself; teachers see students in their classes; edit only your name
create policy "own profile" on profiles for select using (id = auth.uid());
create policy "teacher sees own students" on profiles for select using (
  exists (select 1 from enrollments en join classes c on c.id = en.class_id
          where en.student_id = profiles.id and c.teacher_id = auth.uid()));
create policy "update own profile" on profiles for update using (id = auth.uid());
revoke update on profiles from authenticated;
grant update (full_name) on profiles to authenticated;   -- role can't be changed

-- classes
create policy "teacher manages own classes" on classes for all
  using (teacher_id = auth.uid())
  with check (teacher_id = auth.uid() and my_role() = 'teacher');
create policy "student sees joined classes" on classes for select
  using (is_class_student(id));

-- enrollments (students join through join_class() below)
create policy "teacher sees and removes enrollments" on enrollments for select
  using (is_class_teacher(class_id));
create policy "teacher removes enrollments" on enrollments for delete
  using (is_class_teacher(class_id));
create policy "student sees own enrollments" on enrollments for select
  using (student_id = auth.uid());

-- questions & options
create policy "teacher manages own questions" on questions for all
  using (teacher_id = auth.uid())
  with check (teacher_id = auth.uid() and my_role() = 'teacher');
create policy "student reads exam questions" on questions for select
  using (student_can_see_question(id));

create policy "teacher manages own options" on question_options for all
  using (exists (select 1 from questions q where q.id = question_id and q.teacher_id = auth.uid()))
  with check (exists (select 1 from questions q where q.id = question_id and q.teacher_id = auth.uid()));
create policy "student reads exam options" on question_options for select
  using (student_can_see_question(question_id));

-- answer keys: teachers only, never students
create policy "teacher manages own answer keys" on answer_keys for all
  using (exists (select 1 from questions q where q.id = question_id and q.teacher_id = auth.uid()))
  with check (exists (select 1 from questions q where q.id = question_id and q.teacher_id = auth.uid()));

-- exams
create policy "teacher manages exams in own classes" on exams for all
  using (is_class_teacher(class_id)) with check (is_class_teacher(class_id));
create policy "student sees exams in joined classes" on exams for select
  using (is_class_student(class_id));

create policy "teacher manages exam questions" on exam_questions for all
  using (exists (select 1 from exams e where e.id = exam_id and is_class_teacher(e.class_id)))
  with check (
    exists (select 1 from exams e where e.id = exam_id and is_class_teacher(e.class_id))
    and exists (select 1 from questions q where q.id = question_id and q.teacher_id = auth.uid()));
create policy "student reads started exam questions" on exam_questions for select
  using (exists (select 1 from exams e where e.id = exam_id
                 and is_class_student(e.class_id) and now() >= e.starts_at));

-- attempts (created and submitted only through functions below)
create policy "student sees own attempts" on attempts for select
  using (student_id = auth.uid());
create policy "teacher sees attempts in own classes" on attempts for select
  using (exists (select 1 from exams e where e.id = exam_id and is_class_teacher(e.class_id)));

-- answers: student writes only while the attempt is open and before the deadline
create policy "student reads own answers" on answers for select
  using (exists (select 1 from attempts a where a.id = attempt_id and a.student_id = auth.uid()));
create policy "student saves answers while open" on answers for insert
  with check (exists (select 1 from attempts a where a.id = attempt_id
              and a.student_id = auth.uid() and a.submitted_at is null and now() < a.deadline));
create policy "student updates answers while open" on answers for update
  using (exists (select 1 from attempts a where a.id = attempt_id
         and a.student_id = auth.uid() and a.submitted_at is null and now() < a.deadline));
create policy "teacher reads answers in own classes" on answers for select
  using (exists (select 1 from attempts a join exams e on e.id = a.exam_id
                 where a.id = attempt_id and is_class_teacher(e.class_id)));

-- results: student sees own score only after the teacher publishes
create policy "student sees published results" on results for select
  using (exists (select 1 from attempts a join exams e on e.id = a.exam_id
                 where a.id = attempt_id and a.student_id = auth.uid() and e.results_published));
create policy "teacher sees results in own classes" on results for select
  using (exists (select 1 from attempts a join exams e on e.id = a.exam_id
                 where a.id = attempt_id and is_class_teacher(e.class_id)));

-- ---------------------------------------------------------------------
-- 6. FUNCTIONS THE APP CALLS  (supabase.rpc('name', { ... }))
-- ---------------------------------------------------------------------

-- Student joins a class with a code → returns the class id
create or replace function join_class(p_code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_class uuid;
begin
  if my_role() is distinct from 'student' then
    raise exception 'Only students can join classes';
  end if;
  select id into v_class from classes where join_code = upper(trim(p_code));
  if v_class is null then raise exception 'Invalid class code'; end if;
  insert into enrollments (class_id, student_id) values (v_class, auth.uid())
  on conflict do nothing;
  return v_class;
end;
$$;

-- Student starts (or resumes) an exam → returns the attempt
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

  insert into attempts (exam_id, student_id, deadline)
  values (p_exam, auth.uid(),
          least(now() + make_interval(mins => e.duration_minutes), e.ends_at))
  returning * into a;
  return a;
end;
$$;

-- Grades one attempt (internal; called by submit and by auto-submit)
create or replace function grade_attempt(p_attempt uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_score numeric; v_max numeric; v_neg numeric;
begin
  select e.negative_mark into v_neg
  from attempts a join exams e on e.id = a.exam_id where a.id = p_attempt;

  select
    coalesce(sum(case
      when ans.selected_option_id is null then 0
      when ans.selected_option_id = k.correct_option_id then eq.marks
      else -v_neg end), 0),
    coalesce(sum(eq.marks), 0)
  into v_score, v_max
  from attempts a
  join exam_questions eq on eq.exam_id = a.exam_id
  left join answer_keys k on k.question_id = eq.question_id
  left join answers ans on ans.attempt_id = a.id and ans.question_id = eq.question_id
  where a.id = p_attempt;

  insert into results (attempt_id, score, max_score)
  values (p_attempt, v_score, v_max)
  on conflict (attempt_id) do update
    set score = excluded.score, max_score = excluded.max_score, graded_at = now();
end;
$$;
revoke execute on function grade_attempt(uuid) from public, anon, authenticated;

-- Student submits → attempt is locked and graded instantly
create or replace function submit_attempt(p_attempt uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update attempts set submitted_at = now()
  where id = p_attempt and student_id = auth.uid() and submitted_at is null;
  if not found then raise exception 'Attempt not found or already submitted'; end if;
  perform grade_attempt(p_attempt);
end;
$$;

-- Auto-submits every attempt whose time ran out (schedule with pg_cron, every minute)
create or replace function auto_submit_expired() returns int
language plpgsql security definer set search_path = public as $$
declare r record; n int := 0;
begin
  for r in select id from attempts where submitted_at is null and now() >= deadline loop
    update attempts set submitted_at = deadline where id = r.id;
    perform grade_attempt(r.id);
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke execute on function auto_submit_expired() from public, anon, authenticated;

-- To enable auto-submit: Dashboard → Database → Extensions → enable pg_cron, then run:
-- select cron.schedule('examly-auto-submit', '* * * * *', 'select auto_submit_expired()');
