-- =====================================================================
-- Examly — Phase 4: institutes
-- Run AFTER 008_phase3.sql. Safe to run more than once.
--
-- * Every class and question belongs to an institute.
-- * Students join an institute with its student code (or by joining a class).
-- * Teachers join with the teacher code and wait for the institute admin's approval.
--   A teacher can belong to several institutes and switches between them.
-- * Whoever creates an institute is its admin. The site admin (profiles.role = 'admin')
--   is the Super Admin and can suspend institutes.
-- * Existing classes, questions and people are moved into one "My Institute".
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. TABLES
-- ---------------------------------------------------------------------
create table if not exists institutes (
  id           uuid primary key default gen_random_uuid(),
  name         text not null check (char_length(trim(name)) between 2 and 120),
  address      text check (char_length(address) <= 300),
  phone        text check (char_length(phone) <= 40),
  logo_path    text,
  student_code text not null unique default upper(substr(md5(gen_random_uuid()::text), 1, 8)),
  teacher_code text not null unique default upper(substr(md5(gen_random_uuid()::text), 1, 8)),
  status       text not null default 'active' check (status in ('active', 'suspended')),
  created_by   uuid references profiles(id) on delete set null,
  created_at   timestamptz not null default now()
);

create table if not exists institute_members (
  institute_id uuid not null references institutes(id) on delete cascade,
  user_id      uuid not null references profiles(id) on delete cascade,
  role         text not null check (role in ('admin', 'teacher', 'student')),
  status       text not null default 'approved' check (status in ('pending', 'approved')),
  joined_at    timestamptz not null default now(),
  primary key (institute_id, user_id)
);
create index if not exists institute_members_user_idx on institute_members (user_id);

alter table profiles  add column if not exists current_institute uuid references institutes(id) on delete set null;
alter table classes   add column if not exists institute_id uuid references institutes(id) on delete cascade;
alter table questions add column if not exists institute_id uuid references institutes(id) on delete cascade;
create index if not exists classes_institute_idx on classes (institute_id);
create index if not exists questions_institute_idx on questions (institute_id);

alter table institutes        enable row level security;
alter table institute_members enable row level security;

-- ---------------------------------------------------------------------
-- 2. HELPERS
-- ---------------------------------------------------------------------
-- Approved member of an active institute (any role)
create or replace function is_institute_member(p_inst uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from institute_members m join institutes i on i.id = m.institute_id
                 where m.institute_id = p_inst and m.user_id = auth.uid()
                   and m.status = 'approved' and i.status = 'active');
$$;

-- Can teach there (teacher or admin, approved, institute active)
create or replace function is_institute_teacher(p_inst uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from institute_members m join institutes i on i.id = m.institute_id
                 where m.institute_id = p_inst and m.user_id = auth.uid()
                   and m.role in ('admin', 'teacher') and m.status = 'approved' and i.status = 'active');
$$;

-- Institute admin (the Super Admin counts too)
create or replace function is_institute_admin(p_inst uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_admin() or exists (
    select 1 from institute_members m
    where m.institute_id = p_inst and m.user_id = auth.uid() and m.role = 'admin' and m.status = 'approved');
$$;

-- The institute the user is working in: their choice if still valid, else their first one
create or replace function current_institute() returns uuid
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select p.current_institute from profiles p
     join institute_members m on m.institute_id = p.current_institute and m.user_id = p.id and m.status = 'approved'
     join institutes i on i.id = p.current_institute and i.status = 'active'
     where p.id = auth.uid()),
    (select m.institute_id from institute_members m join institutes i on i.id = m.institute_id
     where m.user_id = auth.uid() and m.status = 'approved' and i.status = 'active'
     order by (m.role = 'student'), m.joined_at limit 1));
$$;

grant execute on function is_institute_member(uuid), is_institute_teacher(uuid), is_institute_admin(uuid),
  current_institute() to authenticated;

-- ---------------------------------------------------------------------
-- 3. POLICIES
-- ---------------------------------------------------------------------
drop policy if exists "members read their institutes" on institutes;
create policy "members read their institutes" on institutes for select
  using (is_admin() or exists (select 1 from institute_members m where m.institute_id = institutes.id and m.user_id = auth.uid()));
drop policy if exists "admins edit their institute" on institutes;
create policy "admins edit their institute" on institutes for update
  using (is_institute_admin(id)) with check (is_institute_admin(id));
revoke update on institutes from authenticated;
grant select on institutes to authenticated;
grant update (name, address, phone, logo_path) on institutes to authenticated;

drop policy if exists "see own memberships" on institute_members;
create policy "see own memberships" on institute_members for select
  using (user_id = auth.uid() or is_institute_admin(institute_id));
drop policy if exists "leave an institute" on institute_members;
create policy "leave an institute" on institute_members for delete
  using (user_id = auth.uid() and role <> 'admin');
grant select, delete on institute_members to authenticated;

-- ---------------------------------------------------------------------
-- 4. CLASSES & QUESTIONS BELONG TO AN INSTITUTE
-- ---------------------------------------------------------------------
create or replace function set_institute() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    new.institute_id := old.institute_id;     -- can't be moved to another institute
    return new;
  end if;
  new.institute_id := coalesce(new.institute_id, current_institute());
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
drop trigger if exists classes_institute on classes;
create trigger classes_institute before insert or update on classes
  for each row execute function set_institute();
drop trigger if exists questions_institute on questions;
create trigger questions_institute before insert or update on questions
  for each row execute function set_institute();

-- A question can only go into an exam of the same institute
create or replace function check_exam_question_institute() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select q.institute_id from questions q where q.id = new.question_id) is distinct from
     (select c.institute_id from exams e join classes c on c.id = e.class_id where e.id = new.exam_id) then
    raise exception 'That question belongs to another institute';
  end if;
  return new;
end;
$$;
drop trigger if exists exam_questions_institute on exam_questions;
create trigger exam_questions_institute before insert or update on exam_questions
  for each row execute function check_exam_question_institute();

-- Joining a class with its code also makes the student a member of that institute
create or replace function join_class(p_code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_class uuid; v_inst uuid; v_status text;
begin
  if my_role() is distinct from 'student' then
    raise exception 'Only students can join classes';
  end if;
  select c.id, c.institute_id, i.status into v_class, v_inst, v_status
  from classes c left join institutes i on i.id = c.institute_id
  where c.join_code = upper(trim(p_code));
  if v_class is null then raise exception 'Invalid class code'; end if;
  if v_status = 'suspended' then raise exception 'This institute is not accepting students right now'; end if;
  if v_inst is not null then
    insert into institute_members (institute_id, user_id, role, status)
    values (v_inst, auth.uid(), 'student', 'approved') on conflict do nothing;
    update profiles set current_institute = v_inst where id = auth.uid();
  end if;
  insert into enrollments (class_id, student_id) values (v_class, auth.uid())
  on conflict do nothing;
  return v_class;
end;
$$;

-- ---------------------------------------------------------------------
-- 5. JOIN, CREATE, SWITCH
-- ---------------------------------------------------------------------
create or replace function create_institute(p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if my_role() is distinct from 'teacher' then raise exception 'Only teacher accounts can create an institute'; end if;
  if length(trim(coalesce(p_name, ''))) < 2 then raise exception 'Enter the institute''s name'; end if;
  if (select count(*) from institutes where created_by = auth.uid()) >= 5 then
    raise exception 'You can create up to 5 institutes';
  end if;
  insert into institutes (name, created_by) values (trim(p_name), auth.uid()) returning id into v;
  insert into institute_members (institute_id, user_id, role, status) values (v, auth.uid(), 'admin', 'approved');
  update profiles set current_institute = v where id = auth.uid();
  return v;
end;
$$;
grant execute on function create_institute(text) to authenticated;

-- Student code → joins at once. Teacher code → waits for approval.
create or replace function join_institute(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_code text := upper(trim(coalesce(p_code, ''))); v institutes; v_role text; v_status text;
begin
  select * into v from institutes where student_code = v_code or teacher_code = v_code;
  if v.id is null then raise exception 'No institute has that code'; end if;
  if v.status = 'suspended' then raise exception 'This institute is not accepting new members right now'; end if;

  if v.student_code = v_code then
    if my_role() is distinct from 'student' then raise exception 'That is a student code. Ask the institute for the teacher code.'; end if;
    v_role := 'student'; v_status := 'approved';
  else
    if my_role() is distinct from 'teacher' then raise exception 'That is a teacher code. Ask the institute for the student code.'; end if;
    v_role := 'teacher'; v_status := 'pending';
  end if;

  if exists (select 1 from institute_members where institute_id = v.id and user_id = auth.uid()) then
    select role, status into v_role, v_status from institute_members where institute_id = v.id and user_id = auth.uid();
  else
    insert into institute_members (institute_id, user_id, role, status) values (v.id, auth.uid(), v_role, v_status);
    if v_status = 'pending' then
      perform notify(m.user_id, 'teacher_request', 'Teacher wants to join ' || v.name,
                     coalesce((select full_name from profiles where id = auth.uid()), 'A teacher') || ' used your teacher code.',
                     '/institute/people', null)
      from institute_members m where m.institute_id = v.id and m.role = 'admin' and m.status = 'approved';
    end if;
  end if;
  if v_status = 'approved' then update profiles set current_institute = v.id where id = auth.uid(); end if;
  return jsonb_build_object('id', v.id, 'name', v.name, 'role', v_role, 'status', v_status);
end;
$$;
grant execute on function join_institute(text) to authenticated;

create or replace function set_current_institute(p_inst uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_institute_member(p_inst) then raise exception 'You are not a member of that institute'; end if;
  update profiles set current_institute = p_inst where id = auth.uid();
end;
$$;
grant execute on function set_current_institute(uuid) to authenticated;

-- The user's institutes for the menu (pending ones included, so teachers see they're waiting)
create or replace function my_institutes()
returns table (id uuid, name text, logo_path text, role text, status text, institute_status text, is_current boolean)
language sql stable security definer set search_path = public as $$
  select i.id, i.name, i.logo_path, m.role, m.status, i.status, i.id = current_institute()
  from institute_members m join institutes i on i.id = m.institute_id
  where m.user_id = auth.uid()
  order by m.status, i.name;
$$;
grant execute on function my_institutes() to authenticated;

-- ---------------------------------------------------------------------
-- 6. INSTITUTE ADMIN PANEL (security definer: teachers' own pages are not affected)
-- ---------------------------------------------------------------------
create or replace function institute_overview(p_inst uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_institute_admin(p_inst) then raise exception 'Institute admins only'; end if;
  return jsonb_build_object(
    'teachers', (select count(*) from institute_members where institute_id = p_inst and role in ('admin', 'teacher') and status = 'approved'),
    'pending',  (select count(*) from institute_members where institute_id = p_inst and status = 'pending'),
    'students', (select count(*) from institute_members where institute_id = p_inst and role = 'student'),
    'classes',  (select count(*) from classes where institute_id = p_inst),
    'exams',    (select count(*) from exams e join classes c on c.id = e.class_id where c.institute_id = p_inst),
    'questions',(select count(*) from questions where institute_id = p_inst),
    'attempts', (select count(*) from attempts a join exams e on e.id = a.exam_id join classes c on c.id = e.class_id
                 where c.institute_id = p_inst and a.submitted_at is not null),
    'avg_percent', (select round(avg(case when r.max_score > 0 then greatest(r.score, 0) * 100 / r.max_score end))
                    from results r join attempts a on a.id = r.attempt_id join exams e on e.id = a.exam_id
                    join classes c on c.id = e.class_id where c.institute_id = p_inst));
end;
$$;
grant execute on function institute_overview(uuid) to authenticated;

create or replace function institute_people(p_inst uuid)
returns table (user_id uuid, full_name text, email text, role text, status text, joined_at timestamptz,
               classes bigint, exams bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_institute_admin(p_inst) then raise exception 'Institute admins only'; end if;
  return query
  select m.user_id, p.full_name, p.email, m.role, m.status, m.joined_at,
         case when m.role = 'student'
              then (select count(*) from enrollments en join classes c on c.id = en.class_id
                    where en.student_id = m.user_id and c.institute_id = p_inst)
              else (select count(*) from classes c where c.teacher_id = m.user_id and c.institute_id = p_inst) end,
         case when m.role = 'student'
              then (select count(*) from attempts a join exams e on e.id = a.exam_id join classes c on c.id = e.class_id
                    where a.student_id = m.user_id and c.institute_id = p_inst and a.submitted_at is not null)
              else (select count(*) from exams e join classes c on c.id = e.class_id
                    where c.teacher_id = m.user_id and c.institute_id = p_inst) end
  from institute_members m join profiles p on p.id = m.user_id
  where m.institute_id = p_inst
  order by (m.status = 'approved'), m.role, p.full_name;
end;
$$;
grant execute on function institute_people(uuid) to authenticated;

create or replace function institute_set_member(p_inst uuid, p_user uuid, p_action text) returns void
language plpgsql security definer set search_path = public as $$
declare v institute_members;
begin
  if not is_institute_admin(p_inst) then raise exception 'Institute admins only'; end if;
  select * into v from institute_members where institute_id = p_inst and user_id = p_user;
  if v.user_id is null then raise exception 'Not a member'; end if;
  if p_user = auth.uid() and p_action in ('remove', 'make_teacher') then
    raise exception 'You can''t remove your own admin access';
  end if;

  if p_action = 'approve' then
    update institute_members set status = 'approved' where institute_id = p_inst and user_id = p_user;
    perform notify(p_user, 'teacher_approved', 'You can now teach at ' || (select name from institutes where id = p_inst),
                   'Your request was approved.', '/teacher', null);
  elsif p_action = 'remove' then
    delete from institute_members where institute_id = p_inst and user_id = p_user;
    if v.role = 'student' then
      delete from enrollments en using classes c
      where c.id = en.class_id and c.institute_id = p_inst and en.student_id = p_user;
    end if;
  elsif p_action = 'make_admin' then
    if v.role = 'student' or v.status <> 'approved' then raise exception 'Only approved teachers can be admins'; end if;
    update institute_members set role = 'admin' where institute_id = p_inst and user_id = p_user;
  elsif p_action = 'make_teacher' then
    if v.role <> 'admin' then raise exception 'Not an admin'; end if;
    update institute_members set role = 'teacher' where institute_id = p_inst and user_id = p_user;
  else
    raise exception 'Unknown action';
  end if;
  insert into audit_log (action, details)
  values ('institute_member_' || p_action, jsonb_build_object('institute_id', p_inst, 'user_id', p_user));
end;
$$;
grant execute on function institute_set_member(uuid, uuid, text) to authenticated;

create or replace function institute_new_code(p_inst uuid, p_which text) returns text
language plpgsql security definer set search_path = public as $$
declare v text := upper(substr(md5(gen_random_uuid()::text), 1, 8));
begin
  if not is_institute_admin(p_inst) then raise exception 'Institute admins only'; end if;
  if p_which = 'student' then update institutes set student_code = v where id = p_inst;
  elsif p_which = 'teacher' then update institutes set teacher_code = v where id = p_inst;
  else raise exception 'Unknown code'; end if;
  return v;
end;
$$;
grant execute on function institute_new_code(uuid, text) to authenticated;

create or replace function institute_classes(p_inst uuid)
returns table (id uuid, name text, teacher text, join_code text, students bigint, exams bigint, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_institute_admin(p_inst) then raise exception 'Institute admins only'; end if;
  return query
  select c.id, c.name, p.full_name, c.join_code, (select count(*) from enrollments en where en.class_id = c.id),
         (select count(*) from exams e where e.class_id = c.id), c.created_at
  from classes c join profiles p on p.id = c.teacher_id
  where c.institute_id = p_inst order by c.name;
end;
$$;
grant execute on function institute_classes(uuid) to authenticated;

create or replace function institute_exams(p_inst uuid)
returns table (id uuid, title text, class_name text, teacher text, starts_at timestamptz, ends_at timestamptz,
               mode text, questions bigint, submitted bigint, avg_percent numeric, results_published boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_institute_admin(p_inst) then raise exception 'Institute admins only'; end if;
  return query
  select e.id, e.title, c.name, p.full_name, e.starts_at, e.ends_at, e.mode,
         (select count(*) from exam_questions eq where eq.exam_id = e.id),
         (select count(*) from attempts a where a.exam_id = e.id and a.submitted_at is not null and a.archived_at is null),
         (select round(avg(case when r.max_score > 0 then greatest(r.score, 0) * 100 / r.max_score end))
          from results r join attempts a on a.id = r.attempt_id where a.exam_id = e.id and a.archived_at is null),
         e.results_published
  from exams e join classes c on c.id = e.class_id join profiles p on p.id = c.teacher_id
  where c.institute_id = p_inst order by e.starts_at desc;
end;
$$;
grant execute on function institute_exams(uuid) to authenticated;

create or replace function institute_delete_exam(p_exam uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_inst uuid;
begin
  select c.institute_id into v_inst from exams e join classes c on c.id = e.class_id where e.id = p_exam;
  if v_inst is null or not is_institute_admin(v_inst) then raise exception 'Institute admins only'; end if;
  insert into audit_log (exam_id, action, details) values (p_exam, 'exam_deleted_by_admin', null);
  delete from exams where id = p_exam;
end;
$$;
grant execute on function institute_delete_exam(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 7. SUPER ADMIN
-- ---------------------------------------------------------------------
create or replace function admin_institutes()
returns table (id uuid, name text, status text, owner text, teachers bigint, students bigint, classes bigint,
               exams bigint, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Admins only'; end if;
  return query
  select i.id, i.name, i.status, p.full_name,
         (select count(*) from institute_members m where m.institute_id = i.id and m.role in ('admin', 'teacher') and m.status = 'approved'),
         (select count(*) from institute_members m where m.institute_id = i.id and m.role = 'student'),
         (select count(*) from classes c where c.institute_id = i.id),
         (select count(*) from exams e join classes c on c.id = e.class_id where c.institute_id = i.id),
         i.created_at
  from institutes i left join profiles p on p.id = i.created_by
  order by i.created_at desc;
end;
$$;
grant execute on function admin_institutes() to authenticated;

create or replace function admin_set_institute_status(p_inst uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Admins only'; end if;
  if p_status not in ('active', 'suspended') then raise exception 'Unknown status'; end if;
  update institutes set status = p_status where id = p_inst;
  insert into audit_log (action, details) values ('institute_' || p_status, jsonb_build_object('institute_id', p_inst));
end;
$$;
grant execute on function admin_set_institute_status(uuid, text) to authenticated;

-- Overview gets an institutes count
create or replace function admin_overview() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Admins only'; end if;
  return jsonb_build_object(
    'institutes', (select count(*) from institutes),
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

-- ---------------------------------------------------------------------
-- 8. SIGN-UP: "I'm starting an institute" creates it straight away
-- ---------------------------------------------------------------------
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_role text := new.raw_user_meta_data->>'role'; v_inst text := trim(coalesce(new.raw_user_meta_data->>'institute_name', '')); v uuid;
begin
  insert into profiles (id, full_name, role, email, role_chosen)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', ''),
    case when v_role in ('teacher', 'parent') then v_role::user_role else 'student'::user_role end,
    new.email,
    coalesce(v_role in ('teacher', 'student', 'parent'), false)
  );
  if v_role = 'teacher' and length(v_inst) >= 2 then
    insert into institutes (name, created_by) values (left(v_inst, 120), new.id) returning id into v;
    insert into institute_members (institute_id, user_id, role, status) values (v, new.id, 'admin', 'approved');
    update profiles set current_institute = v where id = new.id;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- 9. LOGOS (public bucket, folder = institute id)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public) values ('institute-logos', 'institute-logos', true)
on conflict (id) do nothing;
drop policy if exists "institute admins upload logos" on storage.objects;
create policy "institute admins upload logos" on storage.objects for insert to authenticated
  with check (bucket_id = 'institute-logos' and is_institute_admin(((storage.foldername(name))[1])::uuid));
drop policy if exists "institute admins replace logos" on storage.objects;
create policy "institute admins replace logos" on storage.objects for update to authenticated
  using (bucket_id = 'institute-logos' and is_institute_admin(((storage.foldername(name))[1])::uuid));
drop policy if exists "institute admins delete logos" on storage.objects;
create policy "institute admins delete logos" on storage.objects for delete to authenticated
  using (bucket_id = 'institute-logos' and is_institute_admin(((storage.foldername(name))[1])::uuid));

-- ---------------------------------------------------------------------
-- 10. MOVE EXISTING DATA INTO ONE INSTITUTE
-- ---------------------------------------------------------------------
do $$
declare v uuid; v_owner uuid;
begin
  if exists (select 1 from classes where institute_id is null) or exists (select 1 from questions where institute_id is null) then
    select id into v_owner from profiles where role = 'teacher' order by created_at limit 1;
    insert into institutes (name, created_by) values ('My Institute', v_owner) returning id into v;

    insert into institute_members (institute_id, user_id, role, status)
    select v, p.id, case when p.id = v_owner then 'admin' else 'teacher' end, 'approved'
    from profiles p where p.role = 'teacher'
    on conflict do nothing;
    insert into institute_members (institute_id, user_id, role, status)
    select distinct v, en.student_id, 'student', 'approved' from enrollments en
    on conflict do nothing;

    alter table classes disable trigger classes_institute;
    alter table questions disable trigger questions_institute;
    update classes set institute_id = v where institute_id is null;
    update questions set institute_id = v where institute_id is null;
    alter table classes enable trigger classes_institute;
    alter table questions enable trigger questions_institute;

    update profiles p set current_institute = v
    where p.current_institute is null and exists (select 1 from institute_members m where m.institute_id = v and m.user_id = p.id);
  end if;
end $$;

alter table classes   alter column institute_id set not null;
alter table questions alter column institute_id set not null;
