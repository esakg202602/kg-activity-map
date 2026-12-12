-- Вставьте целиком в Supabase → SQL Editor → Run
create table if not exists public.esa_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  nickname text not null default 'Игрок',
  kills int not null default 0,
  deaths int not null default 0,
  matches int not null default 0,
  coins int not null default 0,
  weapons text[] not null default '{pistol}',
  selected text not null default 'pistol',
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
alter table public.esa_profiles enable row level security;
drop policy if exists "esa read all" on public.esa_profiles;
drop policy if exists "esa insert own" on public.esa_profiles;
drop policy if exists "esa update own" on public.esa_profiles;
create policy "esa read all" on public.esa_profiles for select using (true);
create policy "esa insert own" on public.esa_profiles for insert to authenticated with check (auth.uid() = id);
create policy "esa update own" on public.esa_profiles for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);
