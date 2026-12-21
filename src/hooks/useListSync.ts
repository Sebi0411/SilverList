import { useCallback, useEffect, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import type { PresenceMember, TierItem, TierList, TierRow, UserProfile } from '../types';
import { getSupabase } from '../lib/supabase';
import { generateLocalId } from '../lib/sampleData';

const PRESENCE_COLORS = ['#6366f1', '#ec4899', '#14b8a6', '#f59e0b', '#8b5cf6', '#06b6d4'];
const EMPTY_MEMBERS: PresenceMember[] = [];

interface UseListSyncOptions {
  isCloud: boolean;
  activeListId: string | null;
  profile: UserProfile | null;
  onRemoteListPatch: (listId: string, patch: Pick<TierList, 'title' | 'is_public'>) => void;
  onRemoteTiers: (tiers: TierRow[]) => void;
  onRemoteItems: (items: TierItem[]) => void;
}

/**
 * Manages the per-list Supabase Realtime broadcast + Presence channel.
 * Depends only on primitive identity values so hourly token refreshes don't flicker presence.
 */
export function useListSync({
  isCloud,
  activeListId,
  profile,
  onRemoteListPatch,
  onRemoteTiers,
  onRemoteItems,
}: UseListSyncOptions) {
  const [presenceMembers, setPresenceMembers] = useState<PresenceMember[]>([]);
  const clientIdRef = useRef<string>(generateLocalId().slice(0, 8));
  const channelRef = useRef<RealtimeChannel | null>(null);
  const guestColorRef = useRef<string | null>(null);

  const callbacksRef = useRef({ onRemoteListPatch, onRemoteTiers, onRemoteItems });
  useEffect(() => {
    callbacksRef.current = { onRemoteListPatch, onRemoteTiers, onRemoteItems };
  }, [onRemoteListPatch, onRemoteTiers, onRemoteItems]);

  const presenceUserId = profile?.id ?? null;
  const presenceDisplayName = profile?.display_name ?? profile?.anilist_username ?? 'Guest';
  const presenceAvatarUrl = profile?.avatar_url ?? null;

  useEffect(() => {
    if (!isCloud || !activeListId) {
      return;
    }

    const supabase = getSupabase();
    if (!supabase) return;

    if (!guestColorRef.current) {
      guestColorRef.current = PRESENCE_COLORS[Math.floor(Math.random() * PRESENCE_COLORS.length)];
    }
    const memberColor = guestColorRef.current;

    const channel = supabase.channel(`silverlist:${activeListId}`, {
      config: { presence: { key: clientIdRef.current } },
    });

    // Peers announce saves over broadcast (not postgres_changes): Realtime's RLS check never
    // sees a guest's x-share-code header, so guests would miss DB change events. Each client
    // refetches with its own REST client, which does carry the share code. Broadcast doesn't
    // echo to the sender, so no self-echo guard is needed.
    channelRef.current = channel;
    channel
      .on('broadcast', { event: 'changed' }, async () => {
        const [listRes, tiersRes, itemsRes] = await Promise.all([
          supabase.from('tier_lists').select('title, is_public').eq('id', activeListId).maybeSingle(),
          supabase.from('tiers').select('*').eq('list_id', activeListId).order('position', { ascending: true }),
          supabase.from('tier_items').select('*').eq('list_id', activeListId).order('position', { ascending: true }),
        ]);
        if (listRes.data) {
          callbacksRef.current.onRemoteListPatch(
            activeListId,
            listRes.data as Pick<TierList, 'title' | 'is_public'>,
          );
        }
        if (tiersRes.data) callbacksRef.current.onRemoteTiers(tiersRes.data as TierRow[]);
        if (itemsRes.data) callbacksRef.current.onRemoteItems(itemsRes.data as TierItem[]);
      })
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState<PresenceMember>();
        setPresenceMembers(Object.values(state).flat());
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await channel.track({
            clientId: clientIdRef.current,
            name: presenceDisplayName,
            avatarUrl: presenceAvatarUrl,
            isGuest: !presenceUserId,
            color: memberColor,
          });
        }
      });

    return () => {
      if (channelRef.current === channel) channelRef.current = null;
      void supabase.removeChannel(channel);
    };
  }, [isCloud, activeListId, presenceUserId, presenceDisplayName, presenceAvatarUrl]);

  const notifyPeers = useCallback(() => {
    void channelRef.current?.send({ type: 'broadcast', event: 'changed', payload: {} });
  }, []);

  return {
    presenceMembers: isCloud && activeListId ? presenceMembers : EMPTY_MEMBERS,
    notifyPeers,
  };
}
