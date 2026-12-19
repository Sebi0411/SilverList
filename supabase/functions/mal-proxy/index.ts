// Supabase Edge Function: mal-proxy
// Proxies MyAnimeList API v2 requests with CORS headers and keeps MAL_CLIENT_ID secret.
// Deploy: supabase functions deploy mal-proxy --no-verify-jwt
// Secret: supabase secrets set MAL_CLIENT_ID=your_client_id

import { createClient } from 'npm:@supabase/supabase-js@^2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-share-code',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

interface MalAnimeNode {
  node: {
    id: number;
    title: string;
    main_picture?: {
      medium?: string;
      large?: string;
    };
    num_episodes?: number;
  };
  list_status?: {
    status?: string;
    score?: number;
    num_episodes_watched?: number;
  };
}

interface MalListResponse {
  data: MalAnimeNode[];
  paging?: {
    next?: string;
  };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const body = await req.json();
    const { username, useMe, status, limit = 100 } = body as {
      username?: string;
      useMe?: boolean;
      status?: string;
      limit?: number;
    };

    const malClientId = Deno.env.get('MAL_CLIENT_ID');
    if (!malClientId) {
      return Response.json(
        { error: 'Server missing MAL_CLIENT_ID secret.' },
        { status: 500, headers: corsHeaders },
      );
    }

    const headers: Record<string, string> = {};
    let targetPath = '';

    if (useMe) {
      const authHeader = req.headers.get('Authorization');
      if (!authHeader) {
        return Response.json(
          { error: 'Sign in with MyAnimeList to import your personal @me list.' },
          { status: 401, headers: corsHeaders },
        );
      }

      const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
      const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
      const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

      const userClient = createClient(supabaseUrl, supabaseAnonKey, {
        global: { headers: { Authorization: authHeader } },
      });
      const { data: userData, error: userError } = await userClient.auth.getUser();
      if (userError || !userData.user) {
        return Response.json(
          { error: 'Invalid session. Please sign in again.' },
          { status: 401, headers: corsHeaders },
        );
      }

      const adminClient = createClient(supabaseUrl, serviceRoleKey);
      const { data: tokenRow, error: tokenError } = await adminClient
        .from('mal_tokens')
        .select('access_token, mal_username')
        .eq('user_id', userData.user.id)
        .single();

      if (tokenError || !tokenRow?.access_token) {
        return Response.json(
          { error: 'No MyAnimeList account linked. Sign in with MyAnimeList first.' },
          { status: 400, headers: corsHeaders },
        );
      }

      headers['Authorization'] = `Bearer ${tokenRow.access_token}`;
      targetPath = 'users/@me/animelist';
    } else {
      const cleanUsername = (username ?? '').trim();
      if (!cleanUsername || !/^[a-zA-Z0-9_-]{2,32}$/.test(cleanUsername)) {
        return Response.json(
          { error: 'Please provide a valid MyAnimeList username.' },
          { status: 400, headers: corsHeaders },
        );
      }
      headers['X-MAL-CLIENT-ID'] = malClientId;
      targetPath = `users/${encodeURIComponent(cleanUsername)}/animelist`;
    }

    const params = new URLSearchParams({
      fields: 'list_status,num_episodes',
      limit: String(Math.min(Math.max(Number(limit) || 100, 1), 1000)),
      sort: 'list_score',
      nsfw: 'true',
    });
    if (status && status !== 'all') {
      params.set('status', status);
    }

    const allItems: MalAnimeNode[] = [];
    let nextUrl: string | null = `https://api.myanimelist.net/v2/${targetPath}?${params.toString()}`;
    let pageCount = 0;

    while (nextUrl && pageCount < 5) {
      pageCount += 1;
      const malRes = await fetch(nextUrl, { method: 'GET', headers });

      if (!malRes.ok) {
        const errText = await malRes.text();
        if (malRes.status === 404) {
          return Response.json(
            { error: `MyAnimeList user "${username}" was not found.` },
            { status: 404, headers: corsHeaders },
          );
        }
        if (malRes.status === 403) {
          return Response.json(
            { error: 'This MyAnimeList list is private. Sign in with MAL to import your own private list.' },
            { status: 403, headers: corsHeaders },
          );
        }
        return Response.json(
          { error: `MAL API error (${malRes.status}): ${errText}` },
          { status: malRes.status, headers: corsHeaders },
        );
      }

      const payload = (await malRes.json()) as MalListResponse;
      if (Array.isArray(payload.data)) {
        allItems.push(...payload.data);
      }
      nextUrl = payload.paging?.next ?? null;
    }

    const normalized = allItems.map((entry) => ({
      mal_id: entry.node.id,
      title: entry.node.title,
      cover_url: entry.node.main_picture?.large ?? entry.node.main_picture?.medium ?? null,
      user_score: entry.list_status?.score ?? 0,
      watch_status: entry.list_status?.status ?? 'unknown',
      episodes_watched: entry.list_status?.num_episodes_watched ?? 0,
      total_episodes: entry.node.num_episodes ?? 0,
    }));

    return Response.json(
      { items: normalized, count: normalized.length },
      { status: 200, headers: corsHeaders },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unexpected server error';
    return Response.json({ error: message }, { status: 500, headers: corsHeaders });
  }
});
