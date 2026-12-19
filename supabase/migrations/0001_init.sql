-- SilverList Supabase Schema (AniList Edition)
-- Run this in Supabase SQL Editor (or via `supabase db push`)

create extension if not exists pgcrypto;

-- 1. User Profiles (extends auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  avatar_url text,
  anilist_id bigint unique,
  anilist_username text,
  updated_at timestamptz not null default now()
);

-- 2. Protected AniList OAuth Tokens (service role only — RLS enabled, zero client policies)
create table if not exists public.anilist_tokens (
  user_id uuid primary key references auth.users(id) on delete cascade,
  anilist_id bigint not null,
  anilist_username text not null,
  access_token text not null,
  expires_at timestamptz,
  updated_at timestamptz not null default now()
);

-- 3. Tier Lists
create table if not exists public.tier_lists (
  id uuid primary key default gen_random_uuid(),
  title text not null default 'My Anime Tier List',
  mode text not null default 'manual' check (mode in ('manual', 'anilist_score')),
  anilist_username text,
  owner_id uuid references auth.users(id) on delete set null,
  is_public boolean not null default false,
  share_code text not null default encode(gen_random_bytes(12), 'hex'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_tier_lists_share_code on public.tier_lists(share_code);

-- 4. Tiers (rows inside a list)
create table if not exists public.tiers (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references public.tier_lists(id) on delete cascade,
  label text not null,
  color text not null default '#f87171',
  position integer not null default 0,
  score_min integer,
  score_max integer,
  created_at timestamptz not null default now()
);

create index if not exists idx_tiers_list_id on public.tiers(list_id, position);

-- 5. Tier Items (anime entries)
create table if not exists public.tier_items (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references public.tier_lists(id) on delete cascade,
  tier_id uuid references public.tiers(id) on delete set null,
  anilist_id bigint not null,
  title text not null,
  cover_url text,
  user_score integer default 0,
  watch_status text,
  episodes_watched integer default 0,
  total_episodes integer default 0,
  position integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_tier_items_list_id on public.tier_items(list_id, tier_id, position);
create unique index if not exists idx_tier_items_unique_anilist on public.tier_items(list_id, anilist_id);

-- 6. Collaborators (account-based sharing)
create table if not exists public.list_collaborators (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references public.tier_lists(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  email text,
  role text not null default 'editor' check (role in ('editor', 'viewer')),
  created_at timestamptz not null default now(),
  unique (list_id, user_id)
);

create index if not exists idx_collaborators_list_id on public.list_collaborators(list_id);

-- Helper: read optional `x-share-code` request header passed by Supabase client
create or replace function public.request_share_code()
returns text
language sql
stable
as $$
  select nullif(current_setting('request.headers', true)::json ->> 'x-share-code', '');
$$;

-- Helper: check if current caller can VIEW a list
create or replace function public.can_view_list(target_list_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1
    from public.tier_lists tl
    where tl.id = target_list_id
      and (
        tl.is_public = true
        or (auth.uid() is not null and tl.owner_id = auth.uid())
        or (
          public.request_share_code() is not null
          and tl.share_code = public.request_share_code()
        )
        or (
          auth.uid() is not null
          and exists (
            select 1 from public.list_collaborators lc
            where lc.list_id = tl.id and lc.user_id = auth.uid()
          )
        )
      )
  );
$$;

-- Helper: check if current caller can EDIT a list
create or replace function public.can_edit_list(target_list_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1
    from public.tier_lists tl
    where tl.id = target_list_id
      and (
        (auth.uid() is not null and tl.owner_id = auth.uid())
        or (
          public.request_share_code() is not null
          and tl.share_code = public.request_share_code()
        )
        or (
          auth.uid() is not null
          and exists (
            select 1 from public.list_collaborators lc
            where lc.list_id = tl.id
              and lc.user_id = auth.uid()
              and lc.role = 'editor'
          )
        )
      )
  );
$$;

-- Helper: auto-create profile row when a new auth user signs up
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name, avatar_url, anilist_id, anilist_username)
  values (
    new.id,
    coalesce(
      new.raw_user_meta_data ->> 'full_name',
      new.raw_user_meta_data ->> 'name',
      new.raw_user_meta_data ->> 'anilist_username',
      split_part(new.email, '@', 1)
    ),
    coalesce(new.raw_user_meta_data ->> 'avatar_url', new.raw_user_meta_data ->> 'picture'),
    nullif(new.raw_user_meta_data ->> 'anilist_id', '')::bigint,
    new.raw_user_meta_data ->> 'anilist_username'
  )
  on conflict (id) do update set
    display_name = coalesce(excluded.display_name, public.profiles.display_name),
    avatar_url = coalesce(excluded.avatar_url, public.profiles.avatar_url),
    anilist_id = coalesce(excluded.anilist_id, public.profiles.anilist_id),
    anilist_username = coalesce(excluded.anilist_username, public.profiles.anilist_username),
    updated_at = now();
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert or update on auth.users
  for each row execute function public.handle_new_user();

-- Helper: keep tier_lists.updated_at fresh
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_tier_lists_updated on public.tier_lists;
create trigger trg_tier_lists_updated
  before update on public.tier_lists
  for each row execute function public.touch_updated_at();

-- Enable RLS
alter table public.profiles enable row level security;
alter table public.anilist_tokens enable row level security;
alter table public.tier_lists enable row level security;
alter table public.tiers enable row level security;
alter table public.tier_items enable row level security;
alter table public.list_collaborators enable row level security;

-- Profiles policies
drop policy if exists "Users can view profiles" on public.profiles;
create policy "Users can view profiles"
  on public.profiles for select using (true);

drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile"
  on public.profiles for update using (auth.uid() = id);

-- Tier lists policies
-- Check owner/public/share_code inline on the row so INSERT ... RETURNING * always succeeds
drop policy if exists "View accessible tier lists" on public.tier_lists;
create policy "View accessible tier lists"
  on public.tier_lists for select
  using (
    is_public = true
    or (auth.uid() is not null and owner_id = auth.uid())
    or (
      public.request_share_code() is not null
      and share_code = public.request_share_code()
    )
    or public.can_view_list(id)
  );

drop policy if exists "Authenticated users create own tier lists" on public.tier_lists;
create policy "Authenticated users create own tier lists"
  on public.tier_lists for insert
  with check (auth.uid() is not null and owner_id = auth.uid());

drop policy if exists "Editors update tier lists" on public.tier_lists;
create policy "Editors update tier lists"
  on public.tier_lists for update
  using (public.can_edit_list(id));

drop policy if exists "Owners delete tier lists" on public.tier_lists;
create policy "Owners delete tier lists"
  on public.tier_lists for delete
  using (auth.uid() is not null and owner_id = auth.uid());

-- Tiers policies
drop policy if exists "View tiers of accessible lists" on public.tiers;
create policy "View tiers of accessible lists"
  on public.tiers for select
  using (public.can_view_list(list_id));

drop policy if exists "Editors insert tiers" on public.tiers;
create policy "Editors insert tiers"
  on public.tiers for insert
  with check (public.can_edit_list(list_id));

drop policy if exists "Editors update tiers" on public.tiers;
create policy "Editors update tiers"
  on public.tiers for update
  using (public.can_edit_list(list_id));

drop policy if exists "Editors delete tiers" on public.tiers;
create policy "Editors delete tiers"
  on public.tiers for delete
  using (public.can_edit_list(list_id));

-- Tier items policies
drop policy if exists "View items of accessible lists" on public.tier_items;
create policy "View items of accessible lists"
  on public.tier_items for select
  using (public.can_view_list(list_id));

drop policy if exists "Editors insert items" on public.tier_items;
create policy "Editors insert items"
  on public.tier_items for insert
  with check (public.can_edit_list(list_id));

drop policy if exists "Editors update items" on public.tier_items;
create policy "Editors update items"
  on public.tier_items for update
  using (public.can_edit_list(list_id));

drop policy if exists "Editors delete items" on public.tier_items;
create policy "Editors delete items"
  on public.tier_items for delete
  using (public.can_edit_list(list_id));

-- Collaborators policies
drop policy if exists "View collaborators on accessible lists" on public.list_collaborators;
create policy "View collaborators on accessible lists"
  on public.list_collaborators for select
  using (public.can_view_list(list_id));

drop policy if exists "Owners manage collaborators" on public.list_collaborators;
create policy "Owners manage collaborators"
  on public.list_collaborators for all
  using (
    exists (
      select 1 from public.tier_lists tl
      where tl.id = list_id and tl.owner_id = auth.uid()
    )
  );

-- RPC: Add collaborator by email (owner only)
create or replace function public.add_collaborator_by_email(
  target_list_id uuid,
  target_email text,
  target_role text default 'editor'
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  found_user_id uuid;
begin
  if not exists (
    select 1 from public.tier_lists where id = target_list_id and owner_id = auth.uid()
  ) then
    raise exception 'Only the list owner can invite collaborators.';
  end if;

  select id into found_user_id
  from auth.users
  where lower(email) = lower(target_email)
  limit 1;

  if found_user_id is null then
    raise exception 'No account found with that email. Ask them to sign in first, or send them the Shareable Edit Link instead.';
  end if;

  insert into public.list_collaborators (list_id, user_id, email, role)
  values (target_list_id, found_user_id, lower(target_email), target_role)
  on conflict (list_id, user_id) do update set role = excluded.role;

  return jsonb_build_object('ok', true, 'user_id', found_user_id, 'email', lower(target_email), 'role', target_role);
end;
$$;

-- Explicit table & function grants for Supabase client roles
-- (Required on newer Supabase projects where default privileges may not auto-grant public tables)
grant usage on schema public to anon, authenticated;

grant select, update on public.profiles to authenticated;
grant select on public.profiles to anon;

grant select, insert, update, delete on public.tier_lists to anon, authenticated;
grant select, insert, update, delete on public.tiers to anon, authenticated;
grant select, insert, update, delete on public.tier_items to anon, authenticated;
grant select, insert, update, delete on public.list_collaborators to authenticated;

grant execute on function public.can_view_list(uuid) to anon, authenticated;
grant execute on function public.can_edit_list(uuid) to anon, authenticated;
grant execute on function public.request_share_code() to anon, authenticated;
grant execute on function public.add_collaborator_by_email(uuid, text, text) to authenticated;

-- Enable Supabase Realtime on collaborative tables
do $$
begin
  alter publication supabase_realtime add table public.tier_lists;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.tiers;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.tier_items;
exception when duplicate_object then null;
end $$;
