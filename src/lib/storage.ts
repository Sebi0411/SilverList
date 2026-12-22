import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  AniListAnimeEntry,
  Collaborator,
  ListMode,
  TierItem,
  TierList,
  TierRow,
} from '../types';
import {
  getFunctionErrorMessage,
  getSupabase,
  isSupabaseConfigured,
  setShareCodeHeader,
} from './supabase';
import {
  createDefaultManualTiers,
  createDefaultScoreTiers,
  generateLocalId,
  generateShareCode,
  matchTierIdForScore,
  SAMPLE_ANIME_ENTRIES,
} from './sampleData';

const LOCAL_LISTS_KEY = 'silverlist_local_lists_v2';
const LOCAL_TIERS_KEY = 'silverlist_local_tiers_v2';
const LOCAL_ITEMS_KEY = 'silverlist_local_items_v2';

const ANILIST_GRAPHQL_URL = 'https://graphql.anilist.co';

const PUBLIC_LIST_QUERY = `
  query ($userName: String, $status: MediaListStatus) {
    MediaListCollection(userName: $userName, type: ANIME, status: $status) {
      lists {
        entries {
          score(format: POINT_10)
          status
          progress
          media {
            id
            episodes
            title {
              english
              romaji
              native
            }
            coverImage {
              extraLarge
              large
              medium
            }
          }
        }
      }
    }
  }
`;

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
  /** True only when the list was read from / written to Supabase, not localStorage. */
  isCloud: boolean;
  /** True when the current caller has edit permission (owner, valid share code, editor collaborator, or local list). */
  canEdit: boolean;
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
      anilist_username: null,
      owner_id: null,
      is_public: false,
      share_code: generateShareCode(),
      created_at: now,
      updated_at: now,
    },
    {
      id: scoreId,
      title: 'AniList Score Ranking (Demo)',
      mode: 'anilist_score',
      anilist_username: 'DemoUser',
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

  // Explicitly filter to lists owned by the user or shared via account collaborator invites.
  // An unfiltered select would also return unrelated public lists or the active ?share= guest list
  // (which then fails RLS if clicked without its share code).
  const [ownedRes, collabRes] = await Promise.all([
    supabase
      .from('tier_lists')
      .select('*')
      .eq('owner_id', userId)
      .order('updated_at', { ascending: false }),
    supabase.from('list_collaborators').select('list_id').eq('user_id', userId),
  ]);

  if (ownedRes.error) throw ownedRes.error;

  const owned = (ownedRes.data ?? []) as TierList[];
  if (collabRes.error || !collabRes.data || collabRes.data.length === 0) {
    return owned;
  }

  const ownedIds = new Set(owned.map((l) => l.id));
  const collabIds = collabRes.data
    .map((row) => (row as { list_id: string }).list_id)
    .filter((id) => !ownedIds.has(id));

  if (collabIds.length === 0) return owned;

  const { data: collabLists, error: collabListsErr } = await supabase
    .from('tier_lists')
    .select('*')
    .in('id', collabIds)
    .order('updated_at', { ascending: false });

  if (collabListsErr || !collabLists) {
    console.error('Error loading collaborated lists:', collabListsErr);
    return owned;
  }

  return [...owned, ...(collabLists as TierList[])].sort((a, b) =>
    b.updated_at.localeCompare(a.updated_at),
  );
}

/**
 * Loads every card in a list, sorted by position. Supabase caps each response (1,000 rows by
 * default), so keep asking for the rows after the last id until the reported count is reached.
 */
export async function fetchAllItems(supabase: SupabaseClient, listId: string): Promise<TierItem[]> {
  const all: TierItem[] = [];
  let afterId = '00000000-0000-0000-0000-000000000000';
  for (;;) {
    const { data, error, count } = await supabase
      .from('tier_items')
      .select('*', { count: 'exact' })
      .eq('list_id', listId)
      .gt('id', afterId)
      .order('id', { ascending: true });
    if (error) throw error;
    const page = (data ?? []) as TierItem[];
    all.push(...page);
    if (page.length === 0 || page.length >= (count ?? 0)) break;
    afterId = page[page.length - 1].id;
  }
  return all.sort((a, b) => a.position - b.position);
}

export async function fetchFullList(
  listId: string,
  shareCode?: string | null,
  currentUserId?: string | null,
): Promise<FullListData | null> {
  if (isSupabaseConfigured) {
    const supabase = shareCode ? setShareCodeHeader(shareCode) : getSupabase();
    if (supabase) {
      const [listRes, tiersRes, items, canEditRes] = await Promise.all([
        supabase.from('tier_lists').select('*').eq('id', listId).maybeSingle(),
        supabase.from('tiers').select('*').eq('list_id', listId).order('position', { ascending: true }),
        fetchAllItems(supabase, listId),
        supabase.rpc('can_edit_list', { target_list_id: listId }),
      ]);

      if (listRes.error) {
        throw listRes.error;
      }

      if (listRes.data) {
        if (tiersRes.error) throw tiersRes.error;

        const list = listRes.data as TierList;
        const canEdit = canEditRes.error
          ? Boolean(currentUserId && list.owner_id === currentUserId)
          : Boolean(canEditRes.data);
        return {
          list,
          tiers: (tiersRes.data ?? []) as TierRow[],
          items,
          isCloud: true,
          canEdit,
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

  return { list, tiers, items, isCloud: false, canEdit: true };
}

export async function createTierList(
  title: string,
  mode: ListMode,
  userId: string | null,
  anilistUsername: string | null = null,
): Promise<FullListData> {
  if (isSupabaseConfigured && userId) {
    const supabase = getSupabase()!;
    const { data: listData, error: listErr } = await supabase
      .from('tier_lists')
      .insert({
        title,
        mode,
        owner_id: userId,
        anilist_username: anilistUsername,
      })
      .select('*')
      .single();

    if (listErr) throw listErr;
    const list = listData as TierList;

    const templateTiers =
      mode === 'anilist_score' ? createDefaultScoreTiers(list.id) : createDefaultManualTiers(list.id);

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
      isCloud: true,
      canEdit: true,
    };
  }

  const now = new Date().toISOString();
  const list: TierList = {
    id: generateLocalId(),
    title,
    mode,
    anilist_username: anilistUsername,
    owner_id: userId,
    is_public: false,
    share_code: generateShareCode(),
    created_at: now,
    updated_at: now,
  };

  const tiers: TierRow[] = (
    mode === 'anilist_score' ? createDefaultScoreTiers(list.id) : createDefaultManualTiers(list.id)
  ).map((t) => ({ ...t, id: generateLocalId() }));

  writeLocal(LOCAL_LISTS_KEY, [list, ...readLocal<TierList[]>(LOCAL_LISTS_KEY, [])]);
  writeLocal(LOCAL_TIERS_KEY, [...readLocal<TierRow[]>(LOCAL_TIERS_KEY, []), ...tiers]);

  return { list, tiers, items: [], isCloud: false, canEdit: true };
}

export async function duplicateTierList(
  source: TierList,
  sourceTiers: TierRow[],
  sourceItems: TierItem[],
  userId: string | null,
  isCloud: boolean,
): Promise<FullListData> {
  const copyTitle = `${source.title} (Copy)`;

  if (isCloud && isSupabaseConfigured && userId) {
    const supabase = getSupabase()!;
    const { data: created, error: listErr } = await supabase
      .from('tier_lists')
      .insert({
        title: copyTitle,
        mode: source.mode,
        owner_id: userId,
        anilist_username: source.anilist_username,
      })
      .select('*')
      .single();
    if (listErr) throw listErr;
    const list = created as TierList;

    const tierIds = new Map(sourceTiers.map((t) => [t.id, generateLocalId()]));
    const tiersToInsert = sourceTiers.map((t) => ({
      ...t,
      id: tierIds.get(t.id)!,
      list_id: list.id,
    }));
    const itemsToInsert = sourceItems.map((i) => ({
      ...i,
      id: generateLocalId(),
      list_id: list.id,
      tier_id: i.tier_id ? (tierIds.get(i.tier_id) ?? null) : null,
    }));

    try {
      let savedTiers: TierRow[] = [];
      if (tiersToInsert.length > 0) {
        const { data, error } = await supabase
          .from('tiers')
          .insert(tiersToInsert)
          .select('*')
          .order('position', { ascending: true });
        if (error) throw error;
        savedTiers = (data ?? []) as TierRow[];
      }
      if (itemsToInsert.length > 0) {
        const { error } = await supabase.from('tier_items').insert(itemsToInsert);
        if (error) throw error;
      }
      return { list, tiers: savedTiers, items: itemsToInsert, isCloud: true, canEdit: true };
    } catch (err) {
      await supabase.from('tier_lists').delete().eq('id', list.id);
      throw err;
    }
  }

  const now = new Date().toISOString();
  const list: TierList = {
    id: generateLocalId(),
    title: copyTitle,
    mode: source.mode,
    anilist_username: source.anilist_username,
    owner_id: userId,
    is_public: false,
    share_code: generateShareCode(),
    created_at: now,
    updated_at: now,
  };
  const tierIds = new Map(sourceTiers.map((t) => [t.id, generateLocalId()]));
  const tiers = sourceTiers.map((t) => ({ ...t, id: tierIds.get(t.id)!, list_id: list.id }));
  const items = sourceItems.map((i) => ({
    ...i,
    id: generateLocalId(),
    list_id: list.id,
    tier_id: i.tier_id ? (tierIds.get(i.tier_id) ?? null) : null,
  }));

  writeLocal(LOCAL_LISTS_KEY, [list, ...readLocal<TierList[]>(LOCAL_LISTS_KEY, [])]);
  writeLocal(LOCAL_TIERS_KEY, [...readLocal<TierRow[]>(LOCAL_TIERS_KEY, []), ...tiers]);
  writeLocal(LOCAL_ITEMS_KEY, [...readLocal<TierItem[]>(LOCAL_ITEMS_KEY, []), ...items]);

  return { list, tiers, items, isCloud: false, canEdit: true };
}

export async function updateListMeta(
  listId: string,
  patch: Partial<Pick<TierList, 'title' | 'anilist_username' | 'is_public'>>,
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

/** Fetches the list's secret share code (owner-only RPC for cloud lists). */
export async function fetchShareCode(listId: string, isCloud: boolean): Promise<string | null> {
  if (isCloud && isSupabaseConfigured) {
    const supabase = getSupabase();
    if (!supabase) return null;
    const { data, error } = await supabase.rpc('get_share_code', { target_list_id: listId });
    if (error) throw error;
    return typeof data === 'string' && data.length > 0 ? data : null;
  }

  const list = readLocal<TierList[]>(LOCAL_LISTS_KEY, []).find((l) => l.id === listId);
  return list?.share_code ?? null;
}

/** Rotates the list's secret share code (owner-only RPC for cloud lists). */
export async function resetShareCode(listId: string, isCloud: boolean): Promise<string> {
  if (isCloud && isSupabaseConfigured) {
    const supabase = getSupabase()!;
    const { data, error } = await supabase.rpc('reset_share_code', { target_list_id: listId });
    if (error) throw error;
    if (typeof data !== 'string' || data.length === 0) {
      throw new Error('Server did not return a new share code.');
    }
    return data;
  }

  const newCode = generateShareCode();
  const lists = readLocal<TierList[]>(LOCAL_LISTS_KEY, []);
  const next = lists.map((l) =>
    l.id === listId ? { ...l, share_code: newCode, updated_at: new Date().toISOString() } : l,
  );
  writeLocal(LOCAL_LISTS_KEY, next);
  return newCode;
}

export async function deleteTierList(listId: string, isCloud: boolean): Promise<void> {
  if (isCloud && isSupabaseConfigured) {
    const supabase = getSupabase()!;
    const { error } = await supabase.from('tier_lists').delete().eq('id', listId);
    if (error) throw error;
    return;
  }

  writeLocal(
    LOCAL_LISTS_KEY,
    readLocal<TierList[]>(LOCAL_LISTS_KEY, []).filter((l) => l.id !== listId),
  );
  writeLocal(
    LOCAL_TIERS_KEY,
    readLocal<TierRow[]>(LOCAL_TIERS_KEY, []).filter((t) => t.list_id !== listId),
  );
  writeLocal(
    LOCAL_ITEMS_KEY,
    readLocal<TierItem[]>(LOCAL_ITEMS_KEY, []).filter((i) => i.list_id !== listId),
  );
}

const DECLINED_UPLOAD_KEY = 'silverlist_declined_upload_ids';

/** Lists made in this browser while signed out, minus the seeded demos and ones the user declined to upload. */
export function getUploadableLocalLists(): TierList[] {
  const declined = new Set(readLocal<string[]>(DECLINED_UPLOAD_KEY, []));
  // shortcut: demo seeds are recognised by their "(Demo)" title suffix, so a renamed demo is offered too.
  return readLocal<TierList[]>(LOCAL_LISTS_KEY, []).filter(
    (l) => !l.title.endsWith('(Demo)') && !declined.has(l.id),
  );
}

export function declineLocalUpload(listIds: string[]): void {
  writeLocal(DECLINED_UPLOAD_KEY, [...readLocal<string[]>(DECLINED_UPLOAD_KEY, []), ...listIds]);
}

/**
 * Copies a browser-only list (tiers + items) into the signed-in user's account and returns the
 * new list id. The local copy is removed only after every insert succeeded.
 */
export async function uploadLocalList(listId: string, userId: string): Promise<string> {
  const supabase = getSupabase();
  if (!supabase) throw new Error('Supabase is not configured.');

  const list = readLocal<TierList[]>(LOCAL_LISTS_KEY, []).find((l) => l.id === listId);
  if (!list) throw new Error('Local list not found.');
  const tiers = readLocal<TierRow[]>(LOCAL_TIERS_KEY, []).filter((t) => t.list_id === listId);
  const items = readLocal<TierItem[]>(LOCAL_ITEMS_KEY, []).filter((i) => i.list_id === listId);

  const { data: created, error: listErr } = await supabase
    .from('tier_lists')
    .insert({ title: list.title, mode: list.mode, owner_id: userId, anilist_username: list.anilist_username })
    .select('id')
    .single();
  if (listErr) throw listErr;
  const newListId = (created as { id: string }).id;

  const tierIds = new Map(tiers.map((t) => [t.id, generateLocalId()]));
  try {
    if (tiers.length > 0) {
      const { error } = await supabase
        .from('tiers')
        .insert(tiers.map((t) => ({ ...t, id: tierIds.get(t.id), list_id: newListId })));
      if (error) throw error;
    }
    if (items.length > 0) {
      const { error } = await supabase.from('tier_items').insert(
        items.map((i) => ({
          ...i,
          id: generateLocalId(),
          list_id: newListId,
          tier_id: i.tier_id ? (tierIds.get(i.tier_id) ?? null) : null,
        })),
      );
      if (error) throw error;
    }
  } catch (err) {
    // Don't leave a half-copied list behind; tiers/items cascade with it.
    await supabase.from('tier_lists').delete().eq('id', newListId);
    throw err;
  }

  await deleteTierList(listId, false);
  return newListId;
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
  writeLocal(
    LOCAL_TIERS_KEY,
    exists ? all.map((t) => (t.id === tier.id ? tier : t)) : [...all, tier],
  );
  return tier;
}

export async function upsertTiers(tiersToSave: TierRow[], isCloud: boolean): Promise<TierRow[]> {
  if (tiersToSave.length === 0) return [];
  if (isCloud && isSupabaseConfigured) {
    const supabase = getSupabase()!;
    const { data, error } = await supabase.from('tiers').upsert(tiersToSave).select('*');
    if (error) throw error;
    return (data ?? []) as TierRow[];
  }

  const all = readLocal<TierRow[]>(LOCAL_TIERS_KEY, []);
  const byId = new Map(tiersToSave.map((t) => [t.id, t]));
  const updated = all.map((t) => byId.get(t.id) ?? t);
  const existingIds = new Set(all.map((t) => t.id));
  const added = tiersToSave.filter((t) => !existingIds.has(t.id));
  writeLocal(LOCAL_TIERS_KEY, [...updated, ...added]);
  return tiersToSave;
}

export async function deleteTierRow(tierId: string, isCloud: boolean): Promise<void> {
  if (isCloud && isSupabaseConfigured) {
    const supabase = getSupabase()!;
    const { error } = await supabase.from('tiers').delete().eq('id', tierId);
    if (error) throw error;
    return;
  }

  writeLocal(
    LOCAL_TIERS_KEY,
    readLocal<TierRow[]>(LOCAL_TIERS_KEY, []).filter((t) => t.id !== tierId),
  );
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
    const moves = items.map((item) => ({
      id: item.id,
      tier_id: item.tier_id,
      position: item.position,
    }));
    const { error } = await supabase.rpc('move_items', { moves });
    if (error) throw error;
    return;
  }

  const listId = items[0].list_id;
  const others = readLocal<TierItem[]>(LOCAL_ITEMS_KEY, []).filter((i) => i.list_id !== listId);
  writeLocal(LOCAL_ITEMS_KEY, [...others, ...items]);
}

/**
 * Taking a card out of a tier renumbers the cards behind it, and each save carries the card's tier.
 * Drops the cards that were only renumbered here but that someone else has moved or removed since
 * `before` was loaded, so saving doesn't put them back.
 */
export async function skipCardsMovedByOthers(
  supabase: SupabaseClient,
  before: TierItem[],
  toSave: TierItem[],
): Promise<TierItem[]> {
  if (toSave.length === 0) return toSave;
  const now = await fetchAllItems(supabase, toSave[0].list_id);
  const tierBefore = new Map(before.map((i) => [i.id, i.tier_id]));
  const tierNow = new Map(now.map((i) => [i.id, i.tier_id]));
  return toSave.filter(
    (i) => i.tier_id !== tierBefore.get(i.id) || i.tier_id === tierNow.get(i.id),
  );
}

export async function removeItem(itemId: string, isCloud: boolean): Promise<void> {
  if (isCloud && isSupabaseConfigured) {
    const supabase = getSupabase()!;
    const { error } = await supabase.from('tier_items').delete().eq('id', itemId);
    if (error) throw error;
    return;
  }

  writeLocal(
    LOCAL_ITEMS_KEY,
    readLocal<TierItem[]>(LOCAL_ITEMS_KEY, []).filter((i) => i.id !== itemId),
  );
}

export interface AddAnimeToListsResult {
  addedItems: TierItem[];
  alreadyPresentIds: string[];
  failedListIds: string[];
}

export async function addAnimeToListsUnranked(
  listIds: string[],
  anime: {
    anilist_id: number;
    title: string;
    cover_url: string | null;
    episodes?: number;
  },
  isCloud: boolean,
): Promise<AddAnimeToListsResult> {
  const uniqueIds = Array.from(new Set(listIds));
  const addedItems: TierItem[] = [];
  const alreadyPresentIds: string[] = [];
  const failedListIds: string[] = [];

  if (uniqueIds.length === 0) {
    return { addedItems, alreadyPresentIds, failedListIds };
  }

  if (isCloud && isSupabaseConfigured) {
    const supabase = getSupabase()!;
    await Promise.all(
      uniqueIds.map(async (listId) => {
        try {
          const rows = await fetchAllItems(supabase, listId);

          if (rows.some((r) => r.anilist_id === anime.anilist_id)) {
            alreadyPresentIds.push(listId);
            return;
          }

          const unrankedCount = rows.filter((r) => r.tier_id === null).length;
          const payload = {
            id: generateLocalId(),
            list_id: listId,
            tier_id: null,
            anilist_id: anime.anilist_id,
            title: anime.title,
            cover_url: anime.cover_url,
            user_score: 0,
            watch_status: null,
            episodes_watched: 0,
            total_episodes: anime.episodes ?? 0,
            position: unrankedCount,
          };

          const { data: inserted, error: insertErr } = await supabase
            .from('tier_items')
            .insert(payload)
            .select('*')
            .single();

          if (insertErr) {
            if (insertErr.code === '23505') {
              alreadyPresentIds.push(listId);
            } else {
              failedListIds.push(listId);
            }
            return;
          }

          if (inserted) {
            addedItems.push(inserted as TierItem);
          }
        } catch {
          failedListIds.push(listId);
        }
      }),
    );

    return { addedItems, alreadyPresentIds, failedListIds };
  }

  const allLocal = readLocal<TierItem[]>(LOCAL_ITEMS_KEY, []);
  const nextLocal = [...allLocal];

  for (const listId of uniqueIds) {
    const listItems = nextLocal.filter((i) => i.list_id === listId);
    if (listItems.some((i) => i.anilist_id === anime.anilist_id)) {
      alreadyPresentIds.push(listId);
      continue;
    }
    const unrankedCount = listItems.filter((i) => i.tier_id === null).length;
    const newItem: TierItem = {
      id: generateLocalId(),
      list_id: listId,
      tier_id: null,
      anilist_id: anime.anilist_id,
      title: anime.title,
      cover_url: anime.cover_url,
      user_score: 0,
      watch_status: null,
      episodes_watched: 0,
      total_episodes: anime.episodes ?? 0,
      position: unrankedCount,
    };
    nextLocal.push(newItem);
    addedItems.push(newItem);
  }

  if (addedItems.length > 0) {
    writeLocal(LOCAL_ITEMS_KEY, nextLocal);
  }

  return { addedItems, alreadyPresentIds, failedListIds };
}

export async function addSingleAnimeItem(
  listId: string,
  anime: AniListSearchResult,
  existingItems: TierItem[],
  isCloud: boolean,
): Promise<TierItem> {
  const unrankedCount = existingItems.filter((i) => i.tier_id === null).length;
  const newItem: TierItem = {
    id: generateLocalId(),
    list_id: listId,
    tier_id: null,
    anilist_id: anime.anilist_id,
    title: anime.title,
    cover_url: anime.cover_url,
    user_score: 0,
    watch_status: null,
    episodes_watched: 0,
    total_episodes: anime.episodes,
    position: unrankedCount,
  };

  if (isCloud && isSupabaseConfigured) {
    const supabase = getSupabase()!;
    const { data, error } = await supabase
      .from('tier_items')
      .insert({
        id: newItem.id,
        list_id: newItem.list_id,
        tier_id: newItem.tier_id,
        anilist_id: newItem.anilist_id,
        title: newItem.title,
        cover_url: newItem.cover_url,
        user_score: newItem.user_score,
        watch_status: newItem.watch_status,
        episodes_watched: newItem.episodes_watched,
        total_episodes: newItem.total_episodes,
        position: newItem.position,
      })
      .select('*')
      .single();
    if (error) throw error;
    return data as TierItem;
  }

  writeLocal(LOCAL_ITEMS_KEY, [...readLocal<TierItem[]>(LOCAL_ITEMS_KEY, []), newItem]);
  return newItem;
}

export async function importAnimeEntries(
  listId: string,
  entries: AniListAnimeEntry[],
  tiers: TierRow[],
  mode: ListMode,
  isCloud: boolean,
): Promise<TierItem[]> {
  const newItems: TierItem[] = entries.map((entry, idx) => ({
    id: generateLocalId(),
    list_id: listId,
    tier_id: mode === 'anilist_score' ? matchTierIdForScore(entry.user_score, tiers) : null,
    anilist_id: entry.anilist_id,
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

    // Load existing items first so we preserve manual tier placements and return the FULL merged list
    const existingByAniList = new Map<number, TierItem>(
      (await fetchAllItems(supabase, listId)).map((i) => [i.anilist_id, i]),
    );

    const existingPayload: Array<Record<string, unknown>> = [];
    const newPayload: Array<Record<string, unknown>> = [];

    for (const i of newItems) {
      const prev = existingByAniList.get(i.anilist_id);
      if (prev) {
        existingPayload.push({
          id: prev.id,
          list_id: i.list_id,
          tier_id: mode === 'anilist_score' ? i.tier_id : prev.tier_id,
          anilist_id: i.anilist_id,
          title: i.title,
          cover_url: i.cover_url,
          user_score: i.user_score,
          watch_status: i.watch_status,
          episodes_watched: i.episodes_watched,
          total_episodes: i.total_episodes,
          position: mode === 'anilist_score' ? i.position : prev.position,
        });
      } else {
        newPayload.push({
          list_id: i.list_id,
          tier_id: i.tier_id,
          anilist_id: i.anilist_id,
          title: i.title,
          cover_url: i.cover_url,
          user_score: i.user_score,
          watch_status: i.watch_status,
          episodes_watched: i.episodes_watched,
          total_episodes: i.total_episodes,
          position: existingByAniList.size + newPayload.length,
        });
      }
    }

    if (existingPayload.length > 0) {
      const { error: upsertErr } = await supabase
        .from('tier_items')
        .upsert(existingPayload, { onConflict: 'id' });
      if (upsertErr) throw upsertErr;
    }

    if (newPayload.length > 0) {
      const { error: insertErr } = await supabase.from('tier_items').insert(newPayload);
      if (insertErr) throw insertErr;
    }

    return fetchAllItems(supabase, listId);
  }

  const all = readLocal<TierItem[]>(LOCAL_ITEMS_KEY, []);
  const otherLists = all.filter((i) => i.list_id !== listId);
  const existingByAniList = new Map<number, TierItem>(
    all.filter((i) => i.list_id === listId).map((i) => [i.anilist_id, i]),
  );

  for (const item of newItems) {
    const prev = existingByAniList.get(item.anilist_id);
    if (prev) {
      existingByAniList.set(item.anilist_id, {
        ...prev,
        title: item.title,
        cover_url: item.cover_url,
        user_score: item.user_score,
        watch_status: item.watch_status,
        episodes_watched: item.episodes_watched,
        total_episodes: item.total_episodes,
        tier_id: mode === 'anilist_score' ? item.tier_id : prev.tier_id,
      });
    } else {
      existingByAniList.set(item.anilist_id, item);
    }
  }

  const merged = Array.from(existingByAniList.values());
  writeLocal(LOCAL_ITEMS_KEY, [...otherLists, ...merged]);
  return merged;
}

/**
 * Fetches an anime list from AniList.
 * - Public usernames hit `https://graphql.anilist.co` directly from the browser (CORS-friendly!).
 * - `useMe: true` uses the `anilist-auth` Supabase Edge Function to include private entries.
 */
export async function fetchAniListAnimeList(options: {
  username?: string;
  useMe?: boolean;
  status?: string;
}): Promise<AniListAnimeEntry[]> {
  if (options.useMe) {
    if (!isSupabaseConfigured) {
      throw new Error('Configure Supabase and sign in with AniList to import your private list.');
    }
    const supabase = getSupabase()!;
    const { data, error } = await supabase.functions.invoke('anilist-auth', {
      body: {
        action: 'my_list',
        status: options.status ?? 'all',
      },
    });
    if (error || data?.error) {
      throw new Error(await getFunctionErrorMessage(data, error, 'Failed to fetch your AniList.'));
    }
    return (data?.items ?? []) as AniListAnimeEntry[];
  }

  const cleanUsername = (options.username ?? '').trim();
  if (!cleanUsername) {
    throw new Error('Please enter an AniList username.');
  }

  const variables: Record<string, unknown> = { userName: cleanUsername };
  if (options.status && options.status !== 'all') {
    variables.status = options.status.toUpperCase();
  }

  const res = await fetch(ANILIST_GRAPHQL_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ query: PUBLIC_LIST_QUERY, variables }),
  });

  const payload = await res.json();
  if (!res.ok || payload.errors) {
    const msg = payload.errors?.[0]?.message ?? `AniList API error (${res.status})`;
    if (msg.toLowerCase().includes('not found')) {
      throw new Error(`AniList user "${cleanUsername}" was not found.`);
    }
    throw new Error(msg);
  }

  const seen = new Set<number>();
  const entries: AniListAnimeEntry[] = [];
  for (const list of payload.data?.MediaListCollection?.lists ?? []) {
    for (const entry of list.entries ?? []) {
      const media = entry.media;
      if (!media || seen.has(media.id)) continue;
      seen.add(media.id);
      entries.push({
        anilist_id: media.id,
        title: media.title?.english || media.title?.romaji || media.title?.native || 'Untitled',
        cover_url:
          media.coverImage?.extraLarge ||
          media.coverImage?.large ||
          media.coverImage?.medium ||
          null,
        user_score: Math.floor(Number(entry.score ?? 0)),
        watch_status: String(entry.status ?? 'UNKNOWN').toLowerCase(),
        episodes_watched: Number(entry.progress ?? 0),
        total_episodes: Number(media.episodes ?? 0),
      });
    }
  }

  return entries;
}

export interface AniListSearchResult {
  anilist_id: number;
  title: string;
  romaji_title: string | null;
  cover_url: string | null;
  format: string | null;
  season_year: number | null;
  episodes: number;
  average_score: number | null;
}

const ANIME_SEARCH_QUERY = `
query ($search: String, $perPage: Int) {
  Page(page: 1, perPage: $perPage) {
    media(search: $search, type: ANIME, sort: [SEARCH_MATCH, POPULARITY_DESC]) {
      id
      title {
        english
        romaji
        native
      }
      coverImage {
        extraLarge
        large
        medium
      }
      format
      seasonYear
      episodes
      averageScore
    }
  }
}
`;

const searchResultsCache = new Map<string, AniListSearchResult[]>();

export async function searchAniListAnime(
  query: string,
  signal?: AbortSignal,
  perPage = 7,
): Promise<AniListSearchResult[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  const cacheKey = `${trimmed.toLowerCase()}::${perPage}`;
  const cached = searchResultsCache.get(cacheKey);
  if (cached) return cached;

  const res = await fetch(ANILIST_GRAPHQL_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      query: ANIME_SEARCH_QUERY,
      variables: { search: trimmed, perPage },
    }),
    signal,
  });

  if (res.status === 429) {
    throw new Error('AniList search rate limit reached — pause a moment and try again.');
  }
  if (!res.ok) {
    throw new Error('Could not reach AniList search right now.');
  }

  const payload = await res.json();
  const list = (payload.data?.Page?.media ?? []) as Array<{
    id: number;
    title?: { english?: string | null; romaji?: string | null; native?: string | null };
    coverImage?: { extraLarge?: string | null; large?: string | null; medium?: string | null };
    format?: string | null;
    seasonYear?: number | null;
    episodes?: number | null;
    averageScore?: number | null;
  }>;

  const results: AniListSearchResult[] = list.map((media) => {
    const title =
      media.title?.english || media.title?.romaji || media.title?.native || 'Untitled';
    const romaji = media.title?.romaji ?? null;
    return {
      anilist_id: media.id,
      title,
      romaji_title: romaji && romaji.toLowerCase() !== title.toLowerCase() ? romaji : null,
      cover_url:
        media.coverImage?.large ?? media.coverImage?.extraLarge ?? media.coverImage?.medium ?? null,
      format: media.format ?? null,
      season_year: media.seasonYear ?? null,
      episodes: media.episodes ?? 0,
      average_score: media.averageScore ?? null,
    };
  });

  if (searchResultsCache.size >= 100) {
    const oldestKey = searchResultsCache.keys().next().value;
    if (oldestKey !== undefined) searchResultsCache.delete(oldestKey);
  }
  searchResultsCache.set(cacheKey, results);
  return results;
}

export interface AniListMediaDetails {
  id: number;
  nativeTitle: string | null;
  romajiTitle: string | null;
  bannerImage: string | null;
  extraLargeCover: string | null;
  description: string | null;
  format: string | null;
  season: string | null;
  seasonYear: number | null;
  episodes: number | null;
  duration: number | null;
  averageScore: number | null;
  popularity: number | null;
  genres: string[];
  studio: string | null;
  status: string | null;
}

const MEDIA_DETAILS_QUERY = `
query ($id: Int) {
  Media(id: $id, type: ANIME) {
    id
    title {
      native
      romaji
      english
    }
    coverImage {
      extraLarge
      large
    }
    bannerImage
    description(asHtml: false)
    format
    season
    seasonYear
    episodes
    duration
    averageScore
    popularity
    genres
    status
    studios(isMain: true) {
      nodes {
        name
      }
    }
  }
}
`;

const mediaDetailsCache = new Map<number, AniListMediaDetails>();

function cleanAniListDescription(raw: string | null | undefined): string | null {
  if (!raw) return null;
  return raw
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?[^>]+(>|$)/g, '')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#039;/g, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function fetchAniListMediaDetails(
  anilistId: number,
  signal?: AbortSignal,
): Promise<AniListMediaDetails | null> {
  if (!anilistId || anilistId <= 0) return null;
  const cached = mediaDetailsCache.get(anilistId);
  if (cached) return cached;

  const res = await fetch(ANILIST_GRAPHQL_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ query: MEDIA_DETAILS_QUERY, variables: { id: anilistId } }),
    signal,
  });

  if (!res.ok) return null;
  const payload = await res.json();
  const media = payload.data?.Media;
  if (!media) return null;

  const details: AniListMediaDetails = {
    id: media.id,
    nativeTitle: media.title?.native ?? null,
    romajiTitle: media.title?.romaji ?? null,
    bannerImage: media.bannerImage ?? null,
    extraLargeCover: media.coverImage?.extraLarge ?? media.coverImage?.large ?? null,
    description: cleanAniListDescription(media.description),
    format: media.format ?? null,
    season: media.season ?? null,
    seasonYear: media.seasonYear ?? null,
    episodes: media.episodes ?? null,
    duration: media.duration ?? null,
    averageScore: media.averageScore ?? null,
    popularity: typeof media.popularity === 'number' ? media.popularity : null,
    genres: Array.isArray(media.genres) ? media.genres : [],
    studio: media.studios?.nodes?.[0]?.name ?? null,
    status: media.status ?? null,
  };

  mediaDetailsCache.set(anilistId, details);
  return details;
}

export interface AniListStats {
  /** Average score, 0-100. */
  average: number | null;
  /** Number of AniList users with it on their list. */
  popularity: number | null;
  year: number | null;
  studios: string[];
  episodes: number | null;
  genres: string[];
  romaji: string | null;
}

const STATS_QUERY = `
query ($ids: [Int]) {
  Page(page: 1, perPage: 50) {
    media(id_in: $ids, type: ANIME) {
      id
      averageScore
      popularity
      episodes
      genres
      startDate { year }
      title { romaji }
      studios(isMain: true) { nodes { name } }
    }
  }
}
`;

const statsCache = new Map<number, AniListStats | null>();

/** Facts for many anime at once, by anime id. Anime that AniList doesn't know are left out. */
export async function fetchAniListStats(
  anilistIds: readonly number[],
  signal?: AbortSignal,
): Promise<Map<number, AniListStats>> {
  const missing = [...new Set(anilistIds)].filter((id) => id > 0 && !statsCache.has(id));
  for (let i = 0; i < missing.length; i += 50) {
    const ids = missing.slice(i, i + 50);
    const res = await fetch(ANILIST_GRAPHQL_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ query: STATS_QUERY, variables: { ids } }),
      signal,
    });
    if (res.status === 429) {
      throw new Error('AniList is getting too many requests. Wait a minute and try again.');
    }
    if (!res.ok) throw new Error('Could not reach AniList right now.');
    const payload = await res.json();
    if (!payload.data?.Page?.media) throw new Error('Could not reach AniList right now.');
    for (const id of ids) statsCache.set(id, null);
    for (const media of payload.data.Page.media) {
      statsCache.set(media.id, {
        average: media.averageScore ?? null,
        popularity: media.popularity ?? null,
        year: media.startDate?.year ?? null,
        studios: (media.studios?.nodes ?? []).map((s: { name: string }) => s.name),
        episodes: media.episodes ?? null,
        genres: media.genres ?? [],
        romaji: media.title?.romaji ?? null,
      });
    }
  }
  const found = new Map<number, AniListStats>();
  for (const id of anilistIds) {
    const stats = statsCache.get(id);
    if (stats) found.set(id, stats);
  }
  return found;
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
