create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text unique,
  display_name text not null default 'User',
  created_at timestamptz not null default now()
);

create table if not exists public.journal_entries (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  entry_date date not null,
  problem_name text not null,
  topic text,
  difficulty text not null check (difficulty in ('Easy', 'Medium', 'Hard')),
  outcome text not null check (outcome in ('Solved', 'Revisit', 'Stuck')),
  related_subject text,
  approach text,
  code_snippet text,
  attachments jsonb not null default '[]'::jsonb,
  quick_reflection text,
  created_at timestamptz not null default now()
);

alter table public.journal_entries
add column if not exists attachments jsonb not null default '[]'::jsonb;

create table if not exists public.subject_progress (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  subject_name text not null,
  confidence int not null check (confidence between 0 and 100),
  updated_at timestamptz not null default now(),
  unique (user_id, subject_name)
);

alter table public.profiles enable row level security;
alter table public.journal_entries enable row level security;
alter table public.subject_progress enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'profiles' and policyname = 'profiles_select_own') then
    create policy "profiles_select_own" on public.profiles
    for select to authenticated
    using (auth.uid() = id);
  end if;

  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'profiles' and policyname = 'profiles_insert_own') then
    create policy "profiles_insert_own" on public.profiles
    for insert to authenticated
    with check (auth.uid() = id);
  end if;

  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'profiles' and policyname = 'profiles_update_own') then
    create policy "profiles_update_own" on public.profiles
    for update to authenticated
    using (auth.uid() = id)
    with check (auth.uid() = id);
  end if;

  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'journal_entries' and policyname = 'journal_entries_select_own') then
    create policy "journal_entries_select_own" on public.journal_entries
    for select to authenticated
    using (auth.uid() = user_id);
  end if;

  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'journal_entries' and policyname = 'journal_entries_insert_own') then
    create policy "journal_entries_insert_own" on public.journal_entries
    for insert to authenticated
    with check (auth.uid() = user_id);
  end if;

  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'journal_entries' and policyname = 'journal_entries_update_own') then
    create policy "journal_entries_update_own" on public.journal_entries
    for update to authenticated
    using (auth.uid() = user_id)
    with check (auth.uid() = user_id);
  end if;

  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'journal_entries' and policyname = 'journal_entries_delete_own') then
    create policy "journal_entries_delete_own" on public.journal_entries
    for delete to authenticated
    using (auth.uid() = user_id);
  end if;

  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'subject_progress' and policyname = 'subject_progress_select_own') then
    create policy "subject_progress_select_own" on public.subject_progress
    for select to authenticated
    using (auth.uid() = user_id);
  end if;

  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'subject_progress' and policyname = 'subject_progress_insert_own') then
    create policy "subject_progress_insert_own" on public.subject_progress
    for insert to authenticated
    with check (auth.uid() = user_id);
  end if;

  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'subject_progress' and policyname = 'subject_progress_update_own') then
    create policy "subject_progress_update_own" on public.subject_progress
    for update to authenticated
    using (auth.uid() = user_id)
    with check (auth.uid() = user_id);
  end if;
end $$;

insert into storage.buckets (id, name, public)
values ('entry-assets', 'entry-assets', false)
on conflict (id) do nothing;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'entry_assets_select_own') then
    create policy "entry_assets_select_own" on storage.objects
    for select to authenticated
    using (
      bucket_id = 'entry-assets'
      and auth.uid()::text = (storage.foldername(name))[1]
    );
  end if;

  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'entry_assets_insert_own') then
    create policy "entry_assets_insert_own" on storage.objects
    for insert to authenticated
    with check (
      bucket_id = 'entry-assets'
      and auth.uid()::text = (storage.foldername(name))[1]
    );
  end if;

  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'entry_assets_update_own') then
    create policy "entry_assets_update_own" on storage.objects
    for update to authenticated
    using (
      bucket_id = 'entry-assets'
      and auth.uid()::text = (storage.foldername(name))[1]
    )
    with check (
      bucket_id = 'entry-assets'
      and auth.uid()::text = (storage.foldername(name))[1]
    );
  end if;

  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'entry_assets_delete_own') then
    create policy "entry_assets_delete_own" on storage.objects
    for delete to authenticated
    using (
      bucket_id = 'entry-assets'
      and auth.uid()::text = (storage.foldername(name))[1]
    );
  end if;
end $$;
