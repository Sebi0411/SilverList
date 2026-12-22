# SilverList

A free, personal, collaborative anime tier list web app built with **Vite + React + TypeScript + Tailwind CSS**, **Supabase** (Postgres, Auth, Realtime, Edge Functions), and **GitHub Pages** — powered by **AniList**.

## Features

- **Manual Tier List tab:** Import anime from AniList and drag-and-drop entries across custom tiers (add, rename, recolor, reorder, delete rows).
- **Auto-Score Tiers tab:** Import an AniList anime list and automatically bucket entries into tiers based on profile scores (normalized to 1–10 / unrated). You can also drag cards to override or click **Re-arrange by Score**.
- **Games:** The Games button on a list opens This or That (picks build your tiers), Blind Ranking, the Hot Take Meter (your list against AniList's averages), Guess My Tiers (with a challenge link for public lists), Guess the Anime, and Listle (find the hidden anime from clues such as score, year and studio).
- **Public imports work with zero backend:** AniList's GraphQL API supports browser CORS, so public username imports work directly from the browser even in Demo Mode.
- **Collaborative Editing (Both Modes):**
  - **Account-based sharing:** Owners can invite signed-in friends by email as `editor` or `viewer`.
  - **Shareable Edit Links:** Friends can open `#/list/<id>?share=<code>` and edit immediately without creating an account.
  - **Real-time sync & presence:** Changes broadcast instantly via Supabase Realtime, with live editor avatars in the header.
- **Sign in with Google & AniList:**
  - Google OAuth via Supabase Auth.
  - AniList OAuth 2.0 via the `anilist-auth` Edge Function (also supports linking AniList to an existing Google account to import private lists).

---

## Local Development

```bash
npm install
Copy-Item .env.example .env
# Edit .env with your Supabase URL, anon key, and AniList Client ID
npm run dev
```

---

## Free-Tier Setup Guide

### 1. Create a Supabase Project & Run the Migrations
1. Create a free project at [supabase.com](https://supabase.com).
2. Open **SQL Editor** and run **every** file in [`supabase/migrations/`](supabase/migrations) in number order, starting with `0001_init.sql`. The app needs all of them: later files add share links, saving of card moves, and security fixes.
   - Updating an existing project? Run only the files you haven't run yet, in the same order.
   - To check the result, run [`supabase/tests/rls_smoke.sql`](supabase/tests/rls_smoke.sql). It undoes its own changes, and a problem shows up as an error starting with `FAIL`.
3. Copy your credentials into `.env`:
   - `VITE_SUPABASE_URL` → **Project Settings → Data API** (Project URL)
   - `VITE_SUPABASE_ANON_KEY` → **Project Settings → API Keys** (Publishable / anon key)

### 2. Register an AniList API Client
1. Go to [anilist.co/settings/developer](https://anilist.co/settings/developer) and click **Create New Client**.
2. Set **Redirect URL** to:
   - Local dev: `http://localhost:5173/`
   - Production: `https://YOUR_USERNAME.github.io/SilverList/`
3. Copy your **Client ID** to `.env` as `VITE_ANILIST_CLIENT_ID`.
4. Keep your **Client Secret** private—only store it in Supabase Secrets below.

### 3. Deploy the Supabase Edge Function
You only need **one** Edge Function (`anilist-auth`), which handles AniList OAuth2 login and private list imports:

```bash
supabase login
supabase link --project-ref YOUR_PROJECT_REF

supabase secrets set ANILIST_CLIENT_ID=your_anilist_client_id
supabase secrets set ANILIST_CLIENT_SECRET=your_anilist_client_secret

supabase functions deploy anilist-auth --no-verify-jwt
```

### 4. Enable Google OAuth in Supabase
1. Create an OAuth 2.0 Client ID in [Google Cloud Console](https://console.cloud.google.com/apis/credentials).
2. Add your Supabase callback URL: `https://YOUR_PROJECT_REF.supabase.co/auth/v1/callback`.
3. In **Supabase Dashboard → Authentication → Providers → Google**, enable Google and paste your Client ID and Client Secret.
4. Under **Authentication → URL Configuration**, add your local and GitHub Pages URLs to **Redirect URLs**:
   - `http://localhost:5173/**`
   - `https://YOUR_USERNAME.github.io/SilverList/**`

### 5. Deploy to GitHub Pages
1. Push this repo to GitHub on the `main` branch.
2. In your GitHub repo go to **Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**.
3. Go to **Settings → Secrets and variables → Actions** and add:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `VITE_ANILIST_CLIENT_ID`
   - `VITE_ANILIST_REDIRECT_URI` (e.g. `https://YOUR_USERNAME.github.io/SilverList/`)
4. Every push to `main` builds and deploys automatically via [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml).
