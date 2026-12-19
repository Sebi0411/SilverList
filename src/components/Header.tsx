import { useEffect, useRef, useState } from 'react';
import {
  Share2,
  LogIn,
  LogOut,
  Plus,
  Layers,
  BarChart3,
  Trash2,
  Link2,
  Cloud,
  HardDrive,
} from 'lucide-react';
import type { ListMode, PresenceMember, TierList, UserProfile } from '../types';

interface HeaderProps {
  activeMode: ListMode;
  onModeChange: (mode: ListMode) => void;
  lists: TierList[];
  activeList: TierList | null;
  onSelectList: (listId: string) => void;
  onCreateList: (mode: ListMode) => void;
  onDeleteList: (listId: string) => void;
  profile: UserProfile | null;
  isCloud: boolean;
  isGuestShareSession: boolean;
  presenceMembers: PresenceMember[];
  onOpenShare: () => void;
  onOpenAuth: () => void;
  onOpenLinkAniList: () => void;
  onSignOut: () => void;
}

export function Header({
  activeMode,
  onModeChange,
  lists,
  activeList,
  onSelectList,
  onCreateList,
  onDeleteList,
  profile,
  isCloud,
  isGuestShareSession,
  presenceMembers,
  onOpenShare,
  onOpenAuth,
  onOpenLinkAniList,
  onSignOut,
}: HeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  const modeLists = lists.filter((l) => l.mode === activeMode);

  return (
    <header className="sticky top-0 z-40 border-b border-zinc-800/80 bg-zinc-950/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
        {/* Brand */}
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-sky-500 font-black text-white shadow-lg shadow-indigo-500/20">
            SL
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-extrabold tracking-tight text-white">SilverList</h1>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                  isCloud
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                    : 'border-zinc-700 bg-zinc-900 text-zinc-400'
                }`}
                title={isCloud ? 'Synced via Supabase' : 'Local demo storage (configure Supabase to sync)'}
              >
                {isCloud ? <Cloud className="h-2.5 w-2.5" /> : <HardDrive className="h-2.5 w-2.5" />}
                {isCloud ? 'Live Sync' : 'Demo Mode'}
              </span>
            </div>
            <p className="hidden text-[11px] text-zinc-500 sm:block">
              Collaborative AniList Anime Tier Lists
            </p>
          </div>
        </div>

        {/* Mode Tabs */}
        <nav className="flex items-center gap-1 rounded-xl border border-zinc-800 bg-zinc-900 p-1">
          <button
            onClick={() => onModeChange('manual')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              activeMode === 'manual'
                ? 'bg-indigo-600 text-white shadow'
                : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            Manual Tier List
          </button>
          <button
            onClick={() => onModeChange('anilist_score')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              activeMode === 'anilist_score'
                ? 'bg-amber-500 text-zinc-950 shadow'
                : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            <BarChart3 className="h-3.5 w-3.5" />
            Auto-Score Tiers
          </button>
        </nav>

        {/* Right Controls */}
        <div className="flex items-center gap-2">
          {/* Active Collaborators Presence */}
          {presenceMembers.length > 0 && (
            <div className="hidden items-center -space-x-2 pr-1 sm:flex" title="Active collaborators">
              {presenceMembers.slice(0, 4).map((m) => (
                <div
                  key={m.clientId}
                  title={`${m.name}${m.isGuest ? ' (Guest)' : ''}`}
                  className="flex h-7 w-7 items-center justify-center overflow-hidden rounded-full border-2 border-zinc-950 text-[10px] font-bold text-white"
                  style={{ backgroundColor: m.color }}
                >
                  {m.avatarUrl ? (
                    <img src={m.avatarUrl} alt={m.name} className="h-full w-full object-cover" />
                  ) : (
                    m.name.slice(0, 2).toUpperCase()
                  )}
                </div>
              ))}
              {presenceMembers.length > 4 && (
                <div className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-zinc-950 bg-zinc-800 text-[10px] font-bold text-zinc-300">
                  +{presenceMembers.length - 4}
                </div>
              )}
            </div>
          )}

          {activeList && (
            <button
              onClick={onOpenShare}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-semibold text-zinc-100 transition hover:bg-zinc-700"
            >
              <Share2 className="h-3.5 w-3.5" />
              Share
            </button>
          )}

          {profile ? (
            <div className="relative" ref={menuRef}>
              <button
                onClick={() => setMenuOpen((o) => !o)}
                className="flex items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-900 py-1 pr-2.5 pl-1 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
              >
                {profile.avatar_url ? (
                  <img
                    src={profile.avatar_url}
                    alt={profile.display_name ?? 'User'}
                    className="h-6 w-6 rounded-lg object-cover"
                  />
                ) : (
                  <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-indigo-600 text-[10px] font-bold text-white">
                    {(profile.display_name ?? 'U').slice(0, 1).toUpperCase()}
                  </div>
                )}
                <span className="max-w-[100px] truncate hidden sm:inline">
                  {profile.display_name ?? profile.anilist_username ?? 'Account'}
                </span>
              </button>

              {menuOpen && (
                <div className="absolute right-0 mt-2 w-56 rounded-xl border border-zinc-800 bg-zinc-900 p-1.5 shadow-2xl">
                  <div className="border-b border-zinc-800 px-3 py-2">
                    <p className="truncate text-xs font-semibold text-white">
                      {profile.display_name ?? 'Signed in'}
                    </p>
                    {profile.anilist_username && (
                      <p className="text-[11px] text-sky-400">AniList: {profile.anilist_username}</p>
                    )}
                    {profile.email && !profile.email.endsWith('.local') && (
                      <p className="truncate text-[11px] text-zinc-500">{profile.email}</p>
                    )}
                  </div>
                  {!profile.anilist_username && (
                    <button
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenLinkAniList();
                      }}
                      className="mt-1 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs text-zinc-200 hover:bg-zinc-800"
                    >
                      <Link2 className="h-3.5 w-3.5 text-sky-400" />
                      Connect AniList
                    </button>
                  )}
                  <button
                    onClick={() => {
                      setMenuOpen(false);
                      onSignOut();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs text-rose-300 hover:bg-rose-500/10"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Sign out
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button
              onClick={onOpenAuth}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-zinc-950 transition hover:bg-zinc-200"
            >
              <LogIn className="h-3.5 w-3.5" />
              Sign in
            </button>
          )}
        </div>
      </div>

      {/* Sub-bar: list switcher for current tab */}
      <div className="border-t border-zinc-800/60 bg-zinc-950/60">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 overflow-x-auto px-4 py-2">
          <div className="flex items-center gap-1.5">
            {modeLists.map((l) => (
              <button
                key={l.id}
                onClick={() => onSelectList(l.id)}
                className={`whitespace-nowrap rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                  activeList?.id === l.id
                    ? 'border-indigo-500/50 bg-indigo-500/15 text-indigo-200'
                    : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                }`}
              >
                {l.title}
              </button>
            ))}
            {isGuestShareSession && activeList && !modeLists.some((l) => l.id === activeList.id) && (
              <span className="whitespace-nowrap rounded-lg border border-indigo-500/50 bg-indigo-500/15 px-2.5 py-1 text-xs font-medium text-indigo-200">
                {activeList.title} (Shared)
              </span>
            )}
            <button
              onClick={() => onCreateList(activeMode)}
              className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-dashed border-zinc-700 px-2.5 py-1 text-xs font-medium text-zinc-400 hover:border-zinc-500 hover:text-zinc-100"
            >
              <Plus className="h-3 w-3" />
              New List
            </button>
          </div>

          {activeList && !isGuestShareSession && modeLists.length > 0 && (
            <button
              onClick={() => onDeleteList(activeList.id)}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-zinc-500 hover:bg-rose-500/10 hover:text-rose-400"
              title="Delete current list"
            >
              <Trash2 className="h-3 w-3" />
              Delete
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
