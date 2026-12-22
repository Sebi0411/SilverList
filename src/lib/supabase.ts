import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
    supabaseAnonKey &&
    !supabaseUrl.includes('YOUR_PROJECT_REF') &&
    !supabaseAnonKey.includes('YOUR_SUPABASE_ANON_KEY'),
);

let activeShareCode: string | null = null;
let clientInstance: SupabaseClient | null = null;

function createConfiguredClient(): SupabaseClient | null {
  if (!isSupabaseConfigured || !supabaseUrl || !supabaseAnonKey) return null;

  return createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
    global: {
      // Inject `x-share-code` dynamically on PostgREST calls so we only ever create one
      // Supabase client (avoiding competing token refreshes and dropped auth listeners).
      fetch: (input, init) => {
        const url =
          typeof input === 'string'
            ? input
            : input instanceof URL
              ? input.href
              : input.url;
        if (!activeShareCode || !url.includes('/rest/v1/')) {
          return fetch(input, init);
        }
        const headers = new Headers(
          init?.headers ?? (input instanceof Request ? input.headers : undefined),
        );
        headers.set('x-share-code', activeShareCode);
        return fetch(input, { ...init, headers });
      },
    },
  });
}

export function getSupabase(): SupabaseClient | null {
  if (!isSupabaseConfigured) return null;
  if (!clientInstance) {
    clientInstance = createConfiguredClient();
  }
  return clientInstance;
}

/**
 * Sets or clears the `x-share-code` header so friends opening a shareable edit link
 * pass Supabase RLS checks for that specific list without needing to sign in.
 */
export function setShareCodeHeader(shareCode: string | null): SupabaseClient | null {
  activeShareCode = shareCode;
  return getSupabase();
}

/** Edge Function failures hide the server's own message in `error.context`; dig it out for the user. */
export async function getFunctionErrorMessage(
  data: { error?: string } | null,
  error: unknown,
  fallback: string,
): Promise<string> {
  if (data?.error) return data.error;
  if (!(error instanceof Error)) return fallback;
  if ('context' in error && error.context instanceof Response) {
    try {
      const body = await error.context.json();
      if (body?.error) return String(body.error);
    } catch {
      // ignore parse failure
    }
  }
  return error.message;
}

export function getActiveShareCode(): string | null {
  return activeShareCode;
}
