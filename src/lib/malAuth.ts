import { getSupabase } from './supabase';

const PKCE_VERIFIER_KEY = 'silverlist_mal_pkce_verifier';
const PKCE_STATE_KEY = 'silverlist_mal_oauth_state';
const PKCE_MODE_KEY = 'silverlist_mal_oauth_mode';

export const malClientId = (import.meta.env.VITE_MAL_CLIENT_ID as string | undefined) ?? '';

export const isMalOAuthConfigured = Boolean(
  malClientId && !malClientId.includes('YOUR_MAL_CLIENT_ID'),
);

export function getMalRedirectUri(): string {
  const configured = import.meta.env.VITE_MAL_REDIRECT_URI as string | undefined;
  if (configured && configured.trim().length > 0) return configured.trim();
  return `${window.location.origin}${window.location.pathname}`;
}

function generateRandomString(length: number): string {
  const charset = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~';
  const randomValues = new Uint8Array(length);
  crypto.getRandomValues(randomValues);
  return Array.from(randomValues, (v) => charset[v % charset.length]).join('');
}

/**
 * Starts MyAnimeList OAuth 2.0 + PKCE (`plain` challenge method, which MAL supports natively).
 */
export function startMalOAuth(mode: 'login' | 'link' = 'login'): void {
  if (!isMalOAuthConfigured) {
    throw new Error('VITE_MAL_CLIENT_ID is not configured yet.');
  }

  const codeVerifier = generateRandomString(64);
  const state = generateRandomString(24);
  const redirectUri = getMalRedirectUri();

  sessionStorage.setItem(PKCE_VERIFIER_KEY, codeVerifier);
  sessionStorage.setItem(PKCE_STATE_KEY, state);
  sessionStorage.setItem(PKCE_MODE_KEY, mode);

  const params = new URLSearchParams({
    response_type: 'code',
    client_id: malClientId,
    code_challenge: codeVerifier,
    code_challenge_method: 'plain',
    state,
    redirect_uri: redirectUri,
  });

  window.location.assign(`https://myanimelist.net/v1/oauth2/authorize?${params.toString()}`);
}

export interface MalCallbackResult {
  handled: boolean;
  linked?: boolean;
  malUsername?: string;
  error?: string;
}

/**
 * Checks if the current page URL contains a MAL OAuth callback (`?code=...&state=...`).
 * Exchanges the code via the `mal-auth` Supabase Edge Function and establishes a real Supabase session.
 */
export async function handleMalOAuthCallbackIfPresent(): Promise<MalCallbackResult> {
  const url = new URL(window.location.href);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const oauthError = url.searchParams.get('error');

  if (!code && !oauthError) {
    return { handled: false };
  }

  const expectedState = sessionStorage.getItem(PKCE_STATE_KEY);
  const codeVerifier = sessionStorage.getItem(PKCE_VERIFIER_KEY);
  const mode = (sessionStorage.getItem(PKCE_MODE_KEY) as 'login' | 'link' | null) ?? 'login';

  // Ignore callbacks that don't belong to MAL (e.g. Supabase Google OAuth redirects)
  if (!expectedState || !codeVerifier) {
    return { handled: false };
  }

  // Clean query params from URL while preserving hash route
  url.searchParams.delete('code');
  url.searchParams.delete('state');
  url.searchParams.delete('error');
  url.searchParams.delete('message');
  window.history.replaceState({}, document.title, `${url.pathname}${url.search}${url.hash}`);

  sessionStorage.removeItem(PKCE_VERIFIER_KEY);
  sessionStorage.removeItem(PKCE_STATE_KEY);
  sessionStorage.removeItem(PKCE_MODE_KEY);

  if (oauthError) {
    return { handled: true, error: `MyAnimeList login canceled: ${oauthError}` };
  }

  if (state !== expectedState) {
    return { handled: true, error: 'Invalid OAuth state parameter. Please try signing in again.' };
  }

  const supabase = getSupabase();
  if (!supabase) {
    return { handled: true, error: 'Supabase is not configured. Cannot complete MAL sign-in.' };
  }

  const { data, error } = await supabase.functions.invoke('mal-auth', {
    body: {
      code,
      codeVerifier,
      redirectUri: getMalRedirectUri(),
      linkToCurrentUser: mode === 'link',
    },
  });

  if (error || data?.error) {
    return {
      handled: true,
      error: data?.error ?? error?.message ?? 'Failed to verify MyAnimeList login.',
    };
  }

  if (mode === 'link') {
    return {
      handled: true,
      linked: true,
      malUsername: data.mal_username,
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
    malUsername: data.mal_username,
  };
}
