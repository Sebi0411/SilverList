-- SilverList Security Fix (0003): Restrict list_collaborators visibility
-- Run this in Supabase SQL Editor (or via `supabase db push`).
-- Safe to re-run (idempotent).
--
-- Fix: Only the list owner or the collaborator themselves can read rows in
-- public.list_collaborators, preventing collaborator emails from leaking on
-- public or shared lists.

revoke all on public.list_collaborators from anon;

drop policy if exists "View collaborators on accessible lists" on public.list_collaborators;
drop policy if exists "View collaborators on own or owned lists" on public.list_collaborators;
create policy "View collaborators on own or owned lists"
  on public.list_collaborators for select
  using (
    (auth.uid() is not null and user_id = auth.uid())
    or exists (
      select 1 from public.tier_lists tl
      where tl.id = list_id and tl.owner_id = auth.uid()
    )
  );

drop policy if exists "Owners manage collaborators" on public.list_collaborators;
create policy "Owners manage collaborators"
  on public.list_collaborators for all
  using (
    exists (
      select 1 from public.tier_lists tl
      where tl.id = list_id and tl.owner_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.tier_lists tl
      where tl.id = list_id and tl.owner_id = auth.uid()
    )
  );
