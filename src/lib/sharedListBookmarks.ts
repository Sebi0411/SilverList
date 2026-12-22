import type { ListMode } from '../types';

export interface SharedListBookmark {
  listId: string;
  shareCode: string;
  title: string;
  mode: ListMode;
  savedAt: string;
}

const SHARED_LISTS_KEY = 'silverlist_shared_lists_v1';
const MAX_SHARED_BOOKMARKS = 20;

function isValidMode(value: unknown): value is ListMode {
  return value === 'manual' || value === 'anilist_score';
}

export function readSharedBookmarks(): SharedListBookmark[] {
  try {
    const raw = localStorage.getItem(SHARED_LISTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (entry): entry is SharedListBookmark =>
          Boolean(
            entry &&
              typeof entry === 'object' &&
              typeof entry.listId === 'string' &&
              entry.listId.length > 0 &&
              typeof entry.shareCode === 'string' &&
              entry.shareCode.length > 0 &&
              typeof entry.title === 'string' &&
              isValidMode(entry.mode),
          ),
      )
      .map((entry) => ({
        listId: entry.listId,
        shareCode: entry.shareCode,
        title: entry.title || 'Untitled Tier List',
        mode: entry.mode,
        savedAt: typeof entry.savedAt === 'string' ? entry.savedAt : new Date(0).toISOString(),
      }))
      .sort((a, b) => b.savedAt.localeCompare(a.savedAt))
      .slice(0, MAX_SHARED_BOOKMARKS);
  } catch {
    return [];
  }
}

export function saveSharedBookmarks(bookmarks: SharedListBookmark[]): void {
  try {
    localStorage.setItem(SHARED_LISTS_KEY, JSON.stringify(bookmarks.slice(0, MAX_SHARED_BOOKMARKS)));
  } catch {
    // Ignore storage quota errors
  }
}

export function upsertSharedBookmark(
  existing: SharedListBookmark[],
  incoming: Omit<SharedListBookmark, 'savedAt'> & { savedAt?: string },
): SharedListBookmark[] {
  const nextEntry: SharedListBookmark = {
    listId: incoming.listId,
    shareCode: incoming.shareCode,
    title: incoming.title.trim() || 'Untitled Tier List',
    mode: incoming.mode,
    savedAt: incoming.savedAt ?? new Date().toISOString(),
  };
  const rest = existing.filter((b) => b.listId !== incoming.listId);
  return [nextEntry, ...rest].slice(0, MAX_SHARED_BOOKMARKS);
}

export function updateSharedBookmarkTitle(
  existing: SharedListBookmark[],
  listId: string,
  title: string,
): SharedListBookmark[] {
  const cleanTitle = title.trim() || 'Untitled Tier List';
  let changed = false;
  const next = existing.map((b) => {
    if (b.listId !== listId || b.title === cleanTitle) return b;
    changed = true;
    return { ...b, title: cleanTitle };
  });
  return changed ? next : existing;
}

export function removeSharedBookmark(
  existing: SharedListBookmark[],
  listId: string,
): SharedListBookmark[] {
  const next = existing.filter((b) => b.listId !== listId);
  return next.length === existing.length ? existing : next;
}
