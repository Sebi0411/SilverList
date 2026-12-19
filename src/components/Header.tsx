import { useEffect, useRef, useState } from 'react';
import {
  Share2,
  LogIn,
  LogOut,
  Plus,
  Layers,
  BarChart3,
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
    <header className="sticky top-0 z-40 border-b border-white/[0.08] bg-[#080a10]/82 backdrop-blur-xl">
      <div className="mx-auto flex w-full flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-8 lg:px-12 xl:px-16">
        {/* Brand */}
        <div className="flex items-center gap-3">
          <div className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-slate-300/25 bg-gradient-to-br from-slate-700/80 via-slate-900 to-slate-950 font-[var(--font-display)] text-base font-extrabold tracking-tight text-slate-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.25),0_4px_16px_-4px_rgba(125,211,252,0.28)]">
            <span className="bg-gradient-to-b from-white via-slate-200 to-slate-400 bg-clip-text text-transparent">
              SL
            </span>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1
                className="font-extrabold tracking-tight text-slate-100"
                style={{ fontFamily: 'var(--font-display)', fontSize: '1.15rem' }}
              >
                Silver<span className="text-sky-300">List</span>
              </h1>
              <span className="group relative inline-flex items-center">
                <span
                  tabIndex={0}
                  aria-label="Odd jobs, ranked with soul."
                  className="hanko-seal inline-flex h-[20px] w-[20px] rotate-[-4deg] cursor-default items-center justify-center rounded-[4px] border border-red-300/25 text-[10px] font-bold leading-none text-red-50/95 transition-all duration-200 select-none group-hover:rotate-[4deg] group-hover:scale-110 group-hover:border-red-200/50 group-hover:shadow-[0_0_14px_rgba(201,61,52,0.65)] focus:outline-none focus:ring-2 focus:ring-red-400/50"
                >
                  銀
                </span>
                <span className="pointer-events-none absolute top-full left-1/2 z-50 mt-2 -translate-x-1/2 translate-y-1 whitespace-nowrap rounded-lg border border-red-400/25 bg-[#0e121b]/95 px-2.5 py-1 text-[11px] font-medium tracking-wide text-slate-200 opacity-0 shadow-xl shadow-black/70 backdrop-blur-md transition-all duration-150 group-hover:translate-y-0 group-hover:opacity-100 group-focus-within:translate-y-0 group-focus-within:opacity-100">
                  Odd jobs, ranked with soul.
                </span>
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-medium tracking-wide ${
                  isCloud
                    ? 'border-emerald-400/25 bg-emerald-400/10 text-emerald-300'
                    : 'border-white/10 bg-white/[0.04] text-slate-400'
                }`}
                title={isCloud ? 'Synced via Supabase' : 'Local demo storage (configure Supabase to sync)'}
              >
                {isCloud ? <Cloud className="h-2.5 w-2.5" /> : <HardDrive className="h-2.5 w-2.5" />}
                {isCloud ? 'LIVE' : 'DEMO'}
              </span>
            </div>
            <p className="hidden text-[11px] tracking-wide text-slate-400/80 sm:block">
              Collaborative Anime Tier Lists
            </p>
          </div>
        </div>

        {/* Mode Tabs */}
        <nav className="flex items-center gap-1 rounded-xl border border-white/[0.08] bg-[#0e121b]/90 p-1 shadow-inner shadow-black/40">
          <button
            onClick={() => onModeChange('manual')}
            className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-semibold transition ${
              activeMode === 'manual'
                ? 'border-sky-300/35 bg-sky-400/15 text-sky-100 shadow-[0_0_18px_-6px_rgba(56,189,248,0.55)]'
                : 'border-transparent text-slate-400 hover:text-slate-100'
            }`}
          >
            <Layers className="h-4 w-4" />
            Manual Tier List
          </button>
          <button
            onClick={() => onModeChange('anilist_score')}
            className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-semibold transition ${
              activeMode === 'anilist_score'
                ? 'border-amber-300/35 bg-amber-400/15 text-amber-100 shadow-[0_0_18px_-6px_rgba(251,191,36,0.5)]'
                : 'border-transparent text-slate-400 hover:text-slate-100'
            }`}
          >
            <BarChart3 className="h-4 w-4" />
            Auto-Score Tiers
          </button>
        </nav>

        {/* Right Controls */}
        <div className="flex items-center gap-2.5">
          {/* Active Collaborators Presence */}
          {presenceMembers.length > 0 && (
            <div className="hidden items-center -space-x-2 pr-1 sm:flex" title="Active collaborators">
              {presenceMembers.slice(0, 4).map((m) => (
                <div
                  key={m.clientId}
                  title={`${m.name}${m.isGuest ? ' (Guest)' : ''}`}
                  className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-full border-2 border-[#080a10] text-xs font-bold text-white ring-1 ring-white/10"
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
                <div className="flex h-9 w-9 items-center justify-center rounded-full border-2 border-[#080a10] bg-slate-800 font-mono text-xs font-bold text-slate-300">
                  +{presenceMembers.length - 4}
                </div>
              )}
            </div>
          )}

          {activeList && (
            <button
              onClick={onOpenShare}
              className="inline-flex items-center gap-2 rounded-xl border border-white/[0.12] bg-white/[0.05] px-4 py-2 text-sm font-semibold text-slate-100 transition hover:border-white/25 hover:bg-white/[0.1]"
            >
              <Share2 className="h-4 w-4 text-sky-300" />
              Share
            </button>
          )}

          {profile ? (
            <div className="relative" ref={menuRef}>
              <button
                onClick={() => setMenuOpen((o) => !o)}
                aria-label={profile.display_name ?? profile.anilist_username ?? 'Account menu'}
                title={profile.display_name ?? profile.anilist_username ?? 'Account'}
                className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-full border-2 border-slate-400/30 bg-slate-900 shadow-[0_0_0_1px_rgba(255,255,255,0.06)] transition hover:border-sky-300/60 focus:outline-none focus:ring-2 focus:ring-sky-400/40"
              >
                {profile.avatar_url ? (
                  <img
                    src={profile.avatar_url}
                    alt={profile.display_name ?? 'User'}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-slate-700 text-sm font-bold text-white">
                    {(profile.display_name ?? 'U').slice(0, 1).toUpperCase()}
                  </div>
                )}
              </button>

              {menuOpen && (
                <div className="silver-top-hairline absolute right-0 mt-2 w-60 rounded-xl border border-white/[0.1] bg-[#0e121b]/95 p-1.5 shadow-2xl shadow-black/70 backdrop-blur-xl">
                  <div className="border-b border-white/[0.07] px-3 py-2.5">
                    <p className="truncate text-sm font-semibold text-white">
                      {profile.display_name ?? profile.anilist_username ?? 'Signed in'}
                    </p>
                    {profile.anilist_username && (
                      <p className="font-mono text-xs text-sky-300">AniList: {profile.anilist_username}</p>
                    )}
                    {profile.email && !profile.email.endsWith('.local') && (
                      <p className="truncate text-xs text-slate-500">{profile.email}</p>
                    )}
                  </div>
                  {!profile.anilist_username && (
                    <button
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenLinkAniList();
                      }}
                      className="mt-1 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-slate-200 hover:bg-white/[0.06]"
                    >
                      <Link2 className="h-4 w-4 text-sky-300" />
                      Connect AniList
                    </button>
                  )}
                  <button
                    onClick={() => {
                      setMenuOpen(false);
                      onSignOut();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-rose-300 hover:bg-rose-500/10"
                  >
                    <LogOut className="h-4 w-4" />
                    Sign out
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button
              onClick={onOpenAuth}
              className="btn-silver inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition"
            >
              <LogIn className="h-4 w-4" />
              Sign in
            </button>
          )}
        </div>
      </div>

      {/* Sub-bar: list switcher for current tab */}
      <div className="border-t border-white/[0.05] bg-[#0a0d14]/70">
        <div className="mx-auto flex w-full items-center gap-1.5 overflow-x-auto px-4 py-1.5 sm:px-8 lg:px-12 xl:px-16">
          {modeLists.map((l) => (
            <button
              key={l.id}
              onClick={() => onSelectList(l.id)}
              className={`whitespace-nowrap rounded-lg border px-3 py-1 text-sm font-medium transition ${
                activeList?.id === l.id
                  ? 'border-sky-300/35 bg-sky-400/12 text-sky-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
                  : 'border-white/[0.06] bg-white/[0.025] text-slate-400 hover:border-white/15 hover:text-slate-100'
              }`}
            >
              {l.title}
            </button>
          ))}
          {isGuestShareSession && activeList && !modeLists.some((l) => l.id === activeList.id) && (
            <span className="whitespace-nowrap rounded-lg border border-sky-300/35 bg-sky-400/12 px-3 py-1 text-sm font-medium text-sky-100">
              {activeList.title} (Shared)
            </span>
          )}
          <button
            onClick={() => onCreateList(activeMode)}
            className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-dashed border-white/15 px-3 py-1 text-sm font-medium text-slate-400 transition hover:border-sky-300/40 hover:text-slate-100"
          >
            <Plus className="h-3.5 w-3.5" />
            New List
          </button>
        </div>
      </div>

      {/* Subtle brushed-silver bottom shimmer line */}
      <div className="h-px w-full bg-gradient-to-r from-transparent via-sky-300/25 to-transparent" />
    </header>
  );
}
