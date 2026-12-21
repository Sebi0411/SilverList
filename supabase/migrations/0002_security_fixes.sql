-- SilverList Security Fixes (0002)
-- Run this in Supabase SQL Editor (or via `supabase db push`) after 0001_init.sql.
-- Safe to re-run (idempotent).
--
-- Fixes:
--   1. Prevent users from spoofing profiles.anilist_id / anilist_username via table UPDATE
--      or auth.updateUser() user_metadata; read AniList identity only from app_metadata.
--   2. Prevent non-owner editors (including anonymous guests with a share link) from
--      modifying owner_id, is_public, mode, id, or created_at on public.tier_lists.
--   3. Move share_code out of public.tier_lists into an owner-only/service-only table
--      (public.tier_list_secrets) exposed solely through owner-only RPCs.

create extension if not exists pgcrypto;

-- ============================================================================
-- 1. Lock down AniList identity linking (profiles & anilist_tokens)
-- ============================================================================

-- Ensure client roles cannot access OAuth tokens directly
revoke all on public.anilist_tokens from anon, authenticated;

-- Restrict profile updates strictly to cosmetic fields
revoke update on public.profiles from anon, authenticated;
grant update (display_name, avatar_url) on public.profiles to authenticated;

drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Only trust server-controlled raw_app_meta_data for anilist_id / anilist_username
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
      new.raw_app_meta_data ->> 'anilist_username',
      split_part(new.email, '@', 1)
    ),
    coalesce(new.raw_user_meta_data ->> 'avatar_url', new.raw_user_meta_data ->> 'picture'),
    nullif(new.raw_app_meta_data ->> 'anilist_id', '')::bigint,
    new.raw_app_meta_data ->> 'anilist_username'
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

-- Clear any pre-existing spoofed profiles.anilist_id rows lacking a matching token row
update public.profiles p
set anilist_id = null,
    anilist_username = null,
    updated_at = now()
where p.anilist_id is not null
  and not exists (
    select 1
    from public.anilist_tokens t
    where t.user_id = p.id
      and t.anilist_id = p.anilist_id
  );

-- Backfill raw_app_meta_data for existing users who already have a verified token row
update auth.users u
set raw_app_meta_data = coalesce(u.raw_app_meta_data, '{}'::jsonb) || jsonb_build_object(
  'anilist_id', t.anilist_id::text,
  'anilist_username', t.anilist_username
)
from public.anilist_tokens t
where t.user_id = u.id
  and (
    u.raw_app_meta_data ->> 'anilist_id' is distinct from t.anilist_id::text
    or u.raw_app_meta_data ->> 'anilist_username' is distinct from t.anilist_username
  );

-- ============================================================================
-- 2. Move share_code into a private table (never exposed by tier_lists SELECT)
-- ============================================================================

create table if not exists public.tier_list_secrets (
  list_id uuid primary key references public.tier_lists(id) on delete cascade,
  share_code text not null unique default encode(gen_random_bytes(12), 'hex'),
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_tier_list_secrets_share_code
  on public.tier_list_secrets(share_code);

alter table public.tier_list_secrets enable row level security;

-- Zero client policies and zero client grants: accessed only via SECURITY DEFINER functions
revoke all on public.tier_list_secrets from anon, authenticated;

-- Migrate existing share codes out of public.tier_lists (if the column still exists)
do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'tier_lists'
      and column_name = 'share_code'
  ) then
    insert into public.tier_list_secrets (list_id, share_code)
    select id, share_code
    from public.tier_lists
    where share_code is not null
    on conflict (list_id) do nothing;
  end if;
end $$;

-- Ensure every existing tier_lists row has a secret row
insert into public.tier_list_secrets (list_id)
select tl.id
from public.tier_lists tl
where not exists (
  select 1 from public.tier_list_secrets s where s.list_id = tl.id
)
on conflict (list_id) do nothing;

-- Auto-create a secret row whenever a new tier list is inserted
create or replace function public.create_tier_list_secret()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  insert into public.tier_list_secrets (list_id)
  values (new.id)
  on conflict (list_id) do nothing;
  return new;
end;
$$;

drop trigger if exists trg_tier_lists_create_secret on public.tier_lists;
create trigger trg_tier_lists_create_secret
  after insert on public.tier_lists
  for each row execute function public.create_tier_list_secret();

-- Update access helpers to read share_code from public.tier_list_secrets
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
          and exists (
            select 1
            from public.tier_list_secrets s
            where s.list_id = tl.id
              and s.share_code = public.request_share_code()
          )
        )
        or (
          auth.uid() is not null
          and exists (
            select 1
            from public.list_collaborators lc
            where lc.list_id = tl.id
              and lc.user_id = auth.uid()
          )
        )
      )
  );
$$;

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
          and exists (
            select 1
            from public.tier_list_secrets s
            where s.list_id = tl.id
              and s.share_code = public.request_share_code()
          )
        )
        or (
          auth.uid() is not null
          and exists (
            select 1
            from public.list_collaborators lc
            where lc.list_id = tl.id
              and lc.user_id = auth.uid()
              and lc.role = 'editor'
          )
        )
      )
  );
$$;

-- Update SELECT policy so it no longer references tier_lists.share_code
drop policy if exists "View accessible tier lists" on public.tier_lists;
create policy "View accessible tier lists"
  on public.tier_lists for select
  using (
    is_public = true
    or (auth.uid() is not null and owner_id = auth.uid())
    or public.can_view_list(id)
  );

-- Now drop share_code from public.tier_lists
drop index if exists public.idx_tier_lists_share_code;
alter table public.tier_lists drop column if exists share_code;

-- Owner-only RPCs for reading and rotating the edit share code
create or replace function public.get_share_code(target_list_id uuid)
returns text
language plpgsql
security definer
set search_path = public
stable
as $$
declare
  found_code text;
begin
  if auth.uid() is null or not exists (
    select 1 from public.tier_lists where id = target_list_id and owner_id = auth.uid()
  ) then
    raise exception 'Only the list owner can view the share link.';
  end if;

  select share_code into found_code
  from public.tier_list_secrets
  where list_id = target_list_id;

  return found_code;
end;
$$;

create or replace function public.reset_share_code(target_list_id uuid)
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  new_code text;
begin
  if auth.uid() is null or not exists (
    select 1 from public.tier_lists where id = target_list_id and owner_id = auth.uid()
  ) then
    raise exception 'Only the list owner can reset the share link.';
  end if;

  new_code := encode(gen_random_bytes(12), 'hex');

  insert into public.tier_list_secrets (list_id, share_code, updated_at)
  values (target_list_id, new_code, now())
  on conflict (list_id) do update set
    share_code = excluded.share_code,
    updated_at = now();

  return new_code;
end;
$$;

revoke all on function public.get_share_code(uuid) from public, anon;
grant execute on function public.get_share_code(uuid) to authenticated;

revoke all on function public.reset_share_code(uuid) from public, anon;
grant execute on function public.reset_share_code(uuid) to authenticated;

-- ============================================================================
-- 3. Prevent editors / guests from taking over or altering ownership/visibility
-- ============================================================================

-- Column-level UPDATE grants (defense in depth alongside the trigger below)
revoke update on public.tier_lists from anon, authenticated;
grant update (title, anilist_username) on public.tier_lists to anon;
grant update (title, anilist_username, is_public) on public.tier_lists to authenticated;

drop policy if exists "Editors update tier lists" on public.tier_lists;
create policy "Editors update tier lists"
  on public.tier_lists for update
  using (public.can_edit_list(id))
  with check (public.can_edit_list(id));

-- BEFORE UPDATE trigger: protect immutable and owner-only columns
create or replace function public.protect_tier_list_columns()
returns trigger
language plpgsql
as $$
declare
  is_owner boolean := (auth.uid() is not null and auth.uid() = old.owner_id);
  is_admin boolean := (coalesce(auth.role(), '') = 'service_role')
    or (
      current_user in ('postgres', 'supabase_admin')
      and nullif(current_setting('request.jwt.claims', true), '') is null
    );
begin
  if not is_admin then
    if new.id is distinct from old.id then
      raise exception 'Cannot change list id.';
    end if;
    if new.mode is distinct from old.mode then
      raise exception 'Cannot change list mode.';
    end if;
    if new.created_at is distinct from old.created_at then
      raise exception 'Cannot change list created_at.';
    end if;
    if not is_owner then
      if new.owner_id is distinct from old.owner_id then
        raise exception 'Only the list owner can change owner_id.';
      end if;
      if new.is_public is distinct from old.is_public then
        raise exception 'Only the list owner can change list visibility.';
      end if;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_tier_lists_protect_columns on public.tier_lists;
create trigger trg_tier_lists_protect_columns
  before update on public.tier_lists
  for each row execute function public.protect_tier_list_columns();
