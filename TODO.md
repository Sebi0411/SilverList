# To do

Tick things off as you go. Add new manual steps under "Waiting on you".

## Waiting on you

- [ ] Back up the Supabase database now and then, and keep the file out of this repo
- [ ] If you have a list with more than 1,000 anime, open it on the live site and check the card count
- [ ] If someone says their AniList link is gone, ask them to link it again from their Google login

## Bugs found, not fixed yet (2026-12-22)

- [ ] A card held at the bottom edge while the page scrolls by itself can land a row off in the pool
- [ ] Pressing Tab in an open pop-up can move to the page behind it

## Done

- [x] Project review from 2026-12-22: all fixes are live (website, migrations up to `0006`, `anilist-auth` function). Details are in the git history
- [x] Security smoke test passed on the live database
- [x] Live editing in two browsers and both sign-ins checked on the live site
- [x] Wheel pointer centered, broken covers show the title, lighter covers on cards, long titles fit on phones (goes live with the next push)
