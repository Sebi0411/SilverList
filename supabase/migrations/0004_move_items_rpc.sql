-- SilverList Fix (0004): Atomic move_items RPC to prevent resurrecting deleted cards
-- Run this in Supabase SQL Editor (or via `npx supabase db push`).
-- Safe to re-run (idempotent).
--
-- Why: saveItemsOrder previously used upsert(), so if another collaborator deleted a
-- card while your tab still had it in memory, your next drag would re-insert it.
-- This SECURITY INVOKER function only UPDATEs tier_id and position on rows that still
-- exist and that the caller is allowed to edit (and whose target tier belongs to the
-- same list).

create or replace function public.move_items(moves jsonb)
returns void
language plpgsql
as $$
begin
  if moves is null or jsonb_typeof(moves) <> 'array' then
    raise exception 'moves must be a JSON array.';
  end if;

  update public.tier_items ti
  set
    tier_id = m.tier_id,
    position = m.position
  from (
    select
      (elem ->> 'id')::uuid as id,
      nullif(elem ->> 'tier_id', '')::uuid as tier_id,
      (elem ->> 'position')::integer as position
    from jsonb_array_elements(moves) as elem
  ) m
  where ti.id = m.id
    and public.can_edit_list(ti.list_id)
    and (
      m.tier_id is null
      or exists (
        select 1
        from public.tiers t
        where t.id = m.tier_id
          and t.list_id = ti.list_id
      )
    );
end;
$$;

revoke all on function public.move_items(jsonb) from public;
grant execute on function public.move_items(jsonb) to anon, authenticated;
