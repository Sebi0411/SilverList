-- SilverList Security Fixes (0006)
-- Run this in Supabase SQL Editor (or via `npx supabase db push`) after 0005.
-- Safe to re-run (idempotent).
--
-- Fixes:
--   1. public.profiles was readable by everyone, including signed-out visitors, which exposed
--      display names and AniList usernames. Users can now read only their own profile.
--   2. A failed "link AniList" attempt could leave a second token row for an AniList account that
--      already had its own login, which locked that login out. Remove those leftovers and allow
--      only one token row per AniList account.

drop policy if exists "Users can view profiles" on public.profiles;
drop policy if exists "Users can view own profile" on public.profiles;
create policy "Users can view own profile"
  on public.profiles for select
  using (auth.uid() = id);

-- Keep the row whose user really holds the AniList link (profiles.anilist_id is unique and only
-- changes once a link succeeds), falling back to the newest row.
delete from public.anilist_tokens t
using (
  select
    tok.user_id,
    row_number() over (
      partition by tok.anilist_id
      order by (p.id is not null) desc, tok.updated_at desc, tok.user_id
    ) as rank
  from public.anilist_tokens tok
  left join public.profiles p
    on p.id = tok.user_id and p.anilist_id = tok.anilist_id
) ranked
where t.user_id = ranked.user_id
  and ranked.rank > 1;

create unique index if not exists idx_anilist_tokens_unique_anilist
  on public.anilist_tokens(anilist_id);
