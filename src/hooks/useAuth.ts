import { useCallback, useEffect, useRef, useState } from 'react';
import type { UserProfile } from '../types';
import { getSupabase, isSupabaseConfigured } from '../lib/supabase';
import { consumeOAuthReturnHash, handleAniListOAuthCallbackIfPresent } from '../lib/anilistAuth';

interface UseAuthOptions {
  showToast: (text: string, type?: 'ok' | 'err') => void;
}

export function useAuth({ showToast }: UseAuthOptions) {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const profileIdRef = useRef<string | null>(null);

  useEffect(() => {
    profileIdRef.current = profile?.id ?? null;
  }, [profile?.id]);

  const loadProfile = useCallback(
    async (
      userId: string,
      email?: string | null,
      metadata?: Record<string, unknown> | null,
      appMetadata?: Record<string, unknown> | null,
    ) => {
      const supabase = getSupabase();
      if (!supabase) return;
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle();

      if (error) {
        console.error('Failed to load profile:', error);
      }

      if (data) {
        setProfile({ ...(data as UserProfile), email });
      } else {
        const metaName =
          (metadata?.full_name as string | undefined) ??
          (metadata?.name as string | undefined) ??
          (appMetadata?.anilist_username as string | undefined) ??
          email?.split('@')[0] ??
          'User';
        const metaAvatar =
          (metadata?.avatar_url as string | undefined) ??
          (metadata?.picture as string | undefined) ??
          null;
        const metaAniListId = appMetadata?.anilist_id ? Number(appMetadata.anilist_id) : null;
        const metaAniListUsername = (appMetadata?.anilist_username as string | undefined) ?? null;

        setProfile({
          id: userId,
          display_name: metaName,
          avatar_url: metaAvatar,
          anilist_id: metaAniListId,
          anilist_username: metaAniListUsername,
          email,
        });
      }
    },
    [],
  );

  useEffect(() => {
    let mounted = true;
    let authSubscription: { unsubscribe: () => void } | null = null;

    const init = async () => {
      if (!isSupabaseConfigured) {
        if (mounted) setAuthReady(true);
        return;
      }

      const callbackResult = await handleAniListOAuthCallbackIfPresent();
      if (callbackResult.handled && mounted) {
        if (callbackResult.error) {
          showToast(callbackResult.error, 'err');
        } else if (callbackResult.linked) {
          showToast(`Linked AniList account: ${callbackResult.anilistUsername}`);
        } else {
          showToast(`Signed in as ${callbackResult.anilistUsername} via AniList!`);
        }
      }

      const supabase = getSupabase();
      if (supabase && mounted) {
        const { data } = await supabase.auth.getSession();
        if (data.session?.user && mounted) {
          profileIdRef.current = data.session.user.id;
          await loadProfile(
            data.session.user.id,
            data.session.user.email,
            data.session.user.user_metadata,
            data.session.user.app_metadata,
          );
        }

        if (mounted) {
          const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
            if (!mounted) return;
            // Token refreshes don't change the user's identity or profile.
            if (event === 'TOKEN_REFRESHED') return;
            if (session?.user) {
              profileIdRef.current = session.user.id;
              void loadProfile(
                session.user.id,
                session.user.email,
                session.user.user_metadata,
                session.user.app_metadata,
              );
            } else {
              profileIdRef.current = null;
              setProfile(null);
            }
          });
          authSubscription = authListener.subscription;
        }
      }

      // Restore any in-app route (e.g. a shared list link) stashed before an OAuth redirect.
      const returnHash = consumeOAuthReturnHash();
      if (
        returnHash &&
        !window.location.hash.startsWith('#/list/') &&
        !window.location.hash.startsWith('#/wheel')
      ) {
        window.history.replaceState(null, '', returnHash);
      }

      if (mounted) setAuthReady(true);
    };

    void init();
    return () => {
      mounted = false;
      authSubscription?.unsubscribe();
    };
  }, [loadProfile, showToast]);

  const handleSignOut = useCallback(async () => {
    const supabase = getSupabase();
    if (supabase) await supabase.auth.signOut();
    setProfile(null);
    showToast('Signed out');
  }, [showToast]);

  return { profile, authReady, profileIdRef, handleSignOut };
}
