# SilverList

A free, personal, collaborative anime tier list web app built with **Vite + React + TypeScript + Tailwind CSS**, **Supabase** (Postgres, Auth, Realtime, Edge Functions), and **GitHub Pages**.

## Features

- **Manual Tier List tab:** Import anime from MyAnimeList and drag-and-drop entries across custom tiers (add, rename, recolor, reorder, delete rows).
- **Auto-Score Tiers tab:** Import a MyAnimeList list and automatically bucket entries into tiers based on the user's profile scores (1–10 / unrated). You can also drag cards to override or click **Re-arrange by Score**.
- **Collaborative Editing (Both Modes):**
  - **Account-based sharing:** Owners can invite signed-in friends by email as `editor` or `viewer`.
  - **Shareable Edit Links:** Friends can open `#/list/<id>?share=<code>` and edit immediately without creating an account.
  - **Real-time sync & presence:** Changes broadcast instantly via Supabase Realtime, with live editor avatars in the header.
- **Sign in with Google & MyAnimeList:**
  - Google OAuth via Supabase Auth.
  - MyAnimeList OAuth 2.0 + PKCE via the `mal-auth` Edge Function (also supports linking MAL to an existing Google account to import private lists with `@me`).
- **Demo Mode fallback:** Runs locally in `localStorage` with a 12-anime sample pack until Supabase env vars are configured.

---

## Local Development

```bash
npm install
cp .env.example .env
# Edit .env with your Supabase URL, anon key, and MAL Client ID (optional for demo mode)
npm run dev
```

---

## Free-Tier Setup Guide

### 1. Create a Supabase Project & Run the Schema
1. Create a free project at [supabase.com](https://supabase.com).
2. Open **SQL Editor** and run [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql).
3. In **Project Settings → API**, copy your **Project URL** and **anon public key** into `.env`:
   ```env
   VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
   VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
   ```

### 2. Register a MyAnimeList API v2 App
1. Go to [myanimelist.net/apiconfig](https://myanimelist.net/apiconfig) and create an app.
2. Set **App Redirect URL** to:
   - Local dev: `http://localhost:5173/`
   - Production: `https://YOUR_USERNAME.github.io/SilverList/`
   *(You can register multiple URLs or update it when deploying.)*
3. Copy your **Client ID** to `.env` as `VITE_MAL_CLIENT_ID`.
4. Keep your **Client Secret** private—only store it in Supabase Secrets below.

### 3. Deploy the Supabase Edge Functions
Install the Supabase CLI, log in, and link your project:
```bash
supabase login
supabase link --project-ref YOUR_PROJECT_REF

supabase secrets set MAL_CLIENT_ID=your_mal_client_id
supabase secrets set MAL_CLIENT_SECRET=your_mal_client_secret

supabase functions deploy mal-proxy --no-verify-jwt
supabase functions deploy mal-auth --no-verify-jwt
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
   - `VITE_MAL_CLIENT_ID`
   - `VITE_MAL_REDIRECT_URI` (e.g. `https://YOUR_USERNAME.github.io/SilverList/`)
4. Every push to `main` builds and deploys automatically via [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml).

---

## Project Structure

```text
SilverList/
├── .github/workflows/deploy.yml   # GitHub Pages auto-deploy
├── supabase/
│   ├── migrations/0001_init.sql   # Schema, RLS policies, Realtime
│   └── functions/
│       ├── mal-proxy/index.ts     # CORS proxy for MAL API v2
│       └── mal-auth/index.ts      # MAL OAuth2 + PKCE -> Supabase session
└── src/
    ├── components/
    │   ├── AuthModal.tsx          # Google & MAL login
    │   ├── Header.tsx             # Mode tabs, list switcher, presence
    │   ├── ImportModal.tsx        # MAL username / @me / sample import
    │   ├── ShareModal.tsx         # Shareable edit links & email invites
    │   └── TierBoard.tsx          # Drag-and-drop board (@dnd-kit)
    ├── lib/
    │   ├── malAuth.ts             # PKCE flow helper
    │   ├── sampleData.ts          # Default tiers & sample anime
    │   ├── storage.ts             # Supabase + localStorage repository
    │   └── supabase.ts            # Client with x-share-code header
    ├── App.tsx
    └── types.ts
```
