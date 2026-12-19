// Supabase Edge Function: mal-auth
// Handles MyAnimeList OAuth 2.0 + PKCE (plain) login & account linking.
// Deploy: supabase functions deploy mal-auth --no-verify-jwt
// Secrets:
//   supabase secrets set MAL_CLIENT_ID=your_client_id
//   supabase secrets set MAL_CLIENT_SECRET=your_client_secret  (optional for PKCE public apps)

import { createClient } from 'npm:@supabase/supabase-js@^2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

interface MalTokenResponse {
  token_type: string;
  expires_in: number;
  access_token: string;
  refresh_token?: string;
}

interface MalMeResponse {
  id: number;
  name: string;
  picture?: string;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const { code, codeVerifier, redirectUri, linkToCurrentUser } = (await req.json()) as {
      code?: string;
      codeVerifier?: string;
      redirectUri?: string;
      linkToCurrentUser?: boolean;
    };

    if (!code || !codeVerifier) {
      return Response.json(
        { error: 'Missing OAuth code or PKCE codeVerifier.' },
        { status: 400, headers: corsHeaders },
      );
    }

    const malClientId = Deno.env.get('MAL_CLIENT_ID');
    const malClientSecret = Deno.env.get('MAL_CLIENT_SECRET');
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY');

    if (!malClientId || !supabaseUrl || !serviceRoleKey || !supabaseAnonKey) {
      return Response.json(
        { error: 'Server is missing required MAL or Supabase secrets.' },
        { status: 500, headers: corsHeaders },
      );
    }

    // 1. Exchange authorization code for MAL tokens
    const form = new URLSearchParams({
      client_id: malClientId,
      grant_type: 'authorization_code',
      code,
      code_verifier: codeVerifier,
    });
    if (malClientSecret) {
      form.set('client_secret', malClientSecret);
    }
    if (redirectUri) {
      form.set('redirect_uri', redirectUri);
    }

    const tokenRes = await fetch('https://myanimelist.net/v1/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
    });

    if (!tokenRes.ok) {
      const errText = await tokenRes.text();
      return Response.json(
        { error: `MAL token exchange failed (${tokenRes.status}): ${errText}` },
        { status: 400, headers: corsHeaders },
      );
    }

    const tokenData = (await tokenRes.json()) as MalTokenResponse;

    // 2. Fetch MAL user profile (@me)
    const meRes = await fetch('https://api.myanimelist.net/v2/users/@me?fields=id,name,picture', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });

    if (!meRes.ok) {
      const errText = await meRes.text();
      return Response.json(
        { error: `Failed to fetch MAL profile (${meRes.status}): ${errText}` },
        { status: 400, headers: corsHeaders },
      );
    }

    const malUser = (await meRes.json()) as MalMeResponse;
    const adminClient = createClient(supabaseUrl, serviceRoleKey);
    const expiresAt = new Date(Date.now() + (tokenData.expires_in ?? 2678400) * 1000).toISOString();

    // Optional: Link MAL to an already-authenticated Google/Email Supabase user
    if (linkToCurrentUser) {
      const authHeader = req.headers.get('Authorization');
      if (!authHeader) {
        return Response.json(
          { error: 'Must be signed in to link MyAnimeList.' },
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
      await adminClient.from('mal_tokens').upsert({
        user_id: userId,
        mal_id: malUser.id,
        mal_username: malUser.name,
        access_token: tokenData.access_token,
        refresh_token: tokenData.refresh_token ?? null,
        expires_at: expiresAt,
        updated_at: new Date().toISOString(),
      });

      await adminClient
        .from('profiles')
        .update({
          mal_id: malUser.id,
          mal_username: malUser.name,
          avatar_url: userData.user.user_metadata?.avatar_url ?? malUser.picture ?? null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', userId);

      return Response.json(
        { linked: true, mal_username: malUser.name, mal_id: malUser.id, avatar_url: malUser.picture ?? null },
        { status: 200, headers: corsHeaders },
      );
    }

    // 3. Sign in / sign up a dedicated Supabase Auth user for this MAL account
    const syntheticEmail = `mal_${malUser.id}@mal.silverlist.local`;
    const userMetadata = {
      name: malUser.name,
      full_name: malUser.name,
      avatar_url: malUser.picture ?? null,
      mal_id: String(malUser.id),
      mal_username: malUser.name,
      provider: 'myanimelist',
    };

    const { data: existingProfile } = await adminClient
      .from('profiles')
      .select('id')
      .eq('mal_id', malUser.id)
      .maybeSingle();

    let targetUserId = existingProfile?.id ?? null;

    if (!targetUserId) {
      const { data: created, error: createError } = await adminClient.auth.admin.createUser({
        email: syntheticEmail,
        email_confirm: true,
        user_metadata: userMetadata,
      });

      if (createError) {
        // User may already exist in auth.users even if profile row was missing
        const { data: linkAttempt, error: linkErr } = await adminClient.auth.admin.generateLink({
          type: 'magiclink',
          email: syntheticEmail,
        });
        if (linkErr || !linkAttempt.user) {
          return Response.json(
            { error: `Failed to create Supabase user for MAL account: ${createError.message}` },
            { status: 500, headers: corsHeaders },
          );
        }
        targetUserId = linkAttempt.user.id;
      } else {
        targetUserId = created.user.id;
      }
    }

    await adminClient.auth.admin.updateUserById(targetUserId, {
      user_metadata: userMetadata,
    });

    await adminClient.from('mal_tokens').upsert({
      user_id: targetUserId,
      mal_id: malUser.id,
      mal_username: malUser.name,
      access_token: tokenData.access_token,
      refresh_token: tokenData.refresh_token ?? null,
      expires_at: expiresAt,
      updated_at: new Date().toISOString(),
    });

    // 4. Generate a one-time magiclink token_hash so client can establish a real Supabase session
    const { data: linkData, error: linkError } = await adminClient.auth.admin.generateLink({
      type: 'magiclink',
      email: syntheticEmail,
    });

    if (linkError || !linkData.properties?.hashed_token) {
      return Response.json(
        { error: `Failed to create session link: ${linkError?.message ?? 'missing token'}` },
        { status: 500, headers: corsHeaders },
      );
    }

    return Response.json(
      {
        token_hash: linkData.properties.hashed_token,
        email: syntheticEmail,
        mal_username: malUser.name,
        mal_id: malUser.id,
        avatar_url: malUser.picture ?? null,
      },
      { status: 200, headers: corsHeaders },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unexpected server error';
    return Response.json({ error: message }, { status: 500, headers: corsHeaders });
  }
});
