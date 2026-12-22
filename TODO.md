# To do

Tick things off as you go. Add new manual steps under "Waiting on you".

## Waiting on you

### On this computer

- [x] Run `npm install` (done 2026-12-22)
- [x] Review the commits on branch `review-fixes`. Pushed to `main` on 2026-12-22

### When you have Supabase access again

The database, function and website are live since 2026-12-22. What is left is checking the live site.

- [x] Check that migrations `0002` to `0005` are applied to the live database; run any that are missing, in order
- [x] Run `supabase/migrations/0006_profile_privacy_and_unique_anilist.sql` in the SQL Editor
- [x] Deploy the function: `supabase functions deploy anilist-auth --no-verify-jwt` (covers items 1 and 20)
- [x] Run `supabase/tests/rls_smoke.sql` in the SQL Editor (it undoes its own changes; a problem shows as an error starting with `FAIL`)
- [ ] Open one shared list in two browsers and move cards in both, to check live editing
- [ ] If you have a list with more than 1,000 anime, open it on the live site and check the card count
- [ ] On the live site, sign in with AniList and with Google, and check that both work
- [ ] If someone says their AniList link is gone, ask them to link it again from their Google login

## Done

Numbers match the project review from 2026-12-22.

- [x] 1. AniList linking fix: code written and tested locally, deployed 2026-12-22
- [x] 2. Profile access fix: migration written and tested locally, deployed 2026-12-22
- [x] 3. README tells new setups to run all migrations; `AGENTS.md` updated
- [x] 4. Lists with more than 1,000 anime load in full
- [x] 5. Switching lists during a live update no longer shows the old list's cards
- [x] 6. A drop no longer undoes a friend's move made during the drag
- [x] 7. A failed save no longer hides later moves that were saved
- [x] 8. The list reloads after the live connection comes back
- [x] 9. A network error shows "Lists unavailable" with a retry button, not an empty account
- [x] 10. Signing out from a private list opens your local lists instead of an error
- [x] 11. The Undo button closes when you switch lists
- [x] 12. Show the real error message when AniList sign-in fails
- [x] 13. Wheel links are shorter: about 18 anime fit in a Discord message, up from 10; the app says so when a link leaves out entries past 60
- [x] 14. Lint and tests run before each deploy; a failure stops the deploy
- [x] 15. Roulette no longer spins again when a friend edits the list
- [x] 16. Enter opens a card and Space moves it; pop-ups are marked as dialogs and take the keyboard focus
- [x] 17. One shared "add to wheel" function instead of seven copies
- [x] 18. The wheel page no longer redraws on every spin frame
- [x] 19. The board and the PNG export share one kanji table; unused `getActiveShareCode` deleted
- [x] 20. Private AniList imports use large covers, like public ones: code written and tested locally, deployed 2026-12-22
- [x] 21. Dragging cards is smoother: only the rows that change are redrawn
