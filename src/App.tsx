import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { RealtimeChannel } from '@supabase/supabase-js';
import {
  Loader2,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Trash2,
  UploadCloud,
  Undo2,
  X,
} from 'lucide-react';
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
const WheelPage = lazy(() =>
  import('./components/WheelPage').then((m) => ({ default: m.WheelPage })),
);
import { getSupabase, isSupabaseConfigured, setShareCodeHeader } from './lib/supabase';
import { consumeOAuthReturnHash, handleAniListOAuthCallbackIfPresent } from './lib/anilistAuth';
import {
  addAnimeToListsUnranked,
  addSingleAnimeItem,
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
  upsertTiers,
  type AniListSearchResult,
} from './lib/storage';
import {
  generateLocalId,
  matchTierIdForScore,
  reconcileDefaultScoreTiers,
  TIER_COLOR_PRESETS,
} from './lib/sampleData';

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

const LIST_ORDER_KEY_PREFIX = 'silverlist_list_order_v1:';

function getListOrderKey(userId: string | null | undefined): string {
  return `${LIST_ORDER_KEY_PREFIX}${userId ?? 'local'}`;
}

function readSavedListOrder(userId: string | null | undefined): string[] {
  try {
    const raw = localStorage.getItem(getListOrderKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function saveListOrder(listsToSave: TierList[], userId: string | null | undefined): void {
  try {
    localStorage.setItem(
      getListOrderKey(userId),
      JSON.stringify(listsToSave.map((l) => l.id)),
    );
  } catch {
    // Ignore storage quota errors
  }
}

function applySavedListOrder(fetched: TierList[], userId: string | null | undefined): TierList[] {
  const savedIds = readSavedListOrder(userId);
  if (savedIds.length === 0) return fetched;
  const rank = new Map(savedIds.map((id, idx) => [id, idx]));
  return [...fetched].sort((a, b) => {
    const ra = rank.get(a.id);
    const rb = rank.get(b.id);
    if (ra !== undefined && rb !== undefined) return ra - rb;
    if (ra !== undefined) return 1; // Newly created/unranked lists sit at the front
    if (rb !== undefined) return -1;
    return 0;
  });
}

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
  const [listLoadError, setListLoadError] = useState<string | null>(null);

  const [shareCodeInUrl, setShareCodeInUrl] = useState<string | null>(null);
  const [activeListIsCloud, setActiveListIsCloud] = useState(false);
  const [activeListCanEdit, setActiveListCanEdit] = useState(true);
  const [presenceMembers, setPresenceMembers] = useState<PresenceMember[]>([]);
  const [toast, setToast] = useState<{
    id: number;
    type: 'ok' | 'err';
    text: string;
    action?: { label: string; onClick: () => void };
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const profileIdRef = useRef<string | null>(null);
  profileIdRef.current = profile?.id ?? null;
  const itemsRef = useRef<TierItem[]>(items);
  itemsRef.current = items;

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [linkAniListOnly, setLinkAniListOnly] = useState(false);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [curtainCallOpen, setCurtainCallOpen] = useState(false);
  const [pendingLocalUploads, setPendingLocalUploads] = useState<TierList[]>([]);
  const [uploadingLocalLists, setUploadingLocalLists] = useState(false);
  const [confirmDeleteListId, setConfirmDeleteListId] = useState<string | null>(null);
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
  const guestColorRef = useRef<string>(
    PRESENCE_COLORS[Math.floor(Math.random() * PRESENCE_COLORS.length)],
  );

  const showToast = useCallback(
    (
      text: string,
      type: 'ok' | 'err' = 'ok',
      action?: { label: string; onClick: () => void },
    ) => {
      const id = Date.now() + Math.random();
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      setToast({ id, text, type, action });
      toastTimerRef.current = window.setTimeout(() => {
        setToast((cur) => (cur?.id === id ? null : cur));
        toastTimerRef.current = null;
      }, action ? 5500 : 3200);
    },
    [],
  );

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
    return !activeListCanEdit;
  }, [isCloud, activeList, profile, shareCodeInUrl, activeListCanEdit]);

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
          profileIdRef.current = data.session.user.id;
          await loadProfile(
            data.session.user.id,
            data.session.user.email,
            data.session.user.user_metadata,
          );
        }

        supabase.auth.onAuthStateChange((_event, session) => {
          if (!mounted) return;
          if (session?.user) {
            profileIdRef.current = session.user.id;
            loadProfile(
              session.user.id,
              session.user.email,
              session.user.user_metadata,
            );
          } else {
            profileIdRef.current = null;
            setProfile(null);
          }
        });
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

    init();
    return () => {
      mounted = false;
    };
  }, [loadProfile, showToast]);

  const openList = useCallback(
    async (listId: string, shareCode: string | null = null) => {
      setLoadingList(true);
      setListLoadError(null);
      setShareCodeHeader(shareCode);
      try {
        const full = await fetchFullList(listId, shareCode, profileIdRef.current);
        if (!full) {
          setListLoadError(
            'This list could not be opened — it may have been deleted, made private, or its share link was reset.',
          );
          showToast('List not found or you do not have access.', 'err');
          setActiveList(null);
          setActiveListCanEdit(false);
          setTiers([]);
          setItems([]);
          return;
        }
        setActiveList(full.list);
        setActiveListIsCloud(full.isCloud);
        setActiveListCanEdit(full.canEdit);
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

  // Reset inline delete-list confirmation when switching lists or after a short timeout.
  useEffect(() => {
    setConfirmDeleteListId(null);
  }, [activeList?.id]);

  useEffect(() => {
    if (!confirmDeleteListId) return;
    const timer = window.setTimeout(() => setConfirmDeleteListId(null), 4000);
    return () => window.clearTimeout(timer);
  }, [confirmDeleteListId]);

  const handleUploadPendingLocalLists = async () => {
    if (!profile || pendingLocalUploads.length === 0 || uploadingLocalLists) return;
    setUploadingLocalLists(true);
    const moved = new Map<string, string>();
    const failed: TierList[] = [];
    let firstError: unknown = null;

    for (const localList of pendingLocalUploads) {
      try {
        const newId = await uploadLocalList(localList.id, profile.id);
        moved.set(localList.id, newId);
      } catch (err) {
        failed.push(localList);
        if (!firstError) firstError = err;
      }
    }

    setPendingLocalUploads(failed);

    if (moved.size > 0) {
      const myLists = applySavedListOrder(await fetchMyLists(profile.id), profile.id);
      setLists(myLists);

      const activeMovedId = activeList ? moved.get(activeList.id) : undefined;
      if (activeMovedId) {
        window.history.replaceState(null, '', `#/list/${activeMovedId}`);
        await openList(activeMovedId, null);
      } else if (!activeList && activeTab !== 'wheel' && myLists.length > 0) {
        const preferred = myLists.find((l) => l.mode === activeMode) ?? myLists[0];
        window.history.replaceState(null, '', `#/list/${preferred.id}`);
        await openList(preferred.id, null);
      }

      showToast(`Uploaded ${moved.size} list${moved.size === 1 ? '' : 's'} to your account`);
    }

    if (firstError) {
      showToast(
        getErrorMessage(firstError, 'Failed to upload a list; it is still saved in this browser.'),
        'err',
      );
    }

    setUploadingLocalLists(false);
  };

  const handleDismissPendingLocalUploads = () => {
    if (pendingLocalUploads.length === 0) return;
    declineLocalUpload(pendingLocalUploads.map((l) => l.id));
    setPendingLocalUploads([]);
  };

  const handleUploadSingleLocalList = async (listId: string) => {
    if (!profile) return;
    const newId = await uploadLocalList(listId, profile.id);
    setPendingLocalUploads((prev) => prev.filter((l) => l.id !== listId));
    const myLists = applySavedListOrder(await fetchMyLists(profile.id), profile.id);
    setLists(myLists);
    window.history.replaceState(null, '', `#/list/${newId}`);
    await openList(newId, null);
    showToast('Uploaded list to your account');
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

      if (profile && isSupabaseConfigured) {
        setPendingLocalUploads(getUploadableLocalLists());
      } else {
        setPendingLocalUploads([]);
      }

      const routeListId = route.listId;
      const myLists = applySavedListOrder(await fetchMyLists(profile?.id ?? null), profile?.id ?? null);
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
        const [listRes, tiersRes, itemsRes] = await Promise.all([
          supabase.from('tier_lists').select('title, is_public').eq('id', activeList.id).maybeSingle(),
          supabase.from('tiers').select('*').eq('list_id', activeList.id).order('position', { ascending: true }),
          supabase.from('tier_items').select('*').eq('list_id', activeList.id).order('position', { ascending: true }),
        ]);
        if (listRes.data) {
          const patch = listRes.data as Pick<TierList, 'title' | 'is_public'>;
          setActiveList((prev) => (prev && prev.id === activeList.id ? { ...prev, ...patch } : prev));
          setLists((prev) => prev.map((l) => (l.id === activeList.id ? { ...l, ...patch } : l)));
        }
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
    setListLoadError(null);
    if (tab === 'wheel') {
      if (!window.location.hash.startsWith('#/wheel')) {
        window.location.hash = '#/wheel';
      }
      return;
    }

    setActiveMode(tab);
    const matching = lists.find((l) => l.mode === tab);
    if (matching) {
      const targetHash = `#/list/${matching.id}`;
      if (window.location.hash !== targetHash) {
        window.location.hash = targetHash;
      } else {
        setShareCodeInUrl(null);
        await openList(matching.id, null);
      }
    } else {
      setShareCodeInUrl(null);
      setShareCodeHeader(null);
      setActiveList(null);
      setTiers([]);
      setItems([]);
      window.location.hash = '';
    }
  };

  const handleSelectList = async (listId: string) => {
    setListLoadError(null);
    const targetHash = `#/list/${listId}`;
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    } else {
      setShareCodeInUrl(null);
      await openList(listId, null);
    }
  };

  const handleReorderLists = (mode: ListMode, orderedIds: string[]) => {
    setLists((prev) => {
      const byId = new Map(prev.map((l) => [l.id, l]));
      const reorderedModeLists = orderedIds
        .map((id) => byId.get(id))
        .filter((l): l is TierList => Boolean(l));
      let cursor = 0;
      const next = prev.map((l) => (l.mode === mode ? (reorderedModeLists[cursor++] ?? l) : l));
      saveListOrder(next, profile?.id ?? null);
      return next;
    });
  };

  const handleCreateList = async (mode: ListMode) => {
    const defaultTitle =
      mode === 'anilist_score' ? 'AniList Score Ranking' : 'New Anime Tier List';
    try {
      const full = await createTierList(defaultTitle, mode, profile?.id ?? null);
      setListLoadError(null);
      setShareCodeInUrl(null);
      setShareCodeHeader(null);
      setLists((prev) => {
        const next = [full.list, ...prev];
        saveListOrder(next, profile?.id ?? null);
        return next;
      });
      setActiveList(full.list);
      setActiveListIsCloud(full.isCloud);
      setActiveListCanEdit(full.canEdit);
      setActiveMode(mode);
      setActiveTab(mode);
      setTiers(full.tiers);
      setItems([]);
      window.history.replaceState(null, '', `#/list/${full.list.id}`);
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
    setConfirmDeleteListId(null);
    try {
      await deleteTierList(listId, isCloud);
      const remaining = lists.filter((l) => l.id !== listId);
      setLists(remaining);
      saveListOrder(remaining, profile?.id ?? null);
      const sameModeRemaining = remaining.filter((l) => l.mode === activeMode);
      if (sameModeRemaining.length > 0) {
        window.history.replaceState(null, '', `#/list/${sameModeRemaining[0].id}`);
        await openList(sameModeRemaining[0].id, null);
      } else {
        setActiveList(null);
        setTiers([]);
        setItems([]);
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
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
    const deletedTier = tiers.find((t) => t.id === tierId);
    if (!deletedTier) return;

    const prevTiers = tiers;
    const prevItems = items;
    const affectedItems = items.filter((i) => i.tier_id === tierId);
    const affectedById = new Map(affectedItems.map((i) => [i.id, i]));
    const cloudAtDelete = isCloud;

    setTiers((prev) => prev.filter((t) => t.id !== tierId));
    setItems((prev) => prev.map((i) => (i.tier_id === tierId ? { ...i, tier_id: null } : i)));

    const deletePromise = deleteTierRow(tierId, cloudAtDelete);

    const handleUndo = async () => {
      setToast(null);
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }

      // Wait for the in-flight delete to settle before re-inserting so it can't clobber the restore.
      await deletePromise.catch(() => {});

      const restoredAllItems = itemsRef.current.map((item) => {
        const orig = affectedById.get(item.id);
        return orig ? { ...item, tier_id: deletedTier.id, position: orig.position } : item;
      });
      const restoredAffected = restoredAllItems.filter((item) => affectedById.has(item.id));

      setTiers((prev) =>
        prev.some((t) => t.id === deletedTier.id)
          ? prev
          : [...prev, deletedTier].sort((a, b) => a.position - b.position),
      );
      setItems(restoredAllItems);

      try {
        await upsertTier(deletedTier, cloudAtDelete);
        const itemsToPersist = cloudAtDelete ? restoredAffected : restoredAllItems;
        if (itemsToPersist.length > 0) {
          await saveItemsOrder(itemsToPersist, cloudAtDelete);
        }
        notifyPeers();
        showToast(`Restored tier "${deletedTier.label}"`);
      } catch (err) {
        showToast(getErrorMessage(err, 'Could not restore tier.'), 'err');
      }
    };

    showToast(
      affectedItems.length > 0
        ? `Removed "${deletedTier.label}" (${affectedItems.length} moved to Unranked)`
        : `Removed tier "${deletedTier.label}"`,
      'ok',
      { label: 'Undo', onClick: () => void handleUndo() },
    );

    try {
      await deletePromise;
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

  const handleAutoArrangeByScore = async () => {
    if (!activeList) return;
    const prevTiers = tiers;
    const prevItems = items;

    const {
      tiers: nextTiers,
      changed: tiersToSave,
      restoredCount,
    } = reconcileDefaultScoreTiers(activeList.id, tiers);

    const rearranged = items.map((item, idx) => ({
      ...item,
      tier_id: matchTierIdForScore(item.user_score, nextTiers),
      position: idx,
    }));

    setTiers(nextTiers);
    setItems(rearranged);
    playCascadeArrange();

    let itemsToSave = rearranged;
    if (isCloud) {
      const prevById = new Map(prevItems.map((i) => [i.id, i]));
      itemsToSave = rearranged.filter((n) => {
        const p = prevById.get(n.id);
        return !p || p.tier_id !== n.tier_id || p.position !== n.position;
      });
    }

    try {
      // Persist restored tiers first so new tier_ids exist before tier_items reference them.
      if (tiersToSave.length > 0) {
        await upsertTiers(tiersToSave, isCloud);
      }
      if (itemsToSave.length > 0) {
        await saveItemsOrder(itemsToSave, isCloud);
      }
      if (tiersToSave.length > 0 || itemsToSave.length > 0) {
        notifyPeers();
      }
      showToast(
        restoredCount > 0
          ? `Restored ${restoredCount} score tier${restoredCount === 1 ? '' : 's'} and re-arranged by AniList scores!`
          : 'Re-arranged anime by AniList profile scores!',
      );
    } catch (err) {
      setTiers(prevTiers);
      setItems(prevItems);
      showToast(getErrorMessage(err, 'Could not re-arrange by score.'), 'err');
    }
  };

  const handleAddWheelWinnerToLists = async (
    listIds: string[],
    anime: { anilist_id: number; title: string; cover_url: string | null; episodes?: number },
  ): Promise<string[]> => {
    const listsAreCloud = Boolean(isSupabaseConfigured && profile);
    const { addedItems, alreadyPresentIds, failedListIds } = await addAnimeToListsUnranked(
      listIds,
      anime,
      listsAreCloud,
    );

    // Keep currently loaded activeList items in sync if it was one of the targets
    const addedForActive = activeList
      ? addedItems.find((item) => item.list_id === activeList.id)
      : undefined;
    if (addedForActive) {
      setItems((prev) =>
        prev.some((i) => i.id === addedForActive.id) ? prev : [...prev, addedForActive],
      );
      notifyPeers();
    }

    const listTitleById = new Map(lists.map((l) => [l.id, l.title]));

    if (addedItems.length > 0) {
      playImportSuccess();
      if (listIds.length === 1) {
        const title = listTitleById.get(listIds[0]) ?? 'tier list';
        showToast(`Added "${anime.title}" to "${title}" (Unranked)`);
      } else {
        const extra =
          alreadyPresentIds.length > 0 ? ` (${alreadyPresentIds.length} already had it)` : '';
        showToast(
          `Added "${anime.title}" to ${addedItems.length} ${addedItems.length === 1 ? 'list' : 'lists'} (Unranked)${extra}`,
        );
      }
    } else if (alreadyPresentIds.length > 0 && failedListIds.length === 0) {
      if (listIds.length === 1) {
        const title = listTitleById.get(listIds[0]) ?? 'that list';
        showToast(`"${anime.title}" is already in "${title}"`, 'err');
      } else {
        showToast(`"${anime.title}" is already in all your lists`, 'err');
      }
    } else if (failedListIds.length > 0) {
      showToast(`Could not add "${anime.title}" to some lists (check edit permissions).`, 'err');
    }

    return [...addedItems.map((i) => i.list_id), ...alreadyPresentIds];
  };

  const handleAddSingleAnime = async (anime: AniListSearchResult) => {
    if (!activeList || readOnly) return;
    if (items.some((i) => i.anilist_id === anime.anilist_id)) {
      showToast(`"${anime.title}" is already in this list`, 'err');
      return;
    }
    try {
      const saved = await addSingleAnimeItem(activeList.id, anime, items, isCloud);
      setItems((prev) => (prev.some((i) => i.id === saved.id) ? prev : [...prev, saved]));
      notifyPeers();
      playImportSuccess();
      showToast(`Added "${anime.title}" to Unranked`);
    } catch (err) {
      showToast(getErrorMessage(err, `Failed to add "${anime.title}".`), 'err');
    }
  };

  const handleImport = async (entries: AniListAnimeEntry[], sourceUsername: string | null) => {
    if (!activeList) return;
    let targetTiers = tiers;
    if (activeList.mode === 'anilist_score') {
      const { tiers: nextTiers, changed } = reconcileDefaultScoreTiers(activeList.id, tiers);
      if (changed.length > 0) {
        await upsertTiers(changed, isCloud);
        setTiers(nextTiers);
      }
      targetTiers = nextTiers;
    }

    const saved = await importAnimeEntries(
      activeList.id,
      entries,
      targetTiers,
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
      notifyPeers();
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
        onReorderLists={handleReorderLists}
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
        <AnimatePresence initial={false}>
          {profile && isSupabaseConfigured && pendingLocalUploads.length > 0 && (
            <motion.div
              key="local-upload-banner"
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-[#0a0f1a]/95 px-4 py-2.5 shadow-[4px_4px_0px_rgba(0,0,0,0.65)]"
              style={{ borderColor: 'var(--sl-accent-border)' }}
            >
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5 text-sm">
                <span
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border"
                  style={{
                    borderColor: 'var(--sl-accent-border)',
                    backgroundColor: 'var(--sl-accent-bg)',
                    color: 'var(--sl-accent-soft)',
                  }}
                >
                  <UploadCloud className="h-4 w-4" />
                </span>
                <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-semibold text-slate-100">
                    {pendingLocalUploads.length === 1
                      ? '1 list is saved only in this browser:'
                      : `${pendingLocalUploads.length} lists are saved only in this browser:`}
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {pendingLocalUploads.slice(0, 3).map((l) => (
                      <span
                        key={l.id}
                        className="max-w-[200px] truncate rounded-md border border-white/12 bg-white/[0.05] px-2 py-0.5 text-xs font-medium text-slate-200"
                        title={l.title}
                      >
                        {l.title}
                      </span>
                    ))}
                    {pendingLocalUploads.length > 3 && (
                      <span className="text-xs font-medium text-slate-400">
                        +{pendingLocalUploads.length - 3} more
                      </span>
                    )}
                  </div>
                  <span className="hidden text-xs text-slate-400 sm:inline">
                    Upload to sync &amp; share with friends.
                  </span>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={handleUploadPendingLocalLists}
                  disabled={uploadingLocalLists}
                  className="btn-silver inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-extrabold transition disabled:opacity-60"
                >
                  {uploadingLocalLists ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <UploadCloud className="h-3.5 w-3.5" />
                  )}
                  {uploadingLocalLists
                    ? 'Uploading...'
                    : pendingLocalUploads.length === 1
                      ? 'Upload to account'
                      : 'Upload all'}
                </button>
                <button
                  type="button"
                  onClick={handleDismissPendingLocalUploads}
                  disabled={uploadingLocalLists}
                  aria-label="Dismiss local lists upload notice"
                  title="Dismiss"
                  className="inline-flex items-center gap-1 rounded-lg border border-transparent px-2 py-1.5 text-xs font-semibold text-slate-400 transition hover:border-white/15 hover:bg-white/[0.06] hover:text-slate-100 disabled:opacity-50"
                >
                  <X className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Dismiss</span>
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence mode="wait">
          {activeTab === 'wheel' ? (
            <motion.div
              key="tab-wheel"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            >
              <Suspense
                fallback={
                  <div className="flex flex-col items-center justify-center py-24 text-slate-400">
                    <Loader2 className="mb-3 h-7 w-7 animate-spin text-sky-300" />
                    <p className="text-sm">Loading The Wheel™...</p>
                  </div>
                }
              >
                <WheelPage
                  profile={profile}
                  yatoMode={yatoMode}
                  tierLists={lists}
                  defaultTargetListId={activeList?.id ?? null}
                  onAddWinnerToTierLists={handleAddWheelWinnerToLists}
                  onShowToast={showToast}
                  onOpenLinkAniList={() => {
                    setLinkAniListOnly(true);
                    setAuthModalOpen(true);
                  }}
                />
              </Suspense>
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
                  {isOwner && !isGuestShareSession && lists.some((l) => l.mode === activeMode) && (
                    confirmDeleteListId === activeList.id ? (
                      <div className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-rose-500/45 bg-rose-500/12 px-2 py-1">
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-200">
                          <AlertTriangle className="h-3.5 w-3.5 text-rose-400" />
                          Delete permanently?
                        </span>
                        <button
                          type="button"
                          onClick={() => handleDeleteList(activeList.id)}
                          className="rounded-md bg-rose-600 px-2.5 py-1 text-xs font-bold text-white transition hover:bg-rose-500"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteListId(null)}
                          className="rounded-md px-2 py-1 text-xs font-semibold text-slate-300 transition hover:bg-white/10 hover:text-white"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteListId(activeList.id)}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-transparent px-2.5 py-1.5 text-xs font-semibold text-slate-500 transition hover:border-rose-500/35 hover:bg-rose-500/12 hover:text-rose-400"
                        title="Delete current list"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </button>
                    )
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
                onAddAnime={handleAddSingleAnime}
                readOnly={readOnly}
              />
            </motion.div>
          ) : (() => {
            const modeLists = lists.filter((l) => l.mode === activeMode);

            if (listLoadError) {
              return (
                <motion.div
                  key="tab-unavailable"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="manga-panel silver-top-hairline flex flex-col items-center justify-center rounded-2xl border-dashed px-6 py-24 text-center"
                >
                  <AlertTriangle className="mb-3 h-7 w-7 text-amber-400" />
                  <h2
                    style={{ fontFamily: 'var(--font-display)' }}
                    className="text-xl font-black uppercase text-slate-100"
                  >
                    List unavailable
                  </h2>
                  <p className="mt-1 max-w-md text-sm text-slate-400">{listLoadError}</p>
                  <div className="mt-5 flex flex-wrap justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleCreateList(activeMode)}
                      className="btn-silver rounded-xl px-5 py-2.5 text-sm font-extrabold transition"
                    >
                      {activeMode === 'manual' ? 'New Manual Tier List' : 'New Auto-Score Tier List'}
                    </button>
                  </div>
                </motion.div>
              );
            }

            if (modeLists.length > 0) {
              return (
                <motion.div
                  key="tab-select"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="manga-panel silver-top-hairline flex flex-col items-center justify-center rounded-2xl border-dashed px-6 py-24 text-center"
                >
                  <h2
                    style={{ fontFamily: 'var(--font-display)' }}
                    className="text-xl font-black uppercase text-slate-100"
                  >
                    Select a tier list
                  </h2>
                  <p className="mt-1 max-w-sm text-sm text-slate-400">
                    Pick one of your tier lists from the bar above, or start a fresh one.
                  </p>
                  <div className="mt-5 flex flex-wrap justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleCreateList(activeMode)}
                      className="btn-silver rounded-xl px-5 py-2.5 text-sm font-extrabold transition"
                    >
                      {activeMode === 'manual' ? 'New Manual Tier List' : 'New Auto-Score Tier List'}
                    </button>
                  </div>
                </motion.div>
              );
            }

            return (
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
            );
          })()}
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
        readOnly={readOnly}
        isSignedIn={Boolean(profile)}
        onOpenAuth={() => {
          setShareModalOpen(false);
          setLinkAniListOnly(false);
          setAuthModalOpen(true);
        }}
        onUploadLocalList={async () => {
          if (activeList) {
            await handleUploadSingleLocalList(activeList.id);
          }
        }}
        onListUpdated={(patch) => {
          setActiveList((prev) => (prev ? { ...prev, ...patch } : prev));
          if (patch.is_public !== undefined) notifyPeers();
        }}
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
          className={`fixed right-5 bottom-5 z-50 flex items-center gap-2.5 rounded-xl border px-4 py-2.5 text-xs font-semibold shadow-2xl shadow-black/70 backdrop-blur-xl ${
            toast.type === 'ok'
              ? 'border-emerald-400/30 bg-[#0e121b]/95 text-emerald-300'
              : 'border-rose-400/30 bg-[#0e121b]/95 text-rose-300'
          }`}
        >
          {toast.type === 'ok' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          )}
          <span>{toast.text}</span>
          {toast.action && (
            <button
              type="button"
              onClick={toast.action.onClick}
              className="ml-1 inline-flex items-center gap-1 rounded-md border border-white/20 bg-white/10 px-2.5 py-1 text-[11px] font-bold text-white transition hover:bg-white/20"
            >
              <Undo2 className="h-3 w-3" />
              {toast.action.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default App;
