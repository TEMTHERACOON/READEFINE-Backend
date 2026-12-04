create table if not exists public.app_users (
  id uuid primary key default gen_random_uuid(),
  neon_user_id text unique,
  email text,
  email_normalized text unique,
  created_at timestamptz not null default now()
);

insert into public.app_users (id, email, email_normalized)
select id, email, nullif(lower(btrim(email)), '')
from auth.users
on conflict (id) do nothing;

alter table public.app_users enable row level security;

create table if not exists public.progress (
  user_id uuid not null references public.app_users(id) on delete cascade,
  lesson_id text not null check (lesson_id ~ '^[1-9][0-9]*$' and lesson_id::integer between 1 and 40),
  completed boolean not null default false,
  score numeric,
  updated_at timestamptz not null default now(),
  primary key (user_id, lesson_id)
);

alter table public.progress enable row level security;

create table if not exists public.exam_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.app_users(id) on delete cascade,
  lesson_id text not null check (lesson_id ~ '^[1-9][0-9]*$' and lesson_id::integer between 1 and 40),
  identification_answers jsonb not null check (jsonb_typeof(identification_answers) = 'array'),
  multiple_choice_answers jsonb not null check (jsonb_typeof(multiple_choice_answers) = 'array'),
  essay_answer text not null,
  score integer not null check (score >= 0),
  total integer not null check (total > 0 and score <= total),
  passed boolean not null,
  created_at timestamptz not null default now()
);

alter table public.exam_attempts enable row level security;

do $$
declare
  constraint_row record;
begin
  for constraint_row in
    select conname, conrelid::regclass as table_name
    from pg_constraint
    where contype = 'f'
      and conrelid in ('public.progress'::regclass, 'public.exam_attempts'::regclass)
      and confrelid = 'auth.users'::regclass
  loop
    execute format('alter table %s drop constraint %I',
      constraint_row.table_name, constraint_row.conname);
  end loop;

  if not exists (
    select 1 from pg_constraint
    where conname = 'progress_user_id_app_users_fkey'
      and conrelid = 'public.progress'::regclass
  ) then
    alter table public.progress
      add constraint progress_user_id_app_users_fkey
      foreign key (user_id) references public.app_users(id) on delete cascade;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'exam_attempts_user_id_app_users_fkey'
      and conrelid = 'public.exam_attempts'::regclass
  ) then
    alter table public.exam_attempts
      add constraint exam_attempts_user_id_app_users_fkey
      foreign key (user_id) references public.app_users(id) on delete cascade;
  end if;
end $$;

create or replace function public.resolve_neon_user(
  p_neon_user_id text,
  p_email text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  normalized_email text := nullif(lower(btrim(p_email)), '');
  mapped_user public.app_users%rowtype;
  new_user_id uuid;
begin
  if nullif(btrim(p_neon_user_id), '') is null or normalized_email is null then
    raise exception 'Neon user ID and email are required'
      using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('neon:' || p_neon_user_id, 0));
  perform pg_advisory_xact_lock(hashtextextended('email:' || normalized_email, 0));

  select * into mapped_user
  from public.app_users
  where neon_user_id = p_neon_user_id
  for update;

  if found then
    if mapped_user.email_normalized is distinct from normalized_email then
      if exists (
        select 1 from public.app_users
        where email_normalized = normalized_email and id <> mapped_user.id
      ) then
        raise exception 'Email is already linked to another account'
          using errcode = '23505';
      end if;
      update public.app_users
      set email = p_email, email_normalized = normalized_email
      where id = mapped_user.id;
    end if;
    return mapped_user.id;
  end if;

  select * into mapped_user
  from public.app_users
  where email_normalized = normalized_email
  for update;

  if found then
    if mapped_user.neon_user_id is not null then
      raise exception 'Email is already linked to another Neon account'
        using errcode = '23505';
    end if;
    update public.app_users
    set neon_user_id = p_neon_user_id, email = p_email
    where id = mapped_user.id;
    return mapped_user.id;
  end if;

  insert into public.app_users (neon_user_id, email, email_normalized)
  values (p_neon_user_id, p_email, normalized_email)
  returning id into new_user_id;

  return new_user_id;
end;
$$;

create or replace function public.record_exam_attempt(
  p_user_id uuid,
  p_lesson_id text,
  p_identification_answers jsonb,
  p_multiple_choice_answers jsonb,
  p_essay_answer text,
  p_score integer,
  p_total integer,
  p_passed boolean
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.exam_attempts (
    user_id,
    lesson_id,
    identification_answers,
    multiple_choice_answers,
    essay_answer,
    score,
    total,
    passed
  ) values (
    p_user_id,
    p_lesson_id,
    p_identification_answers,
    p_multiple_choice_answers,
    p_essay_answer,
    p_score,
    p_total,
    p_passed
  );

  if p_passed then
    insert into public.progress (user_id, lesson_id, completed, score, updated_at)
    values (p_user_id, p_lesson_id, true, p_score, now())
    on conflict (user_id, lesson_id) do update
      set completed = true,
          score = excluded.score,
          updated_at = excluded.updated_at;
  end if;
end;
$$;

revoke all on function public.record_exam_attempt(uuid, text, jsonb, jsonb, text, integer, integer, boolean)
  from public, anon, authenticated;
grant execute on function public.record_exam_attempt(uuid, text, jsonb, jsonb, text, integer, integer, boolean)
  to service_role;

revoke all on function public.resolve_neon_user(text, text)
  from public, anon, authenticated;
grant execute on function public.resolve_neon_user(text, text)
  to service_role;
