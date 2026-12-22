// Supabase Edge Function: anilist-auth
// Handles AniList OAuth 2.0 login, account linking, and authenticated private list import.
// Note: Public AniList anime lists are fetched directly from the browser (AniList GraphQL supports CORS!).
// Deploy: supabase functions deploy anilist-auth --no-verify-jwt
// Secrets:
//   supabase secrets set ANILIST_CLIENT_ID=your_client_id
//   supabase secrets set ANILIST_CLIENT_SECRET=your_client_secret

import { createClient } from 'npm:@supabase/supabase-js@^2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const ANILIST_GRAPHQL = 'https://graphql.anilist.co';

const VIEWER_QUERY = `
  query {
    Viewer {
      id
      name
      avatar {
        large
        medium
      }
    }
  }
`;

const MY_LIST_QUERY = `
  query ($userId: Int, $status: MediaListStatus) {
    MediaListCollection(userId: $userId, type: ANIME, status: $status) {
      lists {
        entries {
          score(format: POINT_10)
          status
          progress
          media {
            id
            episodes
            title {
              english
              romaji
              native
            }
            coverImage {
              extraLarge
              large
              medium
            }
          }
        }
      }
    }
  }
`;

interface AniListTokenResponse {
  token_type: string;
  expires_in: number;
  access_token: string;
}

interface AniListViewerResponse {
  data?: {
    Viewer?: {
      id: number;
      name: string;
      avatar?: { large?: string; medium?: string };
    };
  };
  errors?: Array<{ message: string }>;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const body = (await req.json()) as {
      action?: 'auth' | 'my_list';
      code?: string;
      redirectUri?: string;
      linkToCurrentUser?: boolean;
      status?: string;
    };

    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY');

    if (!supabaseUrl || !serviceRoleKey || !supabaseAnonKey) {
      return Response.json(
        { error: 'Server is missing required Supabase secrets.' },
        { status: 500, headers: corsHeaders },
      );
    }

    // Action: Fetch the signed-in user's own AniList (supports private lists)
    if (body.action === 'my_list') {
      const authHeader = req.headers.get('Authorization');
      if (!authHeader) {
        return Response.json(
          { error: 'Sign in with AniList to import your personal list.' },
          { status: 401, headers: corsHeaders },
        );
      }

      const userClient = createClient(supabaseUrl, supabaseAnonKey, {
        global: { headers: { Authorization: authHeader } },
      });
      const { data: userData, error: userErr } = await userClient.auth.getUser();
      if (userErr || !userData.user) {
        return Response.json({ error: 'Invalid session.' }, { status: 401, headers: corsHeaders });
      }

      const adminClient = createClient(supabaseUrl, serviceRoleKey);
      const { data: tokenRow, error: tokenErr } = await adminClient
        .from('anilist_tokens')
        .select('access_token, anilist_id, anilist_username')
        .eq('user_id', userData.user.id)
        .single();

      if (tokenErr || !tokenRow?.access_token) {
        return Response.json(
          { error: 'No AniList account linked. Sign in with AniList first.' },
          { status: 400, headers: corsHeaders },
        );
      }

      const variables: Record<string, unknown> = { userId: Number(tokenRow.anilist_id) };
      if (body.status && body.status !== 'all') {
        variables.status = body.status.toUpperCase();
      }

      const gqlRes = await fetch(ANILIST_GRAPHQL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: `Bearer ${tokenRow.access_token}`,
        },
        body: JSON.stringify({ query: MY_LIST_QUERY, variables }),
      });

      const gqlData = await gqlRes.json();
      if (!gqlRes.ok || gqlData.errors) {
        const msg = gqlData.errors?.[0]?.message ?? `AniList API error (${gqlRes.status})`;
        return Response.json({ error: msg }, { status: 400, headers: corsHeaders });
      }

      const seen = new Set<number>();
      const items = [];
      for (const list of gqlData.data?.MediaListCollection?.lists ?? []) {
        for (const entry of list.entries ?? []) {
          const media = entry.media;
          if (!media || seen.has(media.id)) continue;
          seen.add(media.id);
          items.push({
            anilist_id: media.id,
            title: media.title?.english || media.title?.romaji || media.title?.native || 'Untitled',
            cover_url: media.coverImage?.extraLarge || media.coverImage?.large || media.coverImage?.medium || null,
            user_score: Math.floor(Number(entry.score ?? 0)),
            watch_status: String(entry.status ?? 'UNKNOWN').toLowerCase(),
            episodes_watched: Number(entry.progress ?? 0),
            total_episodes: Number(media.episodes ?? 0),
          });
        }
      }

      return Response.json(
        { items, count: items.length, username: tokenRow.anilist_username },
        { status: 200, headers: corsHeaders },
      );
    }

    // Default Action: OAuth2 code exchange -> AniList Viewer -> Supabase Auth session
    const { code, redirectUri, linkToCurrentUser } = body;
    if (!code || !redirectUri) {
      return Response.json(
        { error: 'Missing OAuth code or redirectUri.' },
        { status: 400, headers: corsHeaders },
      );
    }

    const clientId = Deno.env.get('ANILIST_CLIENT_ID');
    const clientSecret = Deno.env.get('ANILIST_CLIENT_SECRET');
    if (!clientId || !clientSecret) {
      return Response.json(
        { error: 'Server is missing ANILIST_CLIENT_ID or ANILIST_CLIENT_SECRET.' },
        { status: 500, headers: corsHeaders },
      );
    }

    // 1. Exchange code for AniList access token
    const tokenRes = await fetch('https://anilist.co/api/v2/oauth/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        grant_type: 'authorization_code',
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        code,
      }),
    });

    if (!tokenRes.ok) {
      const errText = await tokenRes.text();
      return Response.json(
        { error: `AniList token exchange failed (${tokenRes.status}): ${errText}` },
        { status: 400, headers: corsHeaders },
      );
    }

    const tokenData = (await tokenRes.json()) as AniListTokenResponse;

    // 2. Fetch AniList Viewer profile
    const viewerRes = await fetch(ANILIST_GRAPHQL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${tokenData.access_token}`,
      },
      body: JSON.stringify({ query: VIEWER_QUERY }),
    });

    const viewerJson = (await viewerRes.json()) as AniListViewerResponse;
    const viewer = viewerJson.data?.Viewer;
    if (!viewerRes.ok || !viewer) {
      const msg = viewerJson.errors?.[0]?.message ?? 'Failed to fetch AniList profile.';
      return Response.json({ error: msg }, { status: 400, headers: corsHeaders });
    }

    const avatarUrl = viewer.avatar?.large ?? viewer.avatar?.medium ?? null;
    const expiresAt = new Date(Date.now() + (tokenData.expires_in ?? 31536000) * 1000).toISOString();
    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    // Optional: Link AniList to already-authenticated Google/Email Supabase user
    if (linkToCurrentUser) {
      const authHeader = req.headers.get('Authorization');
      if (!authHeader) {
        return Response.json(
          { error: 'Must be signed in to link AniList.' },
          { status: 401, headers: corsHeaders },
        );
      }

      const userClient = createClient(supabaseUrl, supabaseAnonKey, {
        global: { headers: { Authorization: authHeader } },
      });
      const { data: userData, error: userErr } = await userClient.auth.getUser();
      if (userErr || !userData.user) {
        return Response.json({ error: 'Invalid session.' }, { status: 401, headers: corsHeaders });
      }

      const userId = userData.user.id;

      // Check before saving anything: a second token row would hijack the other user's AniList login.
      const { data: otherOwner, error: ownerErr } = await adminClient
        .from('anilist_tokens')
        .select('user_id')
        .eq('anilist_id', viewer.id)
        .neq('user_id', userId)
        .limit(1)
        .maybeSingle();
      if (ownerErr) {
        return Response.json(
          { error: `Failed to check AniList account: ${ownerErr.message}` },
          { status: 500, headers: corsHeaders },
        );
      }
      if (otherOwner) {
        return Response.json(
          {
            error: `AniList account "${viewer.name}" already has its own SilverList login. Sign out and sign in with AniList to use it.`,
          },
          { status: 409, headers: corsHeaders },
        );
      }

      const { error: tokenSaveErr } = await adminClient.from('anilist_tokens').upsert({
        user_id: userId,
        anilist_id: viewer.id,
        anilist_username: viewer.name,
        access_token: tokenData.access_token,
        expires_at: expiresAt,
        updated_at: new Date().toISOString(),
      });
      if (tokenSaveErr) {
        return Response.json(
          { error: `Failed to save AniList token: ${tokenSaveErr.message}` },
          { status: 500, headers: corsHeaders },
        );
      }

      const existingAppMeta =
        (userData.user.app_metadata as Record<string, unknown> | undefined) ?? {};
      const { error: metaErr } = await adminClient.auth.admin.updateUserById(userId, {
        app_metadata: {
          ...existingAppMeta,
          anilist_id: String(viewer.id),
          anilist_username: viewer.name,
        },
      });
      if (metaErr) {
        return Response.json(
          { error: `Failed to update AniList account link: ${metaErr.message}` },
          { status: 500, headers: corsHeaders },
        );
      }

      const { error: profileErr } = await adminClient
        .from('profiles')
        .update({
          anilist_id: viewer.id,
          anilist_username: viewer.name,
          avatar_url: userData.user.user_metadata?.avatar_url ?? avatarUrl,
          updated_at: new Date().toISOString(),
        })
        .eq('id', userId);
      if (profileErr) {
        return Response.json(
          { error: `Failed to update profile: ${profileErr.message}` },
          { status: 500, headers: corsHeaders },
        );
      }

      return Response.json(
        {
          linked: true,
          anilist_username: viewer.name,
          anilist_id: viewer.id,
          avatar_url: avatarUrl,
        },
        { status: 200, headers: corsHeaders },
      );
    }

    // 3. Create or reuse a Supabase Auth user for this AniList account.
    // SECURITY: Look up existing ownership ONLY from service-role-only `anilist_tokens`
    // (never `profiles` or user-editable `user_metadata`).
    const syntheticEmail = `anilist_${viewer.id}@anilist.silverlist.local`;
    const userMetadata = {
      name: viewer.name,
      full_name: viewer.name,
      avatar_url: avatarUrl,
      provider: 'anilist',
    };
    const anilistAppMeta = {
      anilist_id: String(viewer.id),
      anilist_username: viewer.name,
    };

    const { data: existingToken } = await adminClient
      .from('anilist_tokens')
      .select('user_id')
      .eq('anilist_id', viewer.id)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    let targetUserId: string | null = null;
    let targetEmail: string = syntheticEmail;
    let existingAppMeta: Record<string, unknown> = {};

    if (existingToken?.user_id) {
      const { data: existingUserRes } = await adminClient.auth.admin.getUserById(
        existingToken.user_id,
      );
      if (existingUserRes?.user) {
        targetUserId = existingUserRes.user.id;
        targetEmail = existingUserRes.user.email ?? syntheticEmail;
        existingAppMeta =
          (existingUserRes.user.app_metadata as Record<string, unknown> | undefined) ?? {};
      }
    }

    if (!targetUserId) {
      const { data: created, error: createError } = await adminClient.auth.admin.createUser({
        email: syntheticEmail,
        email_confirm: true,
        user_metadata: userMetadata,
        app_metadata: {
          ...anilistAppMeta,
          provider: 'anilist',
        },
      });

      if (createError) {
        const { data: linkAttempt, error: linkErr } = await adminClient.auth.admin.generateLink({
          type: 'magiclink',
          email: syntheticEmail,
        });
        const attemptAppMeta =
          (linkAttempt?.user?.app_metadata as Record<string, unknown> | undefined) ?? {};
        const isOwnedSyntheticAccount =
          attemptAppMeta.provider === 'anilist' ||
          attemptAppMeta.anilist_id === String(viewer.id);

        if (linkErr || !linkAttempt.user || !isOwnedSyntheticAccount) {
          return Response.json(
            { error: `Failed to create Supabase user for AniList: ${createError.message}` },
            { status: 500, headers: corsHeaders },
          );
        }
        targetUserId = linkAttempt.user.id;
        targetEmail = linkAttempt.user.email ?? syntheticEmail;
        existingAppMeta = attemptAppMeta;
      } else {
        targetUserId = created.user.id;
        targetEmail = syntheticEmail;
        existingAppMeta = { provider: 'anilist' };
      }
    }

    const updatePayload: {
      app_metadata: Record<string, unknown>;
      user_metadata?: Record<string, unknown>;
    } = {
      app_metadata: {
        ...existingAppMeta,
        ...anilistAppMeta,
      },
    };
    // Only refresh user_metadata for synthetic AniList accounts so linked Google profiles aren't overwritten.
    if (targetEmail === syntheticEmail) {
      updatePayload.user_metadata = userMetadata;
    }

    const { error: metaErr } = await adminClient.auth.admin.updateUserById(
      targetUserId,
      updatePayload,
    );
    if (metaErr) {
      return Response.json(
        { error: `Failed to update AniList account metadata: ${metaErr.message}` },
        { status: 500, headers: corsHeaders },
      );
    }

    const { error: tokenSaveErr } = await adminClient.from('anilist_tokens').upsert({
      user_id: targetUserId,
      anilist_id: viewer.id,
      anilist_username: viewer.name,
      access_token: tokenData.access_token,
      expires_at: expiresAt,
      updated_at: new Date().toISOString(),
    });
    if (tokenSaveErr) {
      return Response.json(
        { error: `Failed to save AniList token: ${tokenSaveErr.message}` },
        { status: 500, headers: corsHeaders },
      );
    }

    // 4. Generate one-time magiclink token_hash so client gets a real Supabase session
    const { data: linkData, error: linkError } = await adminClient.auth.admin.generateLink({
      type: 'magiclink',
      email: targetEmail,
    });

    if (linkError || !linkData.properties?.hashed_token) {
      return Response.json(
        { error: `Failed to create session: ${linkError?.message ?? 'missing token'}` },
        { status: 500, headers: corsHeaders },
      );
    }

    return Response.json(
      {
        token_hash: linkData.properties.hashed_token,
        email: targetEmail,
        anilist_username: viewer.name,
        anilist_id: viewer.id,
        avatar_url: avatarUrl,
      },
      { status: 200, headers: corsHeaders },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unexpected server error';
    return Response.json({ error: message }, { status: 500, headers: corsHeaders });
  }
});
