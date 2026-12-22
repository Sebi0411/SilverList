# AGENTS.md — SilverList

Guidance for AI coding agents and contributors working on **SilverList**.

## Project Overview

SilverList is a free-tier, collaborative anime hub hosted on **GitHub Pages** and backed by **Supabase** (Postgres, Auth, Realtime, Edge Functions) and **AniList**. It includes **Manual Tier Lists**, **Auto-Score Tiers**, and **The Wheel™** (an anime-night random picker with custom entries, Classic/Elimination modes, Web Audio tick styles, and a Plan to Watch AniList pool).

- **Important:** This app uses **AniList** (not MyAnimeList). Public anime lists and on-demand media details (banner, studio, genres, synopsis) are fetched directly from `https://graphql.anilist.co` in the browser (CORS is supported natively). Only OAuth2 login, account linking, and private list imports use the `anilist-auth` Supabase Edge Function.
- **No live Python/Django backend:** GitHub Pages serves static assets only. Keep all server-side logic inside Supabase (SQL/RLS/RPCs and Edge Functions).

## Stack

- **Frontend:** Vite 6, React 19, TypeScript (strict), Tailwind CSS v4, `@dnd-kit/core` + `@dnd-kit/sortable`, `lucide-react`, Web Audio API
- **Backend / Sync:** `@supabase/supabase-js` v2 (Postgres, Auth, Realtime `postgres_changes` + `presence`, Edge Functions on Deno)
- **Auth Providers:** Google OAuth (native Supabase Auth) + AniList OAuth 2.0 (via `anilist-auth` Edge Function + `verifyOtp` magiclink session)
- **Deployment:** GitHub Actions (`.github/workflows/deploy.yml`) → GitHub Pages

## Key Files

```text
.github/workflows/deploy.yml            # Lint, tests, GitHub Pages build & deploy (uses Repository secrets)
IDEAS.md                                # Running backlog of UI/UX and feature ideas
TODO.md                                 # Open fixes and manual steps (Supabase deploys) still to do
supabase/
  migrations/                           # Run all files in number order
    0001_init.sql                       # Tables, RLS policies, RPCs
    0002_security_fixes.sql             # Locked AniList identity, private share codes, protected list columns
    0003_collaborators_rls.sql          # Collaborator rows visible only to the owner and that collaborator
    0004_move_items_rpc.sql             # `move_items` RPC used to save card moves
    0005_realtime_and_updated_at.sql    # Tables out of the Realtime publication, `updated_at` bumps
    0006_profile_privacy_and_unique_anilist.sql  # Own-profile-only reads, one token row per AniList account
  tests/rls_smoke.sql                   # Security checks to run in the SQL Editor (rolls back)
  functions/anilist-auth/index.ts       # OAuth2 code exchange, account linking, private list fetch
src/
  App.tsx                               # Auth init, hash routing (#/list, #/wheel), Realtime, theme state
  index.css                             # Silver/Yato CSS theme tokens, card halos, drop animations
  types.ts                              # Shared interfaces (ListMode, AppTab, WheelEntry, TierItem, etc.)
  components/
    AmbientBackdrop.tsx                 # Fixed GPU-composited Edo cloud swirls, drifting motes, Yato vignette
    AniListSearchInput.tsx              # Live AniList search box used by tier lists and The Wheel
    AuthModal.tsx                       # Google + AniList sign-in / link modal
    CardInspectModal.tsx                # Click-to-inspect modal with live AniList media details & quick-move
    CoverImage.tsx                      # Cover image with a small size for cards and a fallback when it no longer loads
    CurtainCallModal.tsx                # "Shrine" three.js 3D showcase of the list (lazy-loaded, large chunk)
    EdoCanvas.tsx                       # Canvas particle layer: ambient petals + burst FX from canvasFx events
    GamesModal.tsx                      # Games menu and pop-up frame (lazy-loaded); each game is a file in `games/`
    games/                              # This or That, Blind Ranking, Hot Take Meter, Guess My Tiers, Guess the Anime, Listle
    Header.tsx                          # Brand + clickable Silver/Yato hanko seal, tabs, list switcher, auth
    HoloCard.tsx                        # Cursor-tracked 3D tilt wrapper for anime cards
    ImportModal.tsx                     # AniList public / @me / sample pack import for tier lists
    RouletteModal.tsx                   # Odd Jobs Roulette modal for spinning unranked tier-list entries
    ShareModal.tsx                      # Shareable edit link + email collaborator invites
    TierBoard.tsx                       # Drag-and-drop board, debounced cross-tier preview, sticky Unranked Pool
    TierColorPicker.tsx                 # HSV color picker for tier rows
    WheelPage.tsx                       # The Wheel™ tab: SVG wheel, Classic/Elimination, Plan to Watch pool
  hooks/
    useAuth.ts                          # Session, profile loading, OAuth callback, sign-out
    useListSync.ts                      # Realtime broadcast + presence for the open list
  lib/
    __tests__/                          # Vitest unit tests
    anilistAuth.ts                      # AniList OAuth2 redirect + callback handling
    canvasFx.ts                         # Tiny pub/sub that lets any component trigger EdoCanvas bursts
    cardDisplay.ts                      # Card sizes, badge styles, tier kanji, and their saved preferences
    colorUtils.ts                       # Dark/light check for tier colors
    curtainAudio.ts                     # Web Audio sounds for the Shrine / Curtain Call view
    dialogProps.ts                      # Dialog role, label and focus handling shared by every pop-up
    exportTierListPng.ts                # Draws the board to a canvas and downloads it as PNG
    games.ts                            # Rules of the games: duel ratings, tier split, hot takes, quiz rounds, Listle clues, moving cards
    hashRoute.ts                        # Parses `#/list/...` (with `share` and `play=guess`) and `#/wheel` routes
    motionFeatures.ts                   # Lazy-loaded framer-motion feature bundle
    sampleData.ts                       # Default manual/score tiers, sample anime, score matching
    storage.ts                          # Supabase + localStorage repository, local-list upload on sign-in, AniList GraphQL client/details cache
    supabase.ts                         # Supabase client factory with `x-share-code` header support
    syncGate.ts                         # Decides when the open list may reload (not during a drag or save)
    wheelSound.ts                       # Zero-dependency Web Audio synthesizer for Wheel tick & chime styles
    wheelUtils.ts                       # Slice palette, shuffle, and shared-wheel link building and parsing
    yorozuya.ts                         # Hidden Yorozuya mode (type "gintama"): comments on questionable card moves
```

## Commands

```powershell
npm install      # Install dependencies
npm run dev      # Start local Vite dev server (http://localhost:5173)
npm run build    # Type-check (`tsc -b`) and build static bundle into `dist/`
npm run preview  # Preview production build locally
npm run lint     # ESLint
npm test         # Vitest unit tests
```

## Conventions & Guardrails

1. **GitHub Pages compatibility:**
   - Keep `base: process.env.VITE_BASE_PATH || './'` in `vite.config.ts`.
   - Use hash routing (`#/list/<id>?share=<code>`, `#/wheel?items=...`) so deep share links never 404 on static hosting.
2. **Collaboration & RLS:**
   - Guest editing works by sending the `x-share-code` request header (`setShareCodeHeader` in `src/lib/supabase.ts`), checked by `public.can_view_list` / `public.can_edit_list` in Postgres.
   - Account-based invites use the `public.add_collaborator_by_email` RPC.
   - Live sync uses Realtime **broadcast** on the `silverlist:<listId>` channel: after a save lands, the client sends `changed` and peers refetch with their own client. Don't switch back to `postgres_changes`: Realtime's RLS check never sees a guest's `x-share-code`, so guests would miss updates.
   - Wrap every save of the open list in `runSave` (from `useListSync`). It holds back reloads until the save lands and reloads the board if the save fails. Reloads also wait while a card is being dragged. The rules live in `src/lib/syncGate.ts`.
   - Cloud item saves send only the cards whose `tier_id`/`position` changed, so a stale client can't overwrite others' moves.
   - Keep `tier_lists.mode` restricted to `'manual' | 'anilist_score'` in Supabase; `The Wheel™` is a client-side `AppTab` (`localStorage` + URL share links) that does not require DB schema changes.
3. **Secrets & Environment Variables:**
   - **Never** commit `.env` or put `ANILIST_CLIENT_SECRET`, `GOOGLE_CLIENT_SECRET`, or `SUPABASE_SERVICE_ROLE_KEY` in frontend code or `VITE_*` variables.
   - Client-side `VITE_*` values live in `.env` locally (modeled on `.env.example`) and in GitHub **Repository secrets** (not Environment secrets, since the `build` job in `deploy.yml` has no `environment:` block).
   - `anilist-auth` must be deployed with JWT verification disabled (`--no-verify-jwt`).
   - Treat existing SQL migrations (e.g. `0001_init.sql`) as immutable — put all schema/policy/RPC changes in a new numbered migration file so deployed databases can upgrade cleanly.
4. **Demo Mode & Local Persistence:**
   - Keep `localStorage` fallback working in `src/lib/storage.ts` when Supabase env vars are absent.
   - Wheel entries, Plan to Watch pool, last 5 recent spins, tick sound style, and Silver/Yato theme toggle are persisted in `localStorage`.
5. **UI & Scroll Performance Guardrails:**
   - Keep strictly dark mode (`#06080d` obsidian base); theme tokens live under `[data-theme="silver"]` and `[data-theme="yato"]` in `src/index.css`.
   - Avoid `backdrop-blur` on large scrolling containers or repeated cards, and keep fixed ambient glows on the dedicated `AmbientBackdrop` fixed layer (never `background-attachment: fixed`) to keep scrolling smooth with 80+ anime cards.
   - Dragging in `TierBoard` must not re-render every card: keep `CardList` and `AnimeCard` memoized with stable props, and don't set dnd-kit's `measuring.frequency` (it re-measures and re-renders all cards on a timer; `MeasureOnReorder` measures when something moved).
   - Keep `CardInspectModal` extra AniList metadata fetched live on-demand via `fetchAniListMediaDetails` (in-memory session cache) rather than duplicating metadata columns in Supabase.
6. **Verification:**
   - Run `npm run lint` and `npm test` after code changes, and `npm run build` to verify both TypeScript strict checks (`tsc -b`) and the Vite production bundle succeed.
7. **AniList score normalization:**
   - Always request `score(format: POINT_10)` in GraphQL queries and round to integer `0–10` so auto-score tier matching stays consistent across users' different AniList score formats.
