import { useEffect, useState } from 'react';
import { m } from 'framer-motion';
import { X, Download, Sparkles, User, Loader2 } from 'lucide-react';
import type { AniListAnimeEntry, ListMode, UserProfile } from '../types';
import { SAMPLE_ANIME_ENTRIES } from '../lib/sampleData';
import { fetchAniListAnimeList } from '../lib/storage';
import { isSupabaseConfigured } from '../lib/supabase';
import { dialogProps } from '../lib/dialogProps';

interface ImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  mode: ListMode;
  profile: UserProfile | null;
  defaultUsername?: string | null;
  onImport: (entries: AniListAnimeEntry[], sourceUsername: string | null) => Promise<void>;
  onOpenLinkAniList: () => void;
}

export function ImportModal({
  isOpen,
  onClose,
  mode,
  profile,
  defaultUsername,
  onImport,
  onOpenLinkAniList,
}: ImportModalProps) {
  const [username, setUsername] = useState(defaultUsername ?? profile?.anilist_username ?? '');
  const [status, setStatus] = useState<string>('completed');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [prevSyncKey, setPrevSyncKey] = useState(
    `${isOpen}:${defaultUsername ?? ''}:${profile?.anilist_username ?? ''}`,
  );

  // Sync suggested username & clear stale error whenever the modal opens or defaults change
  const syncKey = `${isOpen}:${defaultUsername ?? ''}:${profile?.anilist_username ?? ''}`;
  if (prevSyncKey !== syncKey) {
    setPrevSyncKey(syncKey);
    if (isOpen) {
      setError(null);
      const suggested = defaultUsername ?? profile?.anilist_username ?? '';
      if (!username && suggested) setUsername(suggested);
    }
  }

  // Close on Escape
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleFetchPublic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const entries = await fetchAniListAnimeList({ username: username.trim(), status });
      if (entries.length === 0) {
        setError('No anime entries found for that AniList username and filter.');
        return;
      }
      await onImport(entries, username.trim());
      onClose();
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : typeof err === 'object' && err !== null && 'message' in err
            ? String((err as { message: unknown }).message)
            : 'Failed to import from AniList.';
      setError(message);
    } finally {
      setLoading(false);
    }
  };

  const handleFetchMyAccount = async () => {
    setLoading(true);
    setError(null);
    try {
      const entries = await fetchAniListAnimeList({ useMe: true, status });
      if (entries.length === 0) {
        setError('No anime entries found on your linked AniList account for this filter.');
        return;
      }
      await onImport(entries, profile?.anilist_username ?? 'My AniList');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to import your AniList.');
    } finally {
      setLoading(false);
    }
  };

  const handleLoadSample = async () => {
    setLoading(true);
    setError(null);
    try {
      await onImport(SAMPLE_ANIME_ENTRIES, 'DemoUser');
      onClose();
    } finally {
      setLoading(false);
    }
  };

  return (
    <m.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.16 }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <m.div
        initial={{ opacity: 0, scale: 0.94, y: 14 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 420, damping: 30 }}
        className="manga-panel silver-top-hairline relative w-full max-w-md rounded-xl p-6"
        onClick={(e) => e.stopPropagation()}
        {...dialogProps('Import from AniList')}
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
          aria-label="Close"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="mb-5">
          <h2
            style={{ fontFamily: 'var(--font-display)' }}
            className="text-xl font-black uppercase tracking-tight text-white"
          >
            Import from AniList
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            {mode === 'anilist_score'
              ? 'Entries are automatically normalized to 1–10 and arranged into score tiers.'
              : 'Entries are added to your Unranked pool so you can drag them into custom tiers.'}
          </p>
        </div>

        <div className="mb-4">
          <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-400">
            Watch Status Filter
          </label>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="w-full rounded-xl border border-white/12 bg-[#060911] px-3 py-2 text-sm text-slate-100 outline-none transition focus:border-white/35"
          >
            <option value="completed">Completed</option>
            <option value="current">Watching</option>
            <option value="all">All Statuses</option>
            <option value="paused">Paused</option>
            <option value="dropped">Dropped</option>
            <option value="planning">Planning</option>
          </select>
        </div>

        {/* One-click import if AniList account is linked */}
        {profile?.anilist_username && (
          <button
            type="button"
            onClick={handleFetchMyAccount}
            disabled={loading}
            className="mb-4 flex w-full items-center justify-center gap-2 rounded-xl border border-[#02a9ff]/60 bg-[#0b1622] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#152232] disabled:opacity-60"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <User className="h-4 w-4 text-[#02a9ff]" />
            )}
            Import My AniList ({profile.anilist_username})
          </button>
        )}

        <form onSubmit={handleFetchPublic} className="space-y-3">
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-400">
              Public AniList Username
            </label>
            <input
              type="text"
              placeholder="e.g. Josh"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full rounded-xl border border-white/12 bg-[#060911] px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 outline-none transition focus:border-white/35"
            />
          </div>

          <button
            type="submit"
            disabled={loading || !username.trim()}
            className="btn-silver flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-extrabold transition disabled:opacity-50"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            Import Anime List
          </button>
        </form>

        <p className="mt-2.5 text-[11px] text-slate-500">
          Public AniList imports work directly in the browser—even in Demo Mode.
        </p>

        {error && (
          <div className="mt-4 rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-200">
            {error}
          </div>
        )}

        <div className="mt-5 flex flex-col gap-2 border-t border-white/[0.08] pt-4">
          <button
            type="button"
            onClick={handleLoadSample}
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/12 bg-white/[0.05] px-4 py-2 text-xs font-semibold text-slate-200 transition hover:border-white/25 hover:bg-white/[0.1]"
          >
            <Sparkles className="h-3.5 w-3.5 text-amber-400" />
            Load Sample Anime Pack (12 popular titles)
          </button>

          {isSupabaseConfigured && !profile?.anilist_username && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenLinkAniList();
              }}
              className="text-center text-xs font-medium transition hover:underline"
              style={{ color: 'var(--sl-accent-soft)' }}
            >
              Have a private list? Connect your AniList account &rarr;
            </button>
          )}
        </div>
      </m.div>
    </m.div>
  );
}
