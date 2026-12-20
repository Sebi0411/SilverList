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
  Disc3,
} from 'lucide-react';
import type { AppTab, ListMode, PresenceMember, TierList, UserProfile } from '../types';

interface HeaderProps {
  activeTab: AppTab;
  onTabChange: (tab: AppTab) => void;
  lists: TierList[];
  activeList: TierList | null;
  onSelectList: (listId: string) => void;
  onCreateList: (mode: ListMode) => void;
  profile: UserProfile | null;
  isCloud: boolean;
  isGuestShareSession: boolean;
  presenceMembers: PresenceMember[];
  yatoMode: boolean;
  onToggleYatoMode: () => void;
  onOpenShare: () => void;
  onOpenAuth: () => void;
  onOpenLinkAniList: () => void;
  onSignOut: () => void;
}

export function Header({
  activeTab,
  onTabChange,
  lists,
  activeList,
  onSelectList,
  onCreateList,
  profile,
  isCloud,
  isGuestShareSession,
  presenceMembers,
  yatoMode,
  onToggleYatoMode,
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

  const isWheelTab = activeTab === 'wheel';
  const modeLists = isWheelTab ? [] : lists.filter((l) => l.mode === activeTab);

  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.08] bg-[#06080d]/88 backdrop-blur-xl">
      <div className="mx-auto flex w-full flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-8 lg:px-12 xl:px-16">
        {/* Brand */}
        <div className="flex items-center gap-3">
          <div
            className="relative flex h-10 w-10 items-center justify-center rounded-xl border bg-gradient-to-br from-slate-700/85 via-slate-900 to-slate-950 text-base font-black tracking-tight shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]"
            style={{
              fontFamily: 'var(--font-display)',
              borderColor: 'var(--sl-accent-border)',
              boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.28), 0 4px 18px -4px var(--sl-accent-glow)',
            }}
          >
            <span className="bg-gradient-to-b from-white via-slate-100 to-slate-400 bg-clip-text text-transparent">
              SL
            </span>
          </div>
          <div className="flex items-center gap-2">
            <h1
              className="font-extrabold tracking-tight text-slate-100"
              style={{ fontFamily: 'var(--font-display)', fontSize: '1.22rem' }}
            >
              Silver
              <span
                className="transition-colors duration-300"
                style={{ color: 'var(--sl-accent-soft)' }}
              >
                List
              </span>
            </h1>
            {/* Clickable Hanko Seal — toggles Silver Soul / Yato Mode! */}
            <span className="group relative inline-flex items-center">
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleYatoMode();
                }}
                aria-pressed={yatoMode}
                aria-label={yatoMode ? 'Disable Yato Mode' : 'Activate Yato Mode'}
                className={`${
                  yatoMode ? 'hanko-seal-yato' : 'hanko-seal'
                } inline-flex h-[22px] w-[22px] rotate-[-4deg] cursor-pointer items-center justify-center rounded-[5px] border border-red-200/35 text-[11px] font-bold leading-none text-red-50 transition-all duration-200 select-none group-hover:rotate-[5deg] group-hover:scale-115 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-400/60`}
              >
                {yatoMode ? '夜' : '銀'}
              </button>
              <span className="pointer-events-none absolute top-full left-1/2 z-50 mt-2.5 -translate-x-1/2 translate-y-1 whitespace-nowrap rounded-lg border border-red-400/30 bg-[#0b0e16]/98 px-2.5 py-1 text-[11px] font-medium tracking-wide text-slate-100 opacity-0 shadow-xl shadow-black/80 transition-all duration-150 group-hover:translate-y-0 group-hover:opacity-100">
                {yatoMode
                  ? 'YATO MODE ACTIVE • Click to calm down'
                  : 'Silver Soul • Click to unleash Yato Mode'}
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
        </div>

        {/* Mode Tabs */}
        <nav className="flex items-center gap-1 rounded-xl border border-white/[0.09] bg-[#0c1018]/92 p-1 shadow-inner shadow-black/50">
          <button
            onClick={() => onTabChange('manual')}
            className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-semibold transition ${
              activeTab === 'manual'
                ? 'accent-tab-active'
                : 'border-transparent text-slate-400 hover:text-slate-100'
            }`}
          >
            <Layers className="h-4 w-4" />
            Manual Tier List
          </button>
          <button
            onClick={() => onTabChange('anilist_score')}
            className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-semibold transition ${
              activeTab === 'anilist_score'
                ? 'border-amber-300/40 bg-amber-400/15 text-amber-100 shadow-[0_0_20px_-6px_rgba(251,191,36,0.55)]'
                : 'border-transparent text-slate-400 hover:text-slate-100'
            }`}
          >
            <BarChart3 className="h-4 w-4" />
            Auto-Score Tiers
          </button>
          <button
            onClick={() => onTabChange('wheel')}
            className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-semibold transition ${
              activeTab === 'wheel'
                ? 'accent-tab-active'
                : 'border-transparent text-slate-400 hover:text-slate-100'
            }`}
          >
            <Disc3 className="h-4 w-4" />
            The Wheel™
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
                  className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-full border-2 border-[#06080d] text-xs font-bold text-white ring-1 ring-white/10"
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
                <div className="flex h-9 w-9 items-center justify-center rounded-full border-2 border-[#06080d] bg-slate-800 font-mono text-xs font-bold text-slate-300">
                  +{presenceMembers.length - 4}
                </div>
              )}
            </div>
          )}

          {activeList && !isWheelTab && (
            <button
              onClick={onOpenShare}
              className="inline-flex items-center gap-2 rounded-xl border border-white/[0.12] bg-white/[0.05] px-4 py-2 text-sm font-semibold text-slate-100 transition hover:border-white/25 hover:bg-white/[0.1]"
            >
              <Share2 className="h-4 w-4" style={{ color: 'var(--sl-accent-soft)' }} />
              Share
            </button>
          )}

          {profile ? (
            <div className="relative" ref={menuRef}>
              <button
                onClick={() => setMenuOpen((o) => !o)}
                aria-label={profile.display_name ?? profile.anilist_username ?? 'Account menu'}
                title={profile.display_name ?? profile.anilist_username ?? 'Account'}
                className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-full border-2 border-slate-400/35 bg-slate-900 shadow-[0_0_0_1px_rgba(255,255,255,0.06)] transition hover:scale-105 hover:border-white/60 focus:outline-none focus:ring-2 focus:ring-sky-400/40"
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
                <div className="silver-top-hairline absolute right-0 mt-2 w-60 rounded-xl border border-white/[0.12] bg-[#0b0e16]/98 p-1.5 shadow-2xl shadow-black/80 backdrop-blur-xl">
                  <div className="border-b border-white/[0.07] px-3 py-2.5">
                    <p className="truncate text-sm font-semibold text-white">
                      {profile.display_name ?? profile.anilist_username ?? 'Signed in'}
                    </p>
                    {profile.anilist_username && (
                      <p className="font-mono text-xs" style={{ color: 'var(--sl-accent-soft)' }}>
                        AniList: {profile.anilist_username}
                      </p>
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
                      <Link2 className="h-4 w-4" style={{ color: 'var(--sl-accent-soft)' }} />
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

      {/* Sub-bar: list switcher for tier list tabs */}
      {!isWheelTab && (
        <div className="border-t border-white/[0.05] bg-[#090c13]/75">
          <div className="mx-auto flex w-full items-center gap-1.5 overflow-x-auto px-4 py-1.5 sm:px-8 lg:px-12 xl:px-16">
            {modeLists.map((l) => (
              <button
                key={l.id}
                onClick={() => onSelectList(l.id)}
                className={`whitespace-nowrap rounded-lg border px-3 py-1 text-sm font-medium transition ${
                  activeList?.id === l.id
                    ? 'accent-chip-active'
                    : 'border-white/[0.06] bg-white/[0.025] text-slate-400 hover:border-white/15 hover:text-slate-100'
                }`}
              >
                {l.title}
              </button>
            ))}
            {isGuestShareSession && activeList && !modeLists.some((l) => l.id === activeList.id) && (
              <span className="accent-chip-active whitespace-nowrap rounded-lg border px-3 py-1 text-sm font-medium">
                {activeList.title} (Shared)
              </span>
            )}
            <button
              onClick={() => onCreateList(activeTab)}
              className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-dashed border-white/15 px-3 py-1 text-sm font-medium text-slate-400 transition hover:border-white/35 hover:text-slate-100"
            >
              <Plus className="h-3.5 w-3.5" />
              New List
            </button>
          </div>
        </div>
      )}

      {/* Dynamic brushed-silver / Yato crimson shimmer line */}
      <div
        className="h-px w-full transition-all duration-500"
        style={{
          background:
            'linear-gradient(90deg, transparent, var(--sl-hairline-mid) 50%, transparent)',
        }}
      />
    </header>
  );
}
