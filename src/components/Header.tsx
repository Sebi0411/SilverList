import { useEffect, useRef, useState } from 'react';
import { m } from 'framer-motion';
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  horizontalListSortingStrategy,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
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
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { AppTab, ListMode, PresenceMember, TierList, UserProfile } from '../types';
import type { SharedListBookmark } from '../lib/sharedListBookmarks';

interface SortableListChipProps {
  list: TierList;
  isActive: boolean;
  isDraggable: boolean;
  onSelect: (listId: string) => void;
}

function SortableListChip({ list, isActive, isDraggable, onSelect }: SortableListChipProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: list.id,
    disabled: !isDraggable,
  });

  const style: React.CSSProperties = {
    transform: transform
      ? CSS.Transform.toString({ ...transform, y: 0, scaleX: 1, scaleY: 1 })
      : undefined,
    transition,
    zIndex: isDragging ? 30 : undefined,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...(isDraggable ? attributes : {})}
      {...(isDraggable ? listeners : {})}
      className={`shrink-0 ${isDragging ? 'opacity-90' : ''}`}
    >
      <button
        type="button"
        onClick={() => onSelect(list.id)}
        title={isDraggable ? 'Click to open • Drag to reorder' : list.title}
        className={`kinetic-skew whitespace-nowrap rounded-md border px-3 py-1 text-xs font-bold tracking-wide transition ${
          isDraggable ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
        } ${
          isActive
            ? 'accent-chip-active'
            : 'border-white/[0.08] bg-white/[0.03] text-slate-400 hover:border-white/20 hover:text-slate-100'
        } ${isDragging ? 'shadow-lg shadow-black/70 ring-1 ring-white/30' : ''}`}
      >
        <span className="kinetic-unskew inline-block">{list.title}</span>
      </button>
    </div>
  );
}

interface HeaderProps {
  activeTab: AppTab;
  onTabChange: (tab: AppTab) => void;
  lists: TierList[];
  sharedBookmarks: SharedListBookmark[];
  activeList: TierList | null;
  onSelectList: (listId: string) => void;
  onSelectSharedBookmark: (bookmark: SharedListBookmark) => void;
  onRemoveSharedBookmark: (listId: string) => void;
  onReorderLists: (mode: ListMode, orderedIds: string[]) => void;
  onCreateList: (mode: ListMode) => void;
  profile: UserProfile | null;
  isCloud: boolean;
  isGuestShareSession: boolean;
  presenceMembers: PresenceMember[];
  yatoMode: boolean;
  onToggleYatoMode: (origin?: { x: number; y: number }) => void;
  soundMuted: boolean;
  onToggleSoundMuted: () => void;
  canOpenCurtainCall?: boolean;
  onOpenCurtainCall?: () => void;
  onOpenShare: () => void;
  onOpenAuth: () => void;
  onOpenLinkAniList: () => void;
  onSignOut: () => void;
}

const NAV_TABS: { id: AppTab; label: string; shortLabel: string; icon: typeof Layers }[] = [
  { id: 'manual', label: 'Manual Tier List', shortLabel: 'Manual', icon: Layers },
  { id: 'anilist_score', label: 'Auto-Score Tiers', shortLabel: 'Auto-Score', icon: BarChart3 },
  { id: 'wheel', label: 'The Wheel™', shortLabel: 'Wheel', icon: Disc3 },
];

export function Header({
  activeTab,
  onTabChange,
  lists,
  sharedBookmarks,
  activeList,
  onSelectList,
  onSelectSharedBookmark,
  onRemoveSharedBookmark,
  onReorderLists,
  onCreateList,
  profile,
  isCloud,
  isGuestShareSession,
  presenceMembers,
  yatoMode,
  onToggleYatoMode,
  soundMuted,
  onToggleSoundMuted,
  canOpenCurtainCall = false,
  onOpenCurtainCall,
  onOpenShare,
  onOpenAuth,
  onOpenLinkAniList,
  onSignOut,
}: HeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [headerHidden, setHeaderHidden] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // Auto-hide the sticky header while scrolling down on mobile, show it again on scroll up.
  useEffect(() => {
    let lastY = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      if (menuOpen || y < 56) {
        setHeaderHidden(false);
      } else if (y - lastY > 8) {
        setHeaderHidden(true);
      } else if (lastY - y > 8) {
        setHeaderHidden(false);
      }
      lastY = y;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [menuOpen]);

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
  const modeSharedBookmarks = isWheelTab
    ? []
    : sharedBookmarks.filter((b) => b.mode === activeTab && !modeLists.some((l) => l.id === b.listId));

  const listSensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
  );

  const handleListDragEnd = (event: DragEndEvent) => {
    if (isWheelTab) return;
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = modeLists.findIndex((l) => l.id === active.id);
    const newIndex = modeLists.findIndex((l) => l.id === over.id);
    if (oldIndex === -1 || newIndex === -1) return;
    const reordered = arrayMove(modeLists, oldIndex, newIndex);
    onReorderLists(
      activeTab,
      reordered.map((l) => l.id),
    );
  };

  return (
    <>
    <m.header
      layoutRoot
      className={`sticky top-0 z-40 border-b-2 border-white/[0.1] bg-[#05070c]/92 backdrop-blur-xl transition-transform duration-200 lg:translate-y-0 ${
        headerHidden ? '-translate-y-full' : 'translate-y-0'
      }`}
    >
      <div className="mx-auto flex w-full items-center justify-between gap-2 px-3 py-2 sm:px-8 lg:grid lg:grid-cols-[1fr_auto_1fr] lg:items-center lg:gap-3 lg:px-12 lg:py-2.5 xl:px-16">
        {/* Brand Lockup — Bold Manga-Ink Crest + Clickable Yoshiwara Yato Seal */}
        <div className="flex min-w-0 items-center gap-2 sm:gap-3 lg:justify-self-start">
          <m.div
            whileHover={{ scale: 1.06, rotate: -3 }}
            transition={{ type: 'spring', stiffness: 420, damping: 20 }}
            className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border-2 bg-gradient-to-br from-slate-800 via-[#0a0d16] to-black text-sm font-black tracking-tight sm:h-10 sm:w-10 sm:text-base"
            style={{
              fontFamily: 'var(--font-display)',
              borderColor: 'var(--sl-accent)',
              boxShadow: '3px 3px 0px var(--sl-panel-shadow), 0 0 18px -4px var(--sl-accent-glow)',
            }}
          >
            <span className="bg-gradient-to-b from-white via-slate-100 to-slate-400 bg-clip-text text-transparent">
              SL
            </span>
          </m.div>

          <div className="flex min-w-0 items-center gap-1.5 sm:gap-2.5">
            <h1
              className="truncate text-lg font-black uppercase tracking-tight text-white sm:text-xl"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Silver
              <span
                className="transition-colors duration-300"
                style={{ color: 'var(--sl-accent-soft)' }}
              >
                List
              </span>
            </h1>

            {/* Interactive Hanko Seal — unleashes Yoshiwara Yato Mode with Canvas ripple */}
            <span className="group relative inline-flex shrink-0 items-center">
              <m.button
                type="button"
                whileHover={{ scale: 1.18, rotate: 6 }}
                whileTap={{ scale: 0.9 }}
                onClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  e.currentTarget.blur();
                  onToggleYatoMode({
                    x: rect.left + rect.width / 2,
                    y: rect.top + rect.height / 2,
                  });
                }}
                aria-pressed={yatoMode}
                aria-label={yatoMode ? 'Disable Yato Mode' : 'Activate Yato Mode'}
                className={`${
                  yatoMode ? 'hanko-seal-yato' : 'hanko-seal'
                } inline-flex h-[24px] w-[24px] -rotate-6 cursor-pointer items-center justify-center rounded-[5px] border border-red-200/45 text-xs font-bold leading-none text-red-50 select-none focus:outline-none sm:h-[25px] sm:w-[25px]`}
              >
                {yatoMode ? '夜' : '銀'}
              </m.button>
              <span className="pointer-events-none absolute top-full left-1/2 z-50 mt-2.5 hidden -translate-x-1/2 translate-y-1 whitespace-nowrap rounded-lg border border-red-400/35 bg-[#090c14]/98 px-2.5 py-1 text-[11px] font-semibold tracking-wide text-slate-100 opacity-0 shadow-2xl shadow-black/90 transition-all duration-150 group-hover:translate-y-0 group-hover:opacity-100 sm:block">
                {yatoMode
                  ? 'YOSHIWARA YATO MODE • Click to calm down'
                  : 'Silver Soul • Click to unleash Yoshiwara Yato Mode'}
              </span>
            </span>

            <span
              className={`hidden items-center gap-1 rounded border px-2 py-0.5 font-mono text-[10px] font-bold tracking-wider sm:inline-flex ${
                isCloud
                  ? 'border-emerald-400/35 bg-emerald-400/12 text-emerald-300'
                  : 'border-white/15 bg-white/[0.05] text-slate-400'
              }`}
              title={isCloud ? 'Synced via Supabase' : 'Saved only in this browser (not synced)'}
            >
              {isCloud ? <Cloud className="h-2.5 w-2.5" /> : <HardDrive className="h-2.5 w-2.5" />}
              {isCloud ? 'LIVE' : 'DEMO'}
            </span>
          </div>
        </div>

        {/* Kinetic Skewed Manga Mode Tabs — desktop only (mobile uses bottom tab bar) */}
        <nav className="hidden items-center gap-1.5 rounded-xl border-2 border-white/[0.1] bg-[#0a0e17] p-1 shadow-[3px_3px_0px_rgba(0,0,0,0.75)] lg:flex lg:justify-self-center">
          {NAV_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => onTabChange(tab.id)}
                className={`kinetic-skew relative rounded-lg px-4 py-2 text-sm font-bold tracking-tight transition-colors ${
                  active ? 'text-white' : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {active && (
                  <m.span
                    layoutId="activeNavTabPlate"
                    layoutDependency={activeTab}
                    transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                    className="accent-tab-active absolute inset-0 rounded-lg border"
                  />
                )}
                <span className="kinetic-unskew relative z-10 inline-flex items-center gap-2">
                  <Icon className="h-4 w-4" />
                  {tab.label}
                </span>
              </button>
            );
          })}
        </nav>

        {/* Right Controls — icon-only on mobile to keep the header to one slim row */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5 lg:justify-self-end">
          {presenceMembers.length > 0 && (
            <div className="hidden items-center -space-x-2 pr-1 sm:flex" title="Active collaborators">
              {presenceMembers.slice(0, 4).map((m) => (
                <div
                  key={m.clientId}
                  title={`${m.name}${m.isGuest ? ' (Guest)' : ''}`}
                  className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-full border-2 border-[#05070c] text-xs font-bold text-white ring-1 ring-white/15"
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
                <div className="flex h-9 w-9 items-center justify-center rounded-full border-2 border-[#05070c] bg-slate-800 font-mono text-xs font-bold text-slate-300">
                  +{presenceMembers.length - 4}
                </div>
              )}
            </div>
          )}

          {canOpenCurtainCall && onOpenCurtainCall && (
            <m.button
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.96 }}
              onClick={onOpenCurtainCall}
              aria-label="Open Shrine"
              title="Open Shrine — 3D WebGL Pantheon"
              className="group inline-flex h-9 w-9 items-center justify-center rounded-lg border-2 border-white/[0.16] bg-white/[0.06] text-sm font-bold text-slate-100 shadow-[3px_3px_0px_rgba(0,0,0,0.65)] transition hover:border-white/35 hover:bg-white/[0.12] lg:kinetic-skew lg:h-auto lg:w-auto lg:px-3.5 lg:py-2"
            >
              <span className="inline-flex items-center gap-2 lg:kinetic-unskew">
                <span
                  className="inline-flex h-5 w-5 items-center justify-center rounded-[4px] border border-white/[0.16] bg-white/[0.06] text-[11px] font-black leading-none"
                  style={{
                    color: 'var(--sl-accent-soft)',
                    fontFamily: 'var(--font-serif-jp)',
                  }}
                >
                  社
                </span>
                <span className="hidden lg:inline">Shrine</span>
              </span>
            </m.button>
          )}

          {activeList && !isWheelTab && (
            <m.button
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.96 }}
              onClick={onOpenShare}
              aria-label="Share list"
              title="Share"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border-2 border-white/[0.16] bg-white/[0.06] text-sm font-bold text-slate-100 shadow-[3px_3px_0px_rgba(0,0,0,0.65)] transition hover:border-white/35 hover:bg-white/[0.12] lg:kinetic-skew lg:h-auto lg:w-auto lg:px-4 lg:py-2"
            >
              <span className="inline-flex items-center gap-2 lg:kinetic-unskew">
                <Share2 className="h-4 w-4" style={{ color: 'var(--sl-accent-soft)' }} />
                <span className="hidden lg:inline">Share</span>
              </span>
            </m.button>
          )}

          <m.button
            type="button"
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.94 }}
            onClick={onToggleSoundMuted}
            aria-pressed={soundMuted}
            aria-label={soundMuted ? 'Unmute site sounds' : 'Mute site sounds'}
            title={soundMuted ? 'Sounds muted — click to unmute' : 'Site sounds on — click to mute'}
            className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border-2 transition sm:h-10 sm:w-10 ${
              soundMuted
                ? 'border-white/[0.1] bg-white/[0.03] text-slate-500 hover:border-white/25 hover:text-slate-200'
                : 'border-white/[0.14] bg-white/[0.05] text-slate-200 hover:border-white/30 hover:bg-white/[0.1]'
            }`}
          >
            {soundMuted ? (
              <VolumeX className="h-4 w-4" />
            ) : (
              <Volume2 className="h-4 w-4" style={{ color: 'var(--sl-accent-soft)' }} />
            )}
          </m.button>

          {profile ? (
            <div className="relative" ref={menuRef}>
              <m.button
                whileHover={{ scale: 1.07 }}
                whileTap={{ scale: 0.94 }}
                onClick={() => setMenuOpen((o) => !o)}
                aria-label={profile.display_name ?? profile.anilist_username ?? 'Account menu'}
                title={profile.display_name ?? profile.anilist_username ?? 'Account'}
                className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-lg border-2 bg-slate-900 shadow-[3px_3px_0px_var(--sl-panel-shadow)] focus:outline-none sm:h-10 sm:w-10"
                style={{ borderColor: 'var(--sl-accent-border)' }}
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
              </m.button>

              {menuOpen && (
                <div className="manga-panel silver-top-hairline absolute right-0 mt-2.5 w-60 rounded-xl p-1.5 backdrop-blur-xl">
                  <div className="border-b border-white/[0.08] px-3 py-2.5">
                    <p className="truncate text-sm font-bold text-white">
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
            <m.button
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.96 }}
              onClick={onOpenAuth}
              aria-label="Sign in"
              title="Sign in"
              className="btn-silver inline-flex h-9 w-9 items-center justify-center rounded-lg text-sm font-extrabold transition lg:kinetic-skew lg:h-auto lg:w-auto lg:px-4 lg:py-2"
            >
              <span className="inline-flex items-center gap-2 lg:kinetic-unskew">
                <LogIn className="h-4 w-4" />
                <span className="hidden lg:inline">Sign in</span>
              </span>
            </m.button>
          )}
        </div>
      </div>

      {/* Sub-bar: list switcher for tier list tabs */}
      {!isWheelTab && (
        <div className="border-t border-white/[0.06] bg-[#080b12]/80">
          <div className="mx-auto flex w-full items-center gap-2 overflow-x-auto px-4 py-1.5 sm:px-8 lg:px-12 xl:px-16">
            <DndContext
              sensors={listSensors}
              collisionDetection={closestCenter}
              onDragEnd={handleListDragEnd}
            >
              <SortableContext
                items={modeLists.map((l) => l.id)}
                strategy={horizontalListSortingStrategy}
              >
                {modeLists.map((l) => (
                  <SortableListChip
                    key={l.id}
                    list={l}
                    isActive={activeList?.id === l.id}
                    isDraggable={modeLists.length > 1}
                    onSelect={onSelectList}
                  />
                ))}
              </SortableContext>
            </DndContext>
            {modeSharedBookmarks.map((bm) => {
              const isActive = activeList?.id === bm.listId;
              return (
                <div
                  key={bm.listId}
                  className={`kinetic-skew group inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border pl-2.5 pr-1 py-1 text-xs font-bold tracking-wide transition ${
                    isActive
                      ? 'accent-chip-active'
                      : 'border-white/[0.08] bg-white/[0.03] text-slate-400 hover:border-white/20 hover:text-slate-100'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectSharedBookmark(bm)}
                    title={`Open saved shared list: ${bm.title}`}
                    className="kinetic-unskew inline-flex cursor-pointer items-center gap-1.5"
                  >
                    <Link2 className="h-3 w-3 shrink-0 opacity-75" style={{ color: 'var(--sl-accent-soft)' }} />
                    <span>{bm.title}</span>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveSharedBookmark(bm.listId);
                    }}
                    title="Remove from saved lists"
                    aria-label={`Remove ${bm.title} from saved lists`}
                    className="kinetic-unskew ml-0.5 inline-flex h-4 w-4 cursor-pointer items-center justify-center rounded text-slate-500 transition hover:bg-white/10 hover:text-white"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              );
            })}
            {activeList &&
              activeList.mode === activeTab &&
              !modeLists.some((l) => l.id === activeList.id) &&
              !modeSharedBookmarks.some((b) => b.listId === activeList.id) && (
                <span className="accent-chip-active kinetic-skew whitespace-nowrap rounded-md border px-3 py-1 text-xs font-bold">
                  <span className="kinetic-unskew inline-block">
                    {activeList.title} {isGuestShareSession ? '(Shared)' : '(Public)'}
                  </span>
                </span>
              )}
            <button
              onClick={() => onCreateList(activeTab)}
              className="kinetic-skew inline-flex shrink-0 items-center whitespace-nowrap rounded-md border border-dashed border-white/20 px-3 py-1 text-xs font-semibold text-slate-400 transition hover:border-white/40 hover:text-slate-100"
            >
              <span className="kinetic-unskew inline-flex items-center gap-1">
                <Plus className="h-3.5 w-3.5" />
                New List
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Glowing accent katana line */}
      <div
        className="h-[2px] w-full transition-all duration-500"
        style={{
          background:
            'linear-gradient(90deg, transparent, var(--sl-hairline-mid) 50%, transparent)',
        }}
      />
    </m.header>

    {/* Fixed Mobile Bottom Tab Bar */}
    <nav
      aria-label="Primary navigation"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-white/[0.12] bg-[#05070c]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden"
    >
      <div className="grid h-16 grid-cols-3 items-stretch px-2 py-1.5">
        {NAV_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onTabChange(tab.id)}
              className={`flex flex-col items-center justify-center gap-1 rounded-xl border text-[11px] font-bold transition ${
                active
                  ? 'accent-tab-active text-white'
                  : 'border-transparent text-slate-400 hover:text-slate-100'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{tab.shortLabel}</span>
            </button>
          );
        })}
      </div>
    </nav>
    </>
  );
}
