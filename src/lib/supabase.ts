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

function createConfiguredClient(shareCode: string | null): SupabaseClient | null {
  if (!isSupabaseConfigured || !supabaseUrl || !supabaseAnonKey) return null;

  const headers: Record<string, string> = {};
  if (shareCode) {
    headers['x-share-code'] = shareCode;
  }

  return createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
    global: {
      headers,
    },
  });
}

export function getSupabase(): SupabaseClient | null {
  if (!isSupabaseConfigured) return null;
  if (!clientInstance) {
    clientInstance = createConfiguredClient(activeShareCode);
  }
  return clientInstance;
}

/**
 * Sets or clears the `x-share-code` header so friends opening a shareable edit link
 * pass Supabase RLS checks for that specific list without needing to sign in.
 */
export function setShareCodeHeader(shareCode: string | null): SupabaseClient | null {
  if (shareCode === activeShareCode && clientInstance) {
    return clientInstance;
  }
  activeShareCode = shareCode;
  clientInstance = createConfiguredClient(shareCode);
  return clientInstance;
}

export function getActiveShareCode(): string | null {
  return activeShareCode;
}
