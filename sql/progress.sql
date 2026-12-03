create extension if not exists pgcrypto;

create table if not exists public.chapters (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  summary text,
  order_index integer not null unique,
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.chapter_sections (
  id uuid primary key default gen_random_uuid(),
  chapter_id uuid not null references public.chapters(id) on delete cascade,
  order_index integer not null,
  heading text,
  body_text text not null,
  unique (chapter_id, order_index)
);

create table if not exists public.progress (
  user_id text not null references neon_auth."user"(id) on delete cascade,
  lesson_id text not null
    check (lesson_id ~ '^[1-9][0-9]*$'
      and lesson_id::integer between 1 and 40),
  completed boolean not null default false,
  score numeric check (score is null or score >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, lesson_id)
);

create table if not exists public.exam_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references neon_auth."user"(id) on delete cascade,
  lesson_id text not null
    check (lesson_id ~ '^[1-9][0-9]*$'
      and lesson_id::integer between 1 and 40),
  identification_answers jsonb not null
    check (jsonb_typeof(identification_answers) = 'array'),
  multiple_choice_answers jsonb not null
    check (jsonb_typeof(multiple_choice_answers) = 'array'),
  essay_answer text not null,
  score integer not null check (score >= 0),
  total integer not null check (total > 0 and score <= total),
  passed boolean not null,
  created_at timestamptz not null default now()
);

create index if not exists exam_attempts_user_lesson_created_idx
  on public.exam_attempts (user_id, lesson_id, created_at desc);

do $$
declare
  constraint_row record;
begin
  for constraint_row in
    select distinct c.conname, c.conrelid::regclass as table_name
    from pg_constraint c
    join unnest(c.conkey) as key_column(attnum) on true
    join pg_attribute a
      on a.attrelid = c.conrelid and a.attnum = key_column.attnum
    where c.contype = 'f'
      and c.conrelid in ('public.progress'::regclass, 'public.exam_attempts'::regclass)
      and a.attname = 'user_id'
  loop
    execute format('alter table %s drop constraint %I',
      constraint_row.table_name, constraint_row.conname);
  end loop;
end $$;

alter table public.progress
  alter column user_id type text using user_id::text;
alter table public.exam_attempts
  alter column user_id type text using user_id::text;

do $$
begin
  if to_regclass('public.users') is not null then
    execute $migration$
      update public.progress p
      set user_id = neon_user.id
      from public.users old_user
      join neon_auth."user" neon_user
        on lower(neon_user.email) = lower(old_user.email)
      where p.user_id = old_user.id::text
    $migration$;
    execute $migration$
      update public.exam_attempts attempt
      set user_id = neon_user.id
      from public.users old_user
      join neon_auth."user" neon_user
        on lower(neon_user.email) = lower(old_user.email)
      where attempt.user_id = old_user.id::text
    $migration$;
  end if;
end $$;

alter table public.progress
  add constraint progress_user_id_neon_auth_fkey
  foreign key (user_id) references neon_auth."user"(id) on delete cascade not valid;
alter table public.exam_attempts
  add constraint exam_attempts_user_id_neon_auth_fkey
  foreign key (user_id) references neon_auth."user"(id) on delete cascade not valid;
