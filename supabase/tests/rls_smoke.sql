-- SilverList RLS & Security Smoke Test
-- Run in Supabase SQL Editor after applying migrations 0001..0006.
-- Everything runs inside a single transaction and ends with ROLLBACK so no test rows persist.

begin;

-- Setup synthetic auth users (ids fixed for test readability)
insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data)
values
  ('00000000-0000-4000-8000-000000000001', 'owner-smoke@example.test', '{"name":"Owner"}', '{}'),
  ('00000000-0000-4000-8000-000000000002', 'viewer-smoke@example.test', '{"name":"Viewer"}', '{}'),
  ('00000000-0000-4000-8000-000000000003', 'editor-smoke@example.test', '{"name":"Editor"}', '{}')
on conflict (id) do nothing;

-- Owner creates a public list with one tier and one item
insert into public.tier_lists (id, title, mode, owner_id, is_public)
values ('00000000-0000-4000-8000-0000000000aa', 'Smoke List', 'manual', '00000000-0000-4000-8000-000000000001', true);

insert into public.tiers (id, list_id, label, position)
values ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000aa', 'S', 0);

insert into public.tier_items (id, list_id, tier_id, anilist_id, title, position)
values ('00000000-0000-4000-8000-0000000000c1', '00000000-0000-4000-8000-0000000000aa', '00000000-0000-4000-8000-0000000000b1', 918, 'Gintama', 0);

insert into public.list_collaborators (list_id, user_id, email, role)
values
  ('00000000-0000-4000-8000-0000000000aa', '00000000-0000-4000-8000-000000000002', 'viewer-smoke@example.test', 'viewer'),
  ('00000000-0000-4000-8000-0000000000aa', '00000000-0000-4000-8000-000000000003', 'editor-smoke@example.test', 'editor');

-- 1. Confirm share_code column does not exist on public.tier_lists
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'tier_lists' and column_name = 'share_code'
  ) then
    raise exception 'FAIL: tier_lists.share_code column still exists';
  end if;
end $$;

-- 2. Confirm tables were removed from supabase_realtime publication
do $$
begin
  if exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename in ('tier_lists', 'tiers', 'tier_items')
  ) then
    raise exception 'FAIL: collaborative tables are still in supabase_realtime publication';
  end if;
end $$;

-- 2b. One AniList account can hold only one token row (a second one would hijack its login)
do $$
begin
  insert into public.anilist_tokens (user_id, anilist_id, anilist_username, access_token)
  values ('00000000-0000-4000-8000-000000000001', -1, 'smoke', 'smoke');
  begin
    insert into public.anilist_tokens (user_id, anilist_id, anilist_username, access_token)
    values ('00000000-0000-4000-8000-000000000002', -1, 'smoke', 'smoke');
    raise exception 'FAIL: two users hold a token for the same AniList account';
  exception when unique_violation then null;
  end;
end $$;

-- 2c. Signed-out visitors cannot read any profile
set local role anon;
do $$
begin
  if exists (select 1 from public.profiles) then
    raise exception 'FAIL: anon can read profiles';
  end if;
end $$;

-- 3. As VIEWER: cannot update profiles.anilist_id, cannot call get_share_code, sees only own profile and collaborator row
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}';

do $$
declare
  collab_count integer;
begin
  if (select array_agg(id) from public.profiles) is distinct from array[auth.uid()] then
    raise exception 'FAIL: viewer can read other profiles, or not their own';
  end if;

  begin
    update public.profiles set anilist_id = 999999 where id = auth.uid();
    raise exception 'FAIL: viewer was allowed to update profiles.anilist_id';
  exception when insufficient_privilege then null;
  end;

  begin
    perform public.get_share_code('00000000-0000-4000-8000-0000000000aa');
    raise exception 'FAIL: viewer was allowed to read share code';
  exception when others then
    if sqlerrm not like 'Only the list owner%' then raise; end if;
  end;

  select count(*) into collab_count
  from public.list_collaborators
  where list_id = '00000000-0000-4000-8000-0000000000aa';

  if collab_count <> 1 then
    raise exception 'FAIL: viewer saw % collaborator rows instead of 1', collab_count;
  end if;
end $$;

-- 4. As EDITOR: cannot change owner_id or is_public; move_items ignores deleted rows
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000003","role":"authenticated"}';

do $$
declare
  item_count integer;
begin
  begin
    update public.tier_lists set owner_id = auth.uid() where id = '00000000-0000-4000-8000-0000000000aa';
    raise exception 'FAIL: editor was allowed to change owner_id';
  exception when insufficient_privilege then null;
  end;

  begin
    update public.tier_lists set is_public = false where id = '00000000-0000-4000-8000-0000000000aa';
    raise exception 'FAIL: editor was allowed to change is_public';
  exception when others then
    if sqlerrm not like 'Only the list owner%' then raise; end if;
  end;

  -- move_items with a nonexistent item id must NOT insert anything
  perform public.move_items('[{"id":"00000000-0000-4000-8000-0000000000ff","tier_id":null,"position":99}]'::jsonb);
  select count(*) into item_count from public.tier_items where list_id = '00000000-0000-4000-8000-0000000000aa';
  if item_count <> 1 then
    raise exception 'FAIL: move_items altered item count to %', item_count;
  end if;
end $$;

-- 5. As OWNER: can read share code and see both collaborators
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}';

do $$
declare
  code text;
  collab_count integer;
begin
  code := public.get_share_code('00000000-0000-4000-8000-0000000000aa');
  if code is null or length(code) < 16 then
    raise exception 'FAIL: owner could not read share code';
  end if;

  select count(*) into collab_count
  from public.list_collaborators
  where list_id = '00000000-0000-4000-8000-0000000000aa';
  if collab_count <> 2 then
    raise exception 'FAIL: owner saw % collaborator rows instead of 2', collab_count;
  end if;
end $$;

reset role;
rollback;
