# AGENTS.md — SilverList

Guidance for AI coding agents and contributors working on **SilverList**.

## Project Overview

SilverList is a free-tier, collaborative anime tier list web app hosted on **GitHub Pages** and backed by **Supabase** (Postgres, Auth, Realtime, Edge Functions) and **AniList**.

- **Important:** This app uses **AniList** (not MyAnimeList). Public anime lists are fetched directly from `https://graphql.anilist.co` in the browser (CORS is supported natively). Only OAuth2 login, account linking, and private list imports use the `anilist-auth` Supabase Edge Function.
- **No live Python/Django backend:** GitHub Pages serves static assets only. Keep all server-side logic inside Supabase (SQL/RLS/RPCs and Edge Functions).

## Stack

- **Frontend:** Vite 6, React 19, TypeScript (strict), Tailwind CSS v4, `@dnd-kit/core` + `@dnd-kit/sortable`, `lucide-react`
- **Backend / Sync:** `@supabase/supabase-js` v2 (Postgres, Auth, Realtime `postgres_changes` + `presence`, Edge Functions on Deno)
- **Auth Providers:** Google OAuth (native Supabase Auth) + AniList OAuth 2.0 (via `anilist-auth` Edge Function + `verifyOtp` magiclink session)
- **Deployment:** GitHub Actions (`.github/workflows/deploy.yml`) → GitHub Pages

## Key Files

```text
.github/workflows/deploy.yml            # GitHub Pages build & deploy (uses Repository secrets)
supabase/
  migrations/0001_init.sql              # Tables, RLS policies, RPCs, Realtime publication
  functions/anilist-auth/index.ts       # OAuth2 code exchange, account linking, private list fetch
src/
  App.tsx                               # Auth init, hash routing, Realtime subscriptions, board state
  types.ts                              # Shared TypeScript interfaces (ListMode: 'manual' | 'anilist_score')
  components/
    AuthModal.tsx                       # Google + AniList sign-in / link modal
    Header.tsx                          # Mode tabs, list switcher, presence avatars, auth menu
    ImportModal.tsx                     # AniList public / @me / sample pack import
    ShareModal.tsx                      # Shareable edit link + email collaborator invites
    TierBoard.tsx                       # Drag-and-drop board, tier customization, filters
  lib/
    anilistAuth.ts                      # AniList OAuth2 redirect + callback handling
    sampleData.ts                       # Default manual/score tiers, sample anime, score matching
    storage.ts                          # Supabase + localStorage repository layer & AniList GraphQL client
    supabase.ts                         # Supabase client factory with `x-share-code` header support
```

## Commands

```powershell
npm install      # Install dependencies
npm run dev      # Start local Vite dev server (http://localhost:5173)
npm run build    # Type-check (`tsc -b`) and build static bundle into `dist/`
npm run preview  # Preview production build locally
```

## Conventions & Guardrails

1. **GitHub Pages compatibility:**
   - Keep `base: process.env.VITE_BASE_PATH || './'` in `vite.config.ts`.
   - Use hash routing (`#/list/<id>?share=<code>`) so deep share links never 404 on static hosting.
2. **Collaboration & RLS:**
   - Guest editing works by sending the `x-share-code` request header (`setShareCodeHeader` in `src/lib/supabase.ts`), checked by `public.can_view_list` / `public.can_edit_list` in Postgres.
   - Account-based invites use the `public.add_collaborator_by_email` RPC.
   - Both `tier_items` and `tiers` must remain in the `supabase_realtime` publication.
3. **Secrets & Environment Variables:**
   - **Never** commit `.env` or put `ANILIST_CLIENT_SECRET`, `GOOGLE_CLIENT_SECRET`, or `SUPABASE_SERVICE_ROLE_KEY` in frontend code or `VITE_*` variables.
   - Client-side `VITE_*` values live in `.env` locally (modeled on `.env.example`) and in GitHub **Repository secrets** (not Environment secrets, since the `build` job in `deploy.yml` has no `environment:` block).
   - `anilist-auth` must be deployed with JWT verification disabled (`--no-verify-jwt`).
4. **Demo Mode fallback:**
   - Keep `localStorage` fallback working in `src/lib/storage.ts` when Supabase env vars are absent.
5. **Verification:**
   - Run `npm run build` after code changes to verify both TypeScript strict checks (`tsc -b`) and the Vite production bundle succeed.
6. **AniList score normalization:**
   - Always request `score(format: POINT_10)` in GraphQL queries and round to integer `0–10` so auto-score tier matching stays consistent across users' different AniList score formats.
