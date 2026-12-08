-- =====================================================================
-- Examly · 003 · fair-play log + answer review for students
-- Run once in: Supabase Dashboard → SQL Editor → New query → Run
-- =====================================================================

-- Every time a student leaves the exam tab, one row is added here
create table if not exists attempt_events (
  id          bigserial primary key,
  attempt_id  uuid not null references attempts(id) on delete cascade,
  kind        text not null check (kind in ('tab_hidden')),
  created_at  timestamptz not null default now()
);
create index if not exists attempt_events_attempt_idx on attempt_events (attempt_id);

alter table attempt_events enable row level security;

create policy "student logs own open attempt" on attempt_events for insert
  with check (exists (select 1 from attempts a where a.id = attempt_id
              and a.student_id = auth.uid() and a.submitted_at is null));
create policy "student reads own events" on attempt_events for select
  using (exists (select 1 from attempts a where a.id = attempt_id and a.student_id = auth.uid()));
create policy "teacher reads events in own classes" on attempt_events for select
  using (exists (select 1 from attempts a join exams e on e.id = a.exam_id
                 where a.id = attempt_id and is_class_teacher(e.class_id)));

grant select, insert on attempt_events to authenticated;
grant usage on sequence attempt_events_id_seq to authenticated;

-- After results are published, a student can review each question:
-- what they picked and what was correct. Before that, this refuses.
create or replace function get_attempt_review(p_attempt uuid)
returns table (
  q_position         int,
  question_id        uuid,
  body               text,
  marks              numeric,
  options            jsonb,
  selected_option_id uuid,
  correct_option_id  uuid
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (
    select 1 from attempts a join exams e on e.id = a.exam_id
    where a.id = p_attempt
      and a.student_id = auth.uid()
      and a.submitted_at is not null
      and e.results_published
  ) then
    raise exception 'Review is not available yet';
  end if;

  return query
  select eq.position, q.id, q.body, eq.marks,
         (select jsonb_agg(jsonb_build_object('id', o.id, 'body', o.body) order by o.position)
            from question_options o where o.question_id = q.id),
         ans.selected_option_id,
         k.correct_option_id
  from attempts a
  join exam_questions eq on eq.exam_id = a.exam_id
  join questions q on q.id = eq.question_id
  left join answer_keys k on k.question_id = q.id
  left join answers ans on ans.attempt_id = a.id and ans.question_id = q.id
  where a.id = p_attempt
  order by eq.position;
end;
$$;

grant execute on function get_attempt_review(uuid) to authenticated;
