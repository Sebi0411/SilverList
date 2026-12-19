import type { Collaborator, ListMode, MalAnimeEntry, TierItem, TierList, TierRow } from '../types';
import { getSupabase, isSupabaseConfigured, setShareCodeHeader } from './supabase';
import {
  createDefaultManualTiers,
  createDefaultScoreTiers,
  generateLocalId,
  generateShareCode,
  matchTierIdForScore,
  SAMPLE_ANIME_ENTRIES,
} from './sampleData';

const LOCAL_LISTS_KEY = 'silverlist_local_lists_v1';
const LOCAL_TIERS_KEY = 'silverlist_local_tiers_v1';
const LOCAL_ITEMS_KEY = 'silverlist_local_items_v1';

function readLocal<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeLocal<T>(key: string, value: T): void {
  localStorage.setItem(key, JSON.stringify(value));
}

export interface FullListData {
  list: TierList;
  tiers: TierRow[];
  items: TierItem[];
}

export function ensureLocalSeed(): TierList[] {
  const existing = readLocal<TierList[]>(LOCAL_LISTS_KEY, []);
  if (existing.length > 0) return existing;

  const now = new Date().toISOString();
  const manualId = generateLocalId();
  const scoreId = generateLocalId();

  const lists: TierList[] = [
    {
      id: manualId,
      title: 'Community Favorites (Demo)',
      mode: 'manual',
      mal_username: null,
      owner_id: null,
      is_public: false,
      share_code: generateShareCode(),
      created_at: now,
      updated_at: now,
    },
    {
      id: scoreId,
      title: 'MAL Score Ranking (Demo)',
      mode: 'mal_score',
      mal_username: 'DemoUser',
      owner_id: null,
      is_public: false,
      share_code: generateShareCode(),
      created_at: now,
      updated_at: now,
    },
  ];

  const manualTiers: TierRow[] = createDefaultManualTiers(manualId).map((t) => ({
    ...t,
    id: generateLocalId(),
  }));
  const scoreTiers: TierRow[] = createDefaultScoreTiers(scoreId).map((t) => ({
    ...t,
    id: generateLocalId(),
  }));

  const manualItems: TierItem[] = SAMPLE_ANIME_ENTRIES.map((entry, idx) => ({
    ...entry,
    id: generateLocalId(),
    list_id: manualId,
    tier_id: idx < 2 ? manualTiers[0].id : idx < 5 ? manualTiers[1].id : null,
    position: idx,
  }));

  const scoreItems: TierItem[] = SAMPLE_ANIME_ENTRIES.map((entry, idx) => ({
    ...entry,
    id: generateLocalId(),
    list_id: scoreId,
    tier_id: matchTierIdForScore(entry.user_score, scoreTiers),
    position: idx,
  }));

  writeLocal(LOCAL_LISTS_KEY, lists);
  writeLocal(LOCAL_TIERS_KEY, [...manualTiers, ...scoreTiers]);
  writeLocal(LOCAL_ITEMS_KEY, [...manualItems, ...scoreItems]);
  return lists;
}

export async function fetchMyLists(userId: string | null): Promise<TierList[]> {
  if (!isSupabaseConfigured || !userId) {
    return ensureLocalSeed();
  }
  const supabase = getSupabase();
  if (!supabase) return ensureLocalSeed();

  const { data, error } = await supabase
    .from('tier_lists')
    .select('*')
    .order('updated_at', { ascending: false });

  if (error) {
    console.error('Error loading lists:', error);
    return [];
  }
  return (data ?? []) as TierList[];
}

export async function fetchFullList(listId: string, shareCode?: string | null): Promise<FullListData | null> {
  if (isSupabaseConfigured) {
    const supabase = shareCode ? setShareCodeHeader(shareCode) : getSupabase();
    if (supabase) {
      const [listRes, tiersRes, itemsRes] = await Promise.all([
        supabase.from('tier_lists').select('*').eq('id', listId).maybeSingle(),
        supabase.from('tiers').select('*').eq('list_id', listId).order('position', { ascending: true }),
        supabase.from('tier_items').select('*').eq('list_id', listId).order('position', { ascending: true }),
      ]);

      if (listRes.data) {
        return {
          list: listRes.data as TierList,
          tiers: (tiersRes.data ?? []) as TierRow[],
          items: (itemsRes.data ?? []) as TierItem[],
        };
      }
    }
  }

  const lists = readLocal<TierList[]>(LOCAL_LISTS_KEY, []);
  const list = lists.find((l) => l.id === listId);
  if (!list) return null;

  const tiers = readLocal<TierRow[]>(LOCAL_TIERS_KEY, [])
    .filter((t) => t.list_id === listId)
    .sort((a, b) => a.position - b.position);

  const items = readLocal<TierItem[]>(LOCAL_ITEMS_KEY, [])
    .filter((i) => i.list_id === listId)
    .sort((a, b) => a.position - b.position);

  return { list, tiers, items };
}

export async function createTierList(
  title: string,
  mode: ListMode,
  userId: string | null,
  malUsername: string | null = null,
): Promise<FullListData> {
  if (isSupabaseConfigured && userId) {
    const supabase = getSupabase()!;
    const { data: listData, error: listErr } = await supabase
      .from('tier_lists')
      .insert({
        title,
        mode,
        owner_id: userId,
        mal_username: malUsername,
      })
      .select('*')
      .single();

    if (listErr) throw listErr;
    const list = listData as TierList;

    const templateTiers =
      mode === 'mal_score' ? createDefaultScoreTiers(list.id) : createDefaultManualTiers(list.id);

    const { data: tiersData, error: tiersErr } = await supabase
      .from('tiers')
      .insert(templateTiers)
      .select('*')
      .order('position', { ascending: true });

    if (tiersErr) throw tiersErr;

    return {
      list,
      tiers: (tiersData ?? []) as TierRow[],
      items: [],
    };
  }

  const now = new Date().toISOString();
  const list: TierList = {
    id: generateLocalId(),
    title,
    mode,
    mal_username: malUsername,
    owner_id: userId,
    is_public: false,
    share_code: generateShareCode(),
    created_at: now,
    updated_at: now,
  };

  const tiers: TierRow[] = (
    mode === 'mal_score' ? createDefaultScoreTiers(list.id) : createDefaultManualTiers(list.id)
  ).map((t) => ({ ...t, id: generateLocalId() }));

  writeLocal(LOCAL_LISTS_KEY, [list, ...readLocal<TierList[]>(LOCAL_LISTS_KEY, [])]);
  writeLocal(LOCAL_TIERS_KEY, [...readLocal<TierRow[]>(LOCAL_TIERS_KEY, []), ...tiers]);

  return { list, tiers, items: [] };
}

export async function updateListMeta(
  listId: string,
  patch: Partial<Pick<TierList, 'title' | 'mal_username' | 'is_public'>>,
  isCloud: boolean,
): Promise<void> {
  if (isCloud && isSupabaseConfigured) {
    const supabase = getSupabase()!;
    const { error } = await supabase.from('tier_lists').update(patch).eq('id', listId);
    if (error) throw error;
    return;
  }

  const lists = readLocal<TierList[]>(LOCAL_LISTS_KEY, []);
  const next = lists.map((l) =>
    l.id === listId ? { ...l, ...patch, updated_at: new Date().toISOString() } : l,
  );
  writeLocal(LOCAL_LISTS_KEY, next);
}

export async function deleteTierList(listId: string, isCloud: boolean): Promise<void> {
  if (isCloud && isSupabaseConfigured) {
    const supabase = getSupabase()!;
    const { error } = await supabase.from('tier_lists').delete().eq('id', listId);
    if (error) throw error;
    return;
  }

  writeLocal(LOCAL_LISTS_KEY, readLocal<TierList[]>(LOCAL_LISTS_KEY, []).filter((l) => l.id !== listId));
  writeLocal(LOCAL_TIERS_KEY, readLocal<TierRow[]>(LOCAL_TIERS_KEY, []).filter((t) => t.list_id !== listId));
  writeLocal(LOCAL_ITEMS_KEY, readLocal<TierItem[]>(LOCAL_ITEMS_KEY, []).filter((i) => i.list_id !== listId));
}

export async function upsertTier(tier: TierRow, isCloud: boolean): Promise<TierRow> {
  if (isCloud && isSupabaseConfigured) {
    const supabase = getSupabase()!;
    const { data, error } = await supabase.from('tiers').upsert(tier).select('*').single();
    if (error) throw error;
    return data as TierRow;
  }

  const all = readLocal<TierRow[]>(LOCAL_TIERS_KEY, []);
  const exists = all.some((t) => t.id === tier.id);
  writeLocal(LOCAL_TIERS_KEY, exists ? all.map((t) => (t.id === tier.id ? tier : t)) : [...all, tier]);
  return tier;
}

export async function deleteTierRow(tierId: string, isCloud: boolean): Promise<void> {
  if (isCloud && isSupabaseConfigured) {
    const supabase = getSupabase()!;
    const { error } = await supabase.from('tiers').delete().eq('id', tierId);
    if (error) throw error;
    return;
  }

  writeLocal(LOCAL_TIERS_KEY, readLocal<TierRow[]>(LOCAL_TIERS_KEY, []).filter((t) => t.id !== tierId));
  writeLocal(
    LOCAL_ITEMS_KEY,
    readLocal<TierItem[]>(LOCAL_ITEMS_KEY, []).map((i) =>
      i.tier_id === tierId ? { ...i, tier_id: null } : i,
    ),
  );
}

export async function saveItemsOrder(items: TierItem[], isCloud: boolean): Promise<void> {
  if (items.length === 0) return;

  if (isCloud && isSupabaseConfigured) {
    const supabase = getSupabase()!;
    const payload = items.map((item) => ({
      id: item.id,
      list_id: item.list_id,
      tier_id: item.tier_id,
      mal_id: item.mal_id,
      title: item.title,
      cover_url: item.cover_url,
      user_score: item.user_score,
      watch_status: item.watch_status,
      episodes_watched: item.episodes_watched,
      total_episodes: item.total_episodes,
      position: item.position,
    }));
    const { error } = await supabase.from('tier_items').upsert(payload, { onConflict: 'list_id,mal_id' });
    if (error) console.error('Failed to persist item order:', error);
    return;
  }

  const listId = items[0].list_id;
  const others = readLocal<TierItem[]>(LOCAL_ITEMS_KEY, []).filter((i) => i.list_id !== listId);
  writeLocal(LOCAL_ITEMS_KEY, [...others, ...items]);
}

export async function removeItem(itemId: string, isCloud: boolean): Promise<void> {
  if (isCloud && isSupabaseConfigured) {
    const supabase = getSupabase()!;
    const { error } = await supabase.from('tier_items').delete().eq('id', itemId);
    if (error) throw error;
    return;
  }

  writeLocal(LOCAL_ITEMS_KEY, readLocal<TierItem[]>(LOCAL_ITEMS_KEY, []).filter((i) => i.id !== itemId));
}

export async function importAnimeEntries(
  listId: string,
  entries: MalAnimeEntry[],
  tiers: TierRow[],
  mode: ListMode,
  isCloud: boolean,
): Promise<TierItem[]> {
  const newItems: TierItem[] = entries.map((entry, idx) => ({
    id: generateLocalId(),
    list_id: listId,
    tier_id: mode === 'mal_score' ? matchTierIdForScore(entry.user_score, tiers) : null,
    mal_id: entry.mal_id,
    title: entry.title,
    cover_url: entry.cover_url,
    user_score: entry.user_score,
    watch_status: entry.watch_status,
    episodes_watched: entry.episodes_watched,
    total_episodes: entry.total_episodes,
    position: idx,
  }));

  if (isCloud && isSupabaseConfigured) {
    const supabase = getSupabase()!;
    const payload = newItems.map((i) => ({
      list_id: i.list_id,
      tier_id: i.tier_id,
      mal_id: i.mal_id,
      title: i.title,
      cover_url: i.cover_url,
      user_score: i.user_score,
      watch_status: i.watch_status,
      episodes_watched: i.episodes_watched,
      total_episodes: i.total_episodes,
      position: i.position,
    }));

    const { data, error } = await supabase
      .from('tier_items')
      .upsert(payload, { onConflict: 'list_id,mal_id' })
      .select('*')
      .order('position', { ascending: true });

    if (error) throw error;
    return (data ?? []) as TierItem[];
  }

  const all = readLocal<TierItem[]>(LOCAL_ITEMS_KEY, []);
  const otherLists = all.filter((i) => i.list_id !== listId);
  const existingByMal = new Map<number, TierItem>(
    all.filter((i) => i.list_id === listId).map((i) => [i.mal_id, i]),
  );

  for (const item of newItems) {
    const prev = existingByMal.get(item.mal_id);
    if (prev) {
      existingByMal.set(item.mal_id, {
        ...prev,
        title: item.title,
        cover_url: item.cover_url,
        user_score: item.user_score,
        watch_status: item.watch_status,
        episodes_watched: item.episodes_watched,
        total_episodes: item.total_episodes,
        tier_id: mode === 'mal_score' ? item.tier_id : prev.tier_id,
      });
    } else {
      existingByMal.set(item.mal_id, item);
    }
  }

  const merged = Array.from(existingByMal.values());
  writeLocal(LOCAL_ITEMS_KEY, [...otherLists, ...merged]);
  return merged;
}

export async function fetchMalAnimeList(options: {
  username?: string;
  useMe?: boolean;
  status?: string;
}): Promise<MalAnimeEntry[]> {
  if (!isSupabaseConfigured) {
    throw new Error(
      'Supabase Edge Function `mal-proxy` is not configured yet. Add your VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY (or use the Sample Anime Pack to preview).',
    );
  }

  const supabase = getSupabase()!;
  const { data, error } = await supabase.functions.invoke('mal-proxy', {
    body: {
      username: options.username,
      useMe: options.useMe,
      status: options.status ?? 'all',
      limit: 500,
    },
  });

  if (error || data?.error) {
    throw new Error(data?.error ?? error?.message ?? 'Failed to fetch list from MyAnimeList.');
  }

  return (data?.items ?? []) as MalAnimeEntry[];
}

export async function fetchCollaborators(listId: string): Promise<Collaborator[]> {
  if (!isSupabaseConfigured) return [];
  const supabase = getSupabase()!;
  const { data, error } = await supabase
    .from('list_collaborators')
    .select('*')
    .eq('list_id', listId)
    .order('created_at', { ascending: true });
  if (error) return [];
  return (data ?? []) as Collaborator[];
}

export async function inviteCollaborator(
  listId: string,
  email: string,
  role: 'editor' | 'viewer' = 'editor',
): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) throw new Error('Sign in with Supabase to invite collaborators by email.');
  const { error } = await supabase.rpc('add_collaborator_by_email', {
    target_list_id: listId,
    target_email: email.trim(),
    target_role: role,
  });
  if (error) throw error;
}

export async function removeCollaborator(collaboratorId: string): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) return;
  const { error } = await supabase.from('list_collaborators').delete().eq('id', collaboratorId);
  if (error) throw error;
}
