import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import type { PresenceMember, TierItem, TierList, TierRow, UserProfile } from '../types';
import { getSupabase } from '../lib/supabase';
import { generateLocalId } from '../lib/sampleData';
import { fetchAllItems } from '../lib/storage';
import { createSyncGate } from '../lib/syncGate';

const PRESENCE_COLORS = ['#6366f1', '#ec4899', '#14b8a6', '#f59e0b', '#8b5cf6', '#06b6d4'];
const EMPTY_MEMBERS: PresenceMember[] = [];

interface UseListSyncOptions {
  isCloud: boolean;
  activeListId: string | null;
  profile: UserProfile | null;
  /** The three callbacks must be stable: a new one would reset the sync gate. */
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

  const gate = useMemo(
    () =>
      createSyncGate(async () => {
        const supabase = isCloud && activeListId ? getSupabase() : null;
        if (!supabase || !activeListId) return null;
        const [listRes, tiersRes, items] = await Promise.all([
          supabase.from('tier_lists').select('title, is_public').eq('id', activeListId).maybeSingle(),
          supabase.from('tiers').select('*').eq('list_id', activeListId).order('position', { ascending: true }),
          fetchAllItems(supabase, activeListId),
        ]);
        if (listRes.error || tiersRes.error) return null;
        return () => {
          if (listRes.data) {
            onRemoteListPatch(activeListId, listRes.data as Pick<TierList, 'title' | 'is_public'>);
          }
          onRemoteTiers(tiersRes.data as TierRow[]);
          onRemoteItems(items);
        };
      }),
    [isCloud, activeListId, onRemoteListPatch, onRemoteTiers, onRemoteItems],
  );
  useEffect(() => {
    gate.start();
    return gate.stop;
  }, [gate]);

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
    let wasSubscribed = false;
    channel
      .on('broadcast', { event: 'changed' }, () => void gate.reload())
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState<PresenceMember>();
        setPresenceMembers(Object.values(state).flat());
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          // Subscribed again after a dropped connection: peers' changes in between were missed.
          if (wasSubscribed) void gate.reload();
          wasSubscribed = true;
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
  }, [gate, isCloud, activeListId, presenceUserId, presenceDisplayName, presenceAvatarUrl]);

  const notifyPeers = useCallback(() => {
    void channelRef.current?.send({ type: 'broadcast', event: 'changed', payload: {} });
  }, []);

  return {
    presenceMembers: isCloud && activeListId ? presenceMembers : EMPTY_MEMBERS,
    notifyPeers,
    holdUpdates: gate.hold,
    runSave: gate.runSave,
    isStale: gate.isStale,
  };
}
