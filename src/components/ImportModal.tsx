import { useState } from 'react';
import { X, Download, Sparkles, User, Loader2 } from 'lucide-react';
import type { AniListAnimeEntry, ListMode, UserProfile } from '../types';
import { SAMPLE_ANIME_ENTRIES } from '../lib/sampleData';
import { fetchAniListAnimeList } from '../lib/storage';
import { isSupabaseConfigured } from '../lib/supabase';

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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="relative w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-2xl">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="mb-5">
          <h2 className="text-xl font-bold text-white">Import from AniList</h2>
          <p className="mt-1 text-sm text-zinc-400">
            {mode === 'anilist_score'
              ? 'Entries are automatically normalized to 1–10 and arranged into score tiers.'
              : 'Entries are added to your Unranked pool so you can drag them into custom tiers.'}
          </p>
        </div>

        <div className="mb-4">
          <label className="mb-1.5 block text-xs font-medium text-zinc-400">Watch Status Filter</label>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-indigo-500"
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
            onClick={handleFetchMyAccount}
            disabled={loading}
            className="mb-4 flex w-full items-center justify-center gap-2 rounded-xl border border-[#02a9ff]/60 bg-[#0b1622] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#152232] disabled:opacity-60"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <User className="h-4 w-4 text-[#02a9ff]" />}
            Import My AniList ({profile.anilist_username})
          </button>
        )}

        <form onSubmit={handleFetchPublic} className="space-y-3">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-400">
              Public AniList Username
            </label>
            <input
              type="text"
              placeholder="e.g. Josh"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-indigo-500"
            />
          </div>

          <button
            type="submit"
            disabled={loading || !username.trim()}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-50"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            Import Anime List
          </button>
        </form>

        <p className="mt-2.5 text-[11px] text-zinc-500">
          Public AniList imports work directly in the browser—even in Demo Mode.
        </p>

        {error && (
          <div className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
            {error}
          </div>
        )}

        <div className="mt-5 flex flex-col gap-2 border-t border-zinc-800 pt-4">
          <button
            type="button"
            onClick={handleLoadSample}
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-zinc-700 bg-zinc-800/80 px-4 py-2 text-xs font-semibold text-zinc-200 transition hover:bg-zinc-700"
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
              className="text-center text-xs text-sky-400 hover:text-sky-300"
            >
              Have a private list? Connect your AniList account →
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
