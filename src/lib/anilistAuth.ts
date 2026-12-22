import { getFunctionErrorMessage, getSupabase } from './supabase';

const OAUTH_STATE_KEY = 'silverlist_anilist_oauth_state';
const OAUTH_MODE_KEY = 'silverlist_anilist_oauth_mode';
const OAUTH_RETURN_HASH_KEY = 'silverlist_oauth_return_hash';

/** Save the current in-app hash route (e.g. #/list/<id>?share=<code>) before an OAuth redirect. */
export function stashOAuthReturnHash(): void {
  try {
    const hash = window.location.hash;
    if (hash.startsWith('#/list/') || hash.startsWith('#/wheel')) {
      sessionStorage.setItem(OAUTH_RETURN_HASH_KEY, hash);
    }
  } catch {
    // Ignore storage errors
  }
}

/** Consume and return any stashed in-app hash route from before an OAuth redirect. */
export function consumeOAuthReturnHash(): string | null {
  try {
    const saved = sessionStorage.getItem(OAUTH_RETURN_HASH_KEY);
    if (saved) sessionStorage.removeItem(OAUTH_RETURN_HASH_KEY);
    return saved;
  } catch {
    return null;
  }
}

export const anilistClientId = (import.meta.env.VITE_ANILIST_CLIENT_ID as string | undefined) ?? '';

export const isAniListOAuthConfigured = Boolean(
  anilistClientId && !anilistClientId.includes('YOUR_ANILIST_CLIENT_ID'),
);

export function getAniListRedirectUri(): string {
  const configured = import.meta.env.VITE_ANILIST_REDIRECT_URI as string | undefined;
  if (configured && configured.trim().length > 0) return configured.trim();
  return `${window.location.origin}${window.location.pathname}`;
}

function generateState(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Starts AniList OAuth 2.0 Authorization Code flow.
 */
export function startAniListOAuth(mode: 'login' | 'link' = 'login'): void {
  if (!isAniListOAuthConfigured) {
    throw new Error('VITE_ANILIST_CLIENT_ID is not configured yet.');
  }

  const state = generateState();
  const redirectUri = getAniListRedirectUri();

  stashOAuthReturnHash();
  sessionStorage.setItem(OAUTH_STATE_KEY, state);
  sessionStorage.setItem(OAUTH_MODE_KEY, mode);

  const params = new URLSearchParams({
    client_id: anilistClientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    state,
  });

  window.location.assign(`https://anilist.co/api/v2/oauth/authorize?${params.toString()}`);
}

export interface AniListCallbackResult {
  handled: boolean;
  linked?: boolean;
  anilistUsername?: string;
  error?: string;
}

/**
 * Checks if the current URL contains an AniList OAuth callback (`?code=...&state=...`).
 * Exchanges the code via the `anilist-auth` Supabase Edge Function and establishes a real Supabase session.
 */
export async function handleAniListOAuthCallbackIfPresent(): Promise<AniListCallbackResult> {
  const url = new URL(window.location.href);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const oauthError = url.searchParams.get('error');

  if (!code && !oauthError) {
    return { handled: false };
  }

  const expectedState = sessionStorage.getItem(OAUTH_STATE_KEY);
  const mode = (sessionStorage.getItem(OAUTH_MODE_KEY) as 'login' | 'link' | null) ?? 'login';

  // Ignore callbacks that don't belong to AniList (e.g. Supabase Google OAuth redirects)
  if (!expectedState) {
    return { handled: false };
  }

  url.searchParams.delete('code');
  url.searchParams.delete('state');
  url.searchParams.delete('error');
  url.searchParams.delete('error_description');
  window.history.replaceState({}, document.title, `${url.pathname}${url.search}${url.hash}`);

  sessionStorage.removeItem(OAUTH_STATE_KEY);
  sessionStorage.removeItem(OAUTH_MODE_KEY);

  if (oauthError) {
    return { handled: true, error: `AniList login canceled: ${oauthError}` };
  }

  if (state !== expectedState) {
    return { handled: true, error: 'Invalid OAuth state parameter. Please try signing in again.' };
  }

  const supabase = getSupabase();
  if (!supabase) {
    return { handled: true, error: 'Supabase is not configured. Cannot complete AniList sign-in.' };
  }

  const { data, error } = await supabase.functions.invoke('anilist-auth', {
    body: {
      action: 'auth',
      code,
      redirectUri: getAniListRedirectUri(),
      linkToCurrentUser: mode === 'link',
    },
  });

  if (error || data?.error) {
    return {
      handled: true,
      error: await getFunctionErrorMessage(data, error, 'Failed to verify AniList login.'),
    };
  }

  if (mode === 'link') {
    return {
      handled: true,
      linked: true,
      anilistUsername: data.anilist_username,
    };
  }

  if (!data?.token_hash) {
    return { handled: true, error: 'Server did not return a session token.' };
  }

  const { error: otpError } = await supabase.auth.verifyOtp({
    token_hash: data.token_hash,
    type: 'magiclink',
  });

  if (otpError) {
    return { handled: true, error: `Failed to start session: ${otpError.message}` };
  }

  return {
    handled: true,
    anilistUsername: data.anilist_username,
  };
}
