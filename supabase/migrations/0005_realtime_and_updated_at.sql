-- SilverList Maintenance (0005):
--   1. Remove tier_lists, tiers, and tier_items from supabase_realtime publication.
--      Live sync now uses Realtime Broadcast (`silverlist:<listId>`), so CDC replication
--      for these tables only consumes Realtime quota.
--   2. Bump tier_lists.updated_at whenever a tier or tier_item is inserted, updated,
--      or deleted so sorting lists by "recent" stays accurate.
--
-- Run this in Supabase SQL Editor (or via `npx supabase db push`).
-- Safe to re-run (idempotent).

do $$
begin
  alter publication supabase_realtime drop table public.tier_lists;
exception
  when undefined_object or invalid_parameter_value then null;
end $$;

do $$
begin
  alter publication supabase_realtime drop table public.tiers;
exception
  when undefined_object or invalid_parameter_value then null;
end $$;

do $$
begin
  alter publication supabase_realtime drop table public.tier_items;
exception
  when undefined_object or invalid_parameter_value then null;
end $$;

-- Bump parent tier_lists.updated_at when child tiers or items change.
-- SECURITY DEFINER so editors/guests who can edit child rows can bump updated_at
-- without needing broader UPDATE privileges on public.tier_lists.
create or replace function public.touch_parent_list_updated_at()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    update public.tier_lists set updated_at = now() where id = old.list_id;
    return old;
  end if;

  update public.tier_lists set updated_at = now() where id = new.list_id;
  if tg_op = 'UPDATE' and old.list_id is distinct from new.list_id then
    update public.tier_lists set updated_at = now() where id = old.list_id;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_tiers_touch_list_updated on public.tiers;
create trigger trg_tiers_touch_list_updated
  after insert or update or delete on public.tiers
  for each row execute function public.touch_parent_list_updated_at();

drop trigger if exists trg_tier_items_touch_list_updated on public.tier_items;
create trigger trg_tier_items_touch_list_updated
  after insert or update or delete on public.tier_items
  for each row execute function public.touch_parent_list_updated_at();
