import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { Loader2, Sparkles, CheckCircle2, AlertTriangle, Trash2 } from 'lucide-react';
import type {
  AniListAnimeEntry,
  AppTab,
  ListMode,
  PresenceMember,
  TierItem,
  TierList,
  TierRow,
  UserProfile,
} from './types';
import { Header } from './components/Header';
import { TierBoard } from './components/TierBoard';
import { WheelPage } from './components/WheelPage';
import { AuthModal } from './components/AuthModal';
import { ShareModal } from './components/ShareModal';
import { ImportModal } from './components/ImportModal';
import { AmbientBackdrop } from './components/AmbientBackdrop';
import { EdoCanvas } from './components/EdoCanvas';
import { emitCanvasBurst } from './lib/canvasFx';
import {
  isSoundMuted,
  playCascadeArrange,
  playImportSuccess,
  playTabSwitch,
  setSoundMuted,
  subscribeSoundMuted,
} from './lib/wheelSound';

const CurtainCallModal = lazy(() => import('./components/CurtainCallModal'));
import { getSupabase, isSupabaseConfigured, setShareCodeHeader } from './lib/supabase';
import { handleAniListOAuthCallbackIfPresent } from './lib/anilistAuth';
import {
  createTierList,
  declineLocalUpload,
  deleteTierList,
  deleteTierRow,
  fetchFullList,
  fetchMyLists,
  getUploadableLocalLists,
  importAnimeEntries,
  removeItem,
  saveItemsOrder,
  updateListMeta,
  uploadLocalList,
  upsertTier,
} from './lib/storage';
import { generateLocalId, matchTierIdForScore, TIER_COLOR_PRESETS } from './lib/sampleData';

interface ParsedHashRoute {
  isWheel: boolean;
  listId: string | null;
  shareCode: string | null;
}

function parseHashRoute(): ParsedHashRoute {
  const hash = window.location.hash; // e.g. #/list/<uuid>?share=<code> or #/wheel?items=...
  if (/^#\/wheel(?:\?.*)?$/.test(hash)) {
    return { isWheel: true, listId: null, shareCode: null };
  }
  const match = hash.match(/^#\/list\/([^?]+)(?:\?(.*))?$/);
  if (!match) return { isWheel: false, listId: null, shareCode: null };
  const params = new URLSearchParams(match[2] ?? '');
  return { isWheel: false, listId: match[1], shareCode: params.get('share') };
}

const PRESENCE_COLORS = ['#6366f1', '#ec4899', '#14b8a6', '#f59e0b', '#8b5cf6', '#06b6d4'];

const GINTAMA_EPISODE_SUBTITLES = [
  'EP. 087 — Watchlists Are Like Strawberry Milk: Ignore Them Too Long And They Go Sour',
  'EP. 142 — Never Trust Anyone Who Puts Gintama Below S-Tier',
  'EP. 204 — Even A Wooden Sword Can Rank Peak Fiction',
  'EP. 219 — Arguing Over B-Tier For Two Hours Is Still Technically Anime Night',
  'EP. 265 — The Wheel™ Knows Your Fate Before You Do',
  'EP. 308 — People Who Say "I\'ll Watch It Next Weekend" Never Actually Watch It',
  'EP. 316 — Sometimes A Show Starts In D-Tier And Ends Up Living Rent-Free In Your Head',
  'EP. 367 — Odd Jobs Never Refuse A Good Rewatch (Unless Rent Is Due)',
];

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'object' && err !== null && 'message' in err) {
    return String((err as { message: unknown }).message);
  }
  return fallback;
}

export function App() {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [lists, setLists] = useState<TierList[]>([]);
  const [activeMode, setActiveMode] = useState<ListMode>('manual');
  const [activeTab, setActiveTab] = useState<AppTab>(() =>
    parseHashRoute().isWheel ? 'wheel' : 'manual',
  );
  const [activeList, setActiveList] = useState<TierList | null>(null);
  const [tiers, setTiers] = useState<TierRow[]>([]);
  const [items, setItems] = useState<TierItem[]>([]);
  const [loadingList, setLoadingList] = useState(true);

  const [shareCodeInUrl, setShareCodeInUrl] = useState<string | null>(null);
  const [activeListIsCloud, setActiveListIsCloud] = useState(false);
  const [presenceMembers, setPresenceMembers] = useState<PresenceMember[]>([]);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [linkAniListOnly, setLinkAniListOnly] = useState(false);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [curtainCallOpen, setCurtainCallOpen] = useState(false);
  const [yatoMode, setYatoMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('silverlist_yato_mode') === '1';
    } catch {
      return false;
    }
  });
  const [soundMuted, setSoundMutedState] = useState<boolean>(() => isSoundMuted());

  useEffect(() => subscribeSoundMuted(setSoundMutedState), []);
  const [thermalPulse, setThermalPulse] = useState<{ key: number; kind: 'heat' | 'cool' } | null>(
    null,
  );
  const thermalTimerRef = useRef<number | null>(null);
  const [quoteIdx, setQuoteIdx] = useState<number>(() =>
    Math.floor(Math.random() * GINTAMA_EPISODE_SUBTITLES.length),
  );

  const clientIdRef = useRef<string>(generateLocalId().slice(0, 8));
  const channelRef = useRef<RealtimeChannel | null>(null);
  const uploadOfferedForRef = useRef<string | null>(null);
  const guestColorRef = useRef<string>(
    PRESENCE_COLORS[Math.floor(Math.random() * PRESENCE_COLORS.length)],
  );

  const showToast = useCallback((text: string, type: 'ok' | 'err' = 'ok') => {
    setToast({ text, type });
    setTimeout(() => setToast((cur) => (cur?.text === text ? null : cur)), 3200);
  }, []);

  // A list is "cloud" only if it was actually loaded from Supabase; a ?share= URL alone
  // must not make a localStorage-only list look live.
  const isCloud = useMemo(
    () => Boolean(isSupabaseConfigured && (activeList ? activeListIsCloud : profile)),
    [activeList, activeListIsCloud, profile],
  );

  const isOwner = useMemo(() => {
    if (!activeList) return false;
    if (!isCloud) return true;
    return Boolean(profile && activeList.owner_id === profile.id);
  }, [activeList, isCloud, profile]);

  const isGuestShareSession = useMemo(
    () => Boolean(isCloud && shareCodeInUrl && activeList && activeList.owner_id !== profile?.id),
    [isCloud, shareCodeInUrl, activeList, profile],
  );

  const readOnly = useMemo(() => {
    if (!isCloud || !activeList) return false;
    if (profile && activeList.owner_id === profile.id) return false;
    if (shareCodeInUrl && activeList.share_code === shareCodeInUrl) return false;
    if (profile) return false;
    return activeList.is_public;
  }, [isCloud, activeList, profile, shareCodeInUrl]);

  const loadProfile = useCallback(
    async (
      userId: string,
      email?: string | null,
      metadata?: Record<string, unknown> | null,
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
          (metadata?.anilist_username as string | undefined) ??
          email?.split('@')[0] ??
          'User';
        const metaAvatar =
          (metadata?.avatar_url as string | undefined) ??
          (metadata?.picture as string | undefined) ??
          null;
        const metaAniListId = metadata?.anilist_id ? Number(metadata.anilist_id) : null;
        const metaAniListUsername = (metadata?.anilist_username as string | undefined) ?? null;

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

  // 1. Initialize Auth & handle AniList OAuth callback
  useEffect(() => {
    let mounted = true;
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
      if (supabase) {
        const { data } = await supabase.auth.getSession();
        if (data.session?.user && mounted) {
          await loadProfile(
            data.session.user.id,
            data.session.user.email,
            data.session.user.user_metadata,
          );
        }

        supabase.auth.onAuthStateChange((_event, session) => {
          if (!mounted) return;
          if (session?.user) {
            loadProfile(
              session.user.id,
              session.user.email,
              session.user.user_metadata,
            );
          } else {
            setProfile(null);
          }
        });
      }

      if (mounted) setAuthReady(true);
    };

    init();
    return () => {
      mounted = false;
    };
  }, [loadProfile, showToast]);

  const openList = useCallback(
    async (listId: string, shareCode: string | null = null) => {
      setLoadingList(true);
      setShareCodeHeader(shareCode);
      try {
        const full = await fetchFullList(listId, shareCode);
        if (!full) {
          showToast('List not found or you do not have access.', 'err');
          setActiveList(null);
          setTiers([]);
          setItems([]);
          return;
        }
        setActiveList(full.list);
        setActiveListIsCloud(full.isCloud);
        setActiveMode(full.list.mode);
        setActiveTab(full.list.mode);
        setTiers(full.tiers);
        setItems(full.items);
      } finally {
        setLoadingList(false);
      }
    },
    [showToast],
  );

  // After sign-in, offer to move lists made while signed out into the account so they can be
  // shared. Returns old local id -> new cloud id for the lists that were uploaded.
  const offerLocalUpload = async (userId: string): Promise<Map<string, string>> => {
    const moved = new Map<string, string>();
    if (!isSupabaseConfigured || uploadOfferedForRef.current === userId) return moved;
    uploadOfferedForRef.current = userId; // StrictMode runs this effect twice in dev

    const local = getUploadableLocalLists();
    if (local.length === 0) return moved;
    const titles = local.map((l) => `• ${l.title}`).join('\n');
    if (
      !confirm(
        `These lists are saved only in this browser:\n${titles}\n\nUpload them to your account so you can share them with friends?`,
      )
    ) {
      declineLocalUpload(local.map((l) => l.id));
      return moved;
    }
    try {
      for (const l of local) moved.set(l.id, await uploadLocalList(l.id, userId));
      showToast(`Uploaded ${moved.size} list${moved.size === 1 ? '' : 's'} to your account`);
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to upload a list; it is still saved in this browser.'), 'err');
    }
    return moved;
  };

  // 2. Load lists & respond to hash route changes
  useEffect(() => {
    if (!authReady) return;
    let active = true;

    const loadInitial = async () => {
      setLoadingList(true);
      const route = parseHashRoute();
      setShareCodeInUrl(route.shareCode);
      setShareCodeHeader(route.shareCode);

      const moved = profile ? await offerLocalUpload(profile.id) : new Map<string, string>();
      const routeListId = route.listId ? (moved.get(route.listId) ?? route.listId) : null;
      if (routeListId && routeListId !== route.listId) {
        window.history.replaceState(null, '', `#/list/${routeListId}`);
      }

      const myLists = await fetchMyLists(profile?.id ?? null);
      if (!active) return;
      setLists(myLists);

      if (route.isWheel) {
        setActiveTab('wheel');
        setLoadingList(false);
      } else if (routeListId) {
        await openList(routeListId, route.shareCode);
      } else if (myLists.length > 0) {
        const preferred = myLists.find((l) => l.mode === activeMode) ?? myLists[0];
        await openList(preferred.id, null);
      } else {
        setLoadingList(false);
      }
    };

    loadInitial();

    const onHashChange = () => {
      const route = parseHashRoute();
      setShareCodeInUrl(route.shareCode);
      setShareCodeHeader(route.shareCode);
      if (route.isWheel) {
        setActiveTab('wheel');
      } else if (route.listId) {
        openList(route.listId, route.shareCode);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => {
      active = false;
      window.removeEventListener('hashchange', onHashChange);
    };
  }, [authReady, profile?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // 3. Supabase Realtime + Presence
  useEffect(() => {
    if (!isCloud || !activeList) {
      setPresenceMembers([]);
      return;
    }

    const supabase = getSupabase();
    if (!supabase) return;

    const channel = supabase.channel(`silverlist:${activeList.id}`, {
      config: { presence: { key: clientIdRef.current } },
    });

    // Peers announce saves over broadcast (not postgres_changes): Realtime's RLS check never
    // sees a guest's x-share-code header, so guests would miss DB change events. Each client
    // refetches with its own REST client, which does carry the share code. Broadcast doesn't
    // echo to the sender, so no self-echo guard is needed.
    channelRef.current = channel;
    channel
      // shortcut: a refetch that lands just after a local drag can briefly show the pre-drag
      // order on this screen (the DB is correct); add a local-edit counter guard if it's noticed.
      .on('broadcast', { event: 'changed' }, async () => {
        const [tiersRes, itemsRes] = await Promise.all([
          supabase.from('tiers').select('*').eq('list_id', activeList.id).order('position', { ascending: true }),
          supabase.from('tier_items').select('*').eq('list_id', activeList.id).order('position', { ascending: true }),
        ]);
        if (tiersRes.data) setTiers(tiersRes.data as TierRow[]);
        if (itemsRes.data) setItems(itemsRes.data as TierItem[]);
      })
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState<PresenceMember>();
        setPresenceMembers(Object.values(state).flat());
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await channel.track({
            clientId: clientIdRef.current,
            name: profile?.display_name ?? profile?.anilist_username ?? 'Guest',
            avatarUrl: profile?.avatar_url ?? null,
            isGuest: !profile,
            color: guestColorRef.current,
          });
        }
      });

    return () => {
      if (channelRef.current === channel) channelRef.current = null;
      supabase.removeChannel(channel);
    };
  }, [isCloud, activeList?.id, profile]);

  const handleTabChange = async (tab: AppTab) => {
    if (tab !== activeTab) {
      playTabSwitch();
    }
    setActiveTab(tab);
    if (tab === 'wheel') {
      if (!window.location.hash.startsWith('#/wheel')) {
        window.location.hash = '#/wheel';
      }
      return;
    }

    setActiveMode(tab);
    const matching = lists.find((l) => l.mode === tab);
    if (matching) {
      window.location.hash = `#/list/${matching.id}`;
      await openList(matching.id, null);
    } else {
      setActiveList(null);
      setTiers([]);
      setItems([]);
      window.location.hash = '';
    }
  };

  const handleSelectList = async (listId: string) => {
    window.location.hash = `#/list/${listId}`;
    await openList(listId, null);
  };

  const handleCreateList = async (mode: ListMode) => {
    const defaultTitle =
      mode === 'anilist_score' ? 'AniList Score Ranking' : 'New Anime Tier List';
    try {
      const full = await createTierList(defaultTitle, mode, profile?.id ?? null);
      setLists((prev) => [full.list, ...prev]);
      setActiveList(full.list);
      setActiveListIsCloud(full.isCloud);
      setActiveMode(mode);
      setActiveTab(mode);
      setTiers(full.tiers);
      setItems([]);
      window.location.hash = `#/list/${full.list.id}`;
      showToast(`Created "${full.list.title}"`);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : typeof err === 'object' && err !== null && 'message' in err
            ? String((err as { message: unknown }).message)
            : 'Failed to create tier list.';
      console.error('Failed to create tier list:', err);
      showToast(message, 'err');
    }
  };

  const handleDeleteList = async (listId: string) => {
    if (!confirm('Delete this tier list permanently?')) return;
    try {
      await deleteTierList(listId, isCloud);
      const remaining = lists.filter((l) => l.id !== listId);
      setLists(remaining);
      const sameModeRemaining = remaining.filter((l) => l.mode === activeMode);
      if (sameModeRemaining.length > 0) {
        await openList(sameModeRemaining[0].id, null);
        window.location.hash = `#/list/${sameModeRemaining[0].id}`;
      } else {
        setActiveList(null);
        setTiers([]);
        setItems([]);
        window.location.hash = '';
      }
      showToast('List deleted');
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to delete list.'), 'err');
    }
  };

  // Tell other open clients to refetch after a save has landed.
  const notifyPeers = () => {
    channelRef.current?.send({ type: 'broadcast', event: 'changed', payload: {} });
  };

  // Cloud saves send only the cards whose tier or position changed, so a stale copy of the
  // list can't overwrite moves other collaborators made. localStorage needs the full list.
  const persistItems = (nextItems: TierItem[]) => {
    const prevItems = items;
    let toSave = nextItems;
    if (isCloud) {
      const prevById = new Map(prevItems.map((i) => [i.id, i]));
      toSave = nextItems.filter((n) => {
        const p = prevById.get(n.id);
        return !p || p.tier_id !== n.tier_id || p.position !== n.position;
      });
      if (toSave.length === 0) return;
    }
    saveItemsOrder(toSave, isCloud).then(notifyPeers, (err) => {
      setItems(prevItems);
      showToast(getErrorMessage(err, 'Could not save your change, so it was undone.'), 'err');
    });
  };

  const handleItemsChange = (nextItems: TierItem[]) => {
    setItems(nextItems);
    persistItems(nextItems);
  };

  const handleDeleteItem = async (itemId: string) => {
    const prevItems = items;
    setItems((prev) => prev.filter((i) => i.id !== itemId));
    try {
      await removeItem(itemId, isCloud);
      notifyPeers();
    } catch (err) {
      setItems(prevItems);
      showToast(getErrorMessage(err, 'Failed to remove anime.'), 'err');
    }
  };

  const handleAddTier = async () => {
    if (!activeList) return;
    const newTier: TierRow = {
      id: generateLocalId(),
      list_id: activeList.id,
      label: 'New',
      color: TIER_COLOR_PRESETS[tiers.length % TIER_COLOR_PRESETS.length],
      position: tiers.length,
      score_min: null,
      score_max: null,
    };
    setTiers((prev) => [...prev, newTier]);
    // New tiers land at the bottom, usually off-screen: bring the row into view and flash it.
    requestAnimationFrame(() => {
      const row = document.querySelector<HTMLElement>(`[data-tier-row="${newTier.id}"]`);
      if (!row) return;
      const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      row.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
      row.classList.add('tier-row-added');
      row.addEventListener('animationend', () => row.classList.remove('tier-row-added'), { once: true });
    });
    try {
      const saved = await upsertTier(newTier, isCloud);
      setTiers((prev) => prev.map((t) => (t.id === newTier.id ? saved : t)));
      notifyPeers();
    } catch (err) {
      setTiers((prev) => prev.filter((t) => t.id !== newTier.id));
      showToast(getErrorMessage(err, 'Failed to add tier.'), 'err');
    }
  };

  const handleUpdateTier = async (updated: TierRow) => {
    const prevTiers = tiers;
    setTiers((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    try {
      await upsertTier(updated, isCloud);
      notifyPeers();
    } catch (err) {
      setTiers(prevTiers);
      showToast(getErrorMessage(err, 'Failed to update tier.'), 'err');
    }
  };

  const handleDeleteTier = async (tierId: string) => {
    if (!confirm('Remove this tier? Anime inside will move to the Unranked pool.')) return;
    const prevTiers = tiers;
    const prevItems = items;
    setTiers((prev) => prev.filter((t) => t.id !== tierId));
    setItems((prev) => prev.map((i) => (i.tier_id === tierId ? { ...i, tier_id: null } : i)));
    try {
      await deleteTierRow(tierId, isCloud);
      notifyPeers();
    } catch (err) {
      setTiers(prevTiers);
      setItems(prevItems);
      showToast(getErrorMessage(err, 'Failed to delete tier.'), 'err');
    }
  };

  const handleReorderTier = async (tierId: string, direction: 'up' | 'down') => {
    const idx = tiers.findIndex((t) => t.id === tierId);
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (idx === -1 || swapIdx < 0 || swapIdx >= tiers.length) return;

    const prevTiers = tiers;
    const next = [...tiers];
    [next[idx], next[swapIdx]] = [next[swapIdx], next[idx]];
    const normalized = next.map((t, i) => ({ ...t, position: i }));
    setTiers(normalized);
    try {
      await Promise.all([
        upsertTier(normalized[idx], isCloud),
        upsertTier(normalized[swapIdx], isCloud),
      ]);
      notifyPeers();
    } catch (err) {
      setTiers(prevTiers);
      showToast(getErrorMessage(err, 'Failed to reorder tiers.'), 'err');
    }
  };

  const handleAutoArrangeByScore = () => {
    const rearranged = items.map((item, idx) => ({
      ...item,
      tier_id: matchTierIdForScore(item.user_score, tiers),
      position: idx,
    }));
    setItems(rearranged);
    persistItems(rearranged);
    playCascadeArrange();
    showToast('Re-arranged anime by AniList profile scores!');
  };

  const handleImport = async (entries: AniListAnimeEntry[], sourceUsername: string | null) => {
    if (!activeList) return;
    const saved = await importAnimeEntries(
      activeList.id,
      entries,
      tiers,
      activeList.mode,
      isCloud,
    );
    setItems(saved);
    notifyPeers();
    if (sourceUsername) {
      await updateListMeta(activeList.id, { anilist_username: sourceUsername }, isCloud);
      setActiveList((prev) => (prev ? { ...prev, anilist_username: sourceUsername } : prev));
    }
    playImportSuccess();
    showToast(`Imported ${entries.length} anime from ${sourceUsername ?? 'AniList'}!`);
  };

  const handleTitleChange = (title: string) => {
    if (!activeList) return;
    setActiveList({ ...activeList, title });
    setLists((prev) => prev.map((l) => (l.id === activeList.id ? { ...l, title } : l)));
  };

  const handleTitleBlur = async () => {
    if (!activeList) return;
    const cleanTitle = activeList.title.trim() || 'Untitled Tier List';
    if (cleanTitle !== activeList.title) {
      handleTitleChange(cleanTitle);
    }
    try {
      await updateListMeta(activeList.id, { title: cleanTitle }, isCloud);
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to save list title.'), 'err');
    }
  };

  const handleToggleYatoMode = () => {
    setYatoMode((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('silverlist_yato_mode', next ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      if (thermalTimerRef.current !== null) {
        window.clearTimeout(thermalTimerRef.current);
      }
      setThermalPulse({ key: Date.now(), kind: next ? 'heat' : 'cool' });
      thermalTimerRef.current = window.setTimeout(() => setThermalPulse(null), 1350);
      emitCanvasBurst({
        x: window.innerWidth / 2,
        y: next ? window.innerHeight : 0,
        variant: 'mode-shift',
      });
      return next;
    });
  };

  const handleToggleSoundMuted = () => {
    const nextMuted = !soundMuted;
    setSoundMuted(nextMuted);
    if (!nextMuted) {
      playTabSwitch();
    }
  };

  const handleSignOut = async () => {
    const supabase = getSupabase();
    if (supabase) await supabase.auth.signOut();
    setProfile(null);
    showToast('Signed out');
  };

  return (
    <div
      data-theme={yatoMode ? 'yato' : 'silver'}
      className="silverlist-canvas min-h-screen text-slate-100"
    >
      <AmbientBackdrop yatoMode={yatoMode} thermalPulse={thermalPulse} />
      <EdoCanvas yatoMode={yatoMode} />

      {/* Vertical Japanese Manga-Spine Calligraphy Rail pinned along desktop left margin */}
      <aside
        aria-hidden="true"
        className="pointer-events-none fixed top-1/2 left-2.5 z-20 hidden -translate-y-1/2 flex-col items-center gap-3 select-none xl:flex"
      >
        <span
          className="h-14 w-[2px] rounded-full transition-colors duration-500"
          style={{
            background: 'linear-gradient(180deg, transparent, var(--sl-accent))',
          }}
        />
        <span
          className="tategaki-rail text-sm font-bold tracking-[0.35em] transition-colors duration-500"
          style={{
            color: yatoMode ? 'rgba(252, 165, 165, 0.45)' : 'rgba(186, 230, 253, 0.36)',
            textShadow: '0 0 18px var(--sl-accent-glow)',
          }}
        >
          {yatoMode ? '夜兎覚醒・吉原炎上' : '銀魂番付・万事屋'}
        </span>
        <span
          className="h-14 w-[2px] rounded-full transition-colors duration-500"
          style={{
            background: 'linear-gradient(180deg, var(--sl-accent), transparent)',
          }}
        />
      </aside>

      <Header
        activeTab={activeTab}
        onTabChange={handleTabChange}
        lists={lists}
        activeList={activeList}
        onSelectList={handleSelectList}
        onCreateList={handleCreateList}
        profile={profile}
        isCloud={isCloud}
        isGuestShareSession={isGuestShareSession}
        presenceMembers={presenceMembers}
        yatoMode={yatoMode}
        onToggleYatoMode={handleToggleYatoMode}
        soundMuted={soundMuted}
        onToggleSoundMuted={handleToggleSoundMuted}
        canOpenCurtainCall={Boolean(activeTab !== 'wheel' && activeList && items.length > 0)}
        onOpenCurtainCall={() => setCurtainCallOpen(true)}
        onOpenShare={() => setShareModalOpen(true)}
        onOpenAuth={() => {
          setLinkAniListOnly(false);
          setAuthModalOpen(true);
        }}
        onOpenLinkAniList={() => {
          setLinkAniListOnly(true);
          setAuthModalOpen(true);
        }}
        onSignOut={handleSignOut}
      />

      <main className="relative z-10 mx-auto w-full px-4 py-4 sm:px-8 lg:px-12 xl:px-16">
        <AnimatePresence mode="wait">
          {activeTab === 'wheel' ? (
            <motion.div
              key="tab-wheel"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            >
              <WheelPage
                profile={profile}
                yatoMode={yatoMode}
                onShowToast={showToast}
                onOpenLinkAniList={() => {
                  setLinkAniListOnly(true);
                  setAuthModalOpen(true);
                }}
              />
            </motion.div>
          ) : loadingList ? (
            <motion.div
              key="tab-loading"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="flex flex-col items-center justify-center py-24 text-slate-400"
            >
              <Loader2 className="mb-3 h-7 w-7 animate-spin text-sky-300" />
              <p className="text-sm">Loading tier list...</p>
            </motion.div>
          ) : activeList ? (
            <motion.div
              key={`tab-list-${activeList.id}`}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="space-y-3"
            >
              {/* Gintama Episode-Title-Card List Header */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="inline-grid max-w-full items-center">
                    <span
                      aria-hidden="true"
                      style={{ fontFamily: 'var(--font-display)' }}
                      className="invisible col-start-1 row-start-1 whitespace-pre px-1 text-2xl font-black uppercase tracking-tight sm:text-3xl"
                    >
                      {activeList.title || 'Untitled Tier List'}
                    </span>
                    <input
                      size={1}
                      value={activeList.title}
                      onChange={(e) => handleTitleChange(e.target.value)}
                      onBlur={handleTitleBlur}
                      disabled={readOnly}
                      style={{ fontFamily: 'var(--font-display)' }}
                      className="col-start-1 row-start-1 w-full min-w-0 bg-transparent px-1 text-2xl font-black uppercase tracking-tight text-white outline-none focus:rounded-lg focus:bg-[#0e121b] focus:ring-2 focus:ring-white/25 sm:text-3xl"
                    />
                  </div>
                  {!isGuestShareSession && lists.some((l) => l.mode === activeMode) && (
                    <button
                      onClick={() => handleDeleteList(activeList.id)}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-transparent px-2.5 py-1.5 text-xs font-semibold text-slate-500 transition hover:border-rose-500/35 hover:bg-rose-500/12 hover:text-rose-400"
                      title="Delete current list"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </button>
                  )}
                  {isGuestShareSession && (
                    <div className="inline-flex items-center gap-1.5 rounded-full border border-sky-300/35 bg-sky-400/10 px-3 py-1 text-xs font-medium text-sky-200">
                      <Sparkles className="h-3.5 w-3.5" />
                      Collaborative Guest Edit Mode
                    </div>
                  )}
                </div>

                {/* Clickable Gintama-Style Absurd Episode Title Tagline (untruncated!) */}
                <button
                  type="button"
                  onClick={() =>
                    setQuoteIdx((i) => (i + 1) % GINTAMA_EPISODE_SUBTITLES.length)
                  }
                  title="Click for another episode title"
                  className="hidden items-center gap-2 rounded-lg border border-white/[0.08] bg-[#0a0e18]/85 px-3.5 py-1.5 text-left transition hover:border-white/25 hover:bg-[#0e1422] lg:inline-flex"
                >
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{
                      backgroundColor: 'var(--sl-accent)',
                      boxShadow: '0 0 10px var(--sl-accent-glow)',
                    }}
                  />
                  <span
                    className="text-xs italic tracking-wide text-slate-300"
                    style={{ fontFamily: 'var(--font-serif-jp)' }}
                  >
                    {GINTAMA_EPISODE_SUBTITLES[quoteIdx]}
                  </span>
                </button>
              </div>

              <TierBoard
                mode={activeList.mode}
                tiers={tiers}
                items={items}
                onItemsChange={handleItemsChange}
                onDeleteItem={handleDeleteItem}
                onAddTier={handleAddTier}
                onUpdateTier={handleUpdateTier}
                onDeleteTier={handleDeleteTier}
                onReorderTier={handleReorderTier}
                onAutoArrangeByScore={handleAutoArrangeByScore}
                onOpenImport={() => setImportModalOpen(true)}
                readOnly={readOnly}
              />
            </motion.div>
          ) : (
            <motion.div
              key="tab-empty"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="manga-panel silver-top-hairline flex flex-col items-center justify-center rounded-2xl border-dashed py-24 text-center"
            >
              <h2
                style={{ fontFamily: 'var(--font-display)' }}
                className="text-xl font-black uppercase text-slate-100"
              >
                {activeMode === 'anilist_score'
                  ? 'No auto-score tier lists yet'
                  : 'No manual tier lists yet'}
              </h2>
              <p className="mt-1 max-w-sm text-sm text-slate-400">
                {activeMode === 'anilist_score'
                  ? 'Create an auto-score tier list to automatically rank anime by AniList score.'
                  : 'Create a manual tier list and import entries from AniList to drag into custom tiers.'}
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                {activeMode === 'manual' ? (
                  <button
                    onClick={() => handleCreateList('manual')}
                    className="btn-silver rounded-xl px-5 py-2.5 text-sm font-extrabold transition"
                  >
                    New Manual Tier List
                  </button>
                ) : (
                  <button
                    onClick={() => handleCreateList('anilist_score')}
                    className="btn-silver rounded-xl px-5 py-2.5 text-sm font-extrabold transition"
                  >
                    New Auto-Score Tier List
                  </button>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        linkModeOnly={linkAniListOnly}
      />

      <ShareModal
        isOpen={shareModalOpen}
        onClose={() => setShareModalOpen(false)}
        list={activeList}
        isOwner={isOwner}
        isCloud={isCloud}
        onListUpdated={(patch) =>
          setActiveList((prev) => (prev ? { ...prev, ...patch } : prev))
        }
      />

      <ImportModal
        isOpen={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        mode={activeList?.mode ?? activeMode}
        profile={profile}
        defaultUsername={activeList?.anilist_username}
        onImport={handleImport}
        onOpenLinkAniList={() => {
          setLinkAniListOnly(true);
          setAuthModalOpen(true);
        }}
      />

      {curtainCallOpen && activeList && (
        <Suspense fallback={null}>
          <CurtainCallModal
            isOpen={curtainCallOpen}
            onClose={() => setCurtainCallOpen(false)}
            listTitle={activeList.title}
            tiers={tiers}
            items={items}
            yatoMode={yatoMode}
            onToggleYatoMode={handleToggleYatoMode}
          />
        </Suspense>
      )}

      {toast && (
        <div
          className={`fixed right-5 bottom-5 z-50 flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-semibold shadow-2xl shadow-black/70 backdrop-blur-xl ${
            toast.type === 'ok'
              ? 'border-emerald-400/30 bg-[#0e121b]/95 text-emerald-300'
              : 'border-rose-400/30 bg-[#0e121b]/95 text-rose-300'
          }`}
        >
          {toast.type === 'ok' ? (
            <CheckCircle2 className="h-4 w-4" />
          ) : (
            <AlertTriangle className="h-4 w-4" />
          )}
          {toast.text}
        </div>
      )}
    </div>
  );
}

export default App;
