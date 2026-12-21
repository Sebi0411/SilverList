import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { m } from 'framer-motion';
import {
  Plus,
  Shuffle,
  Trash2,
  Volume2,
  VolumeX,
  Dices,
  Search,
  Download,
  Check,
  Sparkles,
  Trophy,
  Skull,
  RotateCcw,
  Share2,
  ListPlus,
  X,
  User,
  Loader2,
  ExternalLink,
  Info,
  Layers,
} from 'lucide-react';
import type { AniListAnimeEntry, TierItem, TierList, UserProfile, WheelEntry } from '../types';
import { fetchAniListAnimeList, type AniListSearchResult } from '../lib/storage';
import { generateLocalId, SAMPLE_ANIME_ENTRIES } from '../lib/sampleData';
import { isSupabaseConfigured } from '../lib/supabase';
import {
  getSelectedWheelSoundStyle,
  isSoundMuted,
  playEliminateSound,
  playImportSuccess,
  playShuffleRiff,
  playWheelEntryToggle,
  playWheelTick,
  playWinnerChime,
  setSelectedWheelSoundStyle,
  setSoundMuted,
  subscribeSoundMuted,
  WHEEL_SOUND_OPTIONS,
  type WheelSoundStyle,
} from '../lib/wheelSound';
import { HoloCard } from './HoloCard';
import { CardInspectModal } from './CardInspectModal';
import { AniListSearchInput } from './AniListSearchInput';
import { emitCanvasBurst } from '../lib/canvasFx';

const WHEEL_ENTRIES_KEY = 'silverlist_wheel_entries_v1';
const WHEEL_HISTORY_KEY = 'silverlist_wheel_history_v1';
const PTW_POOL_KEY = 'silverlist_ptw_pool_v1';
const PTW_USER_KEY = 'silverlist_ptw_user_v1';
const WHEEL_PICKS_KEY = 'silverlist_wheel_picks_v1';
const WHEEL_ANIME_MIME = 'application/x-silverlist-anime';

import { parseSharedEntriesFromHash, shuffleArray, SLICE_PALETTE } from '../lib/wheelUtils';

/**
 * Picks `count` colors minimizing duplicates across `existing` (and `reserve`, e.g. eliminated
 * entries) while avoiding matching the immediately preceding slice or wrapping into slice 0.
 */
function pickNextSliceColors(
  existing: Pick<WheelEntry, 'color'>[],
  count: number,
  reserve: Pick<WheelEntry, 'color'>[] = [],
): string[] {
  const counts = new Map<string, number>();
  const reserveCounts = new Map<string, number>();
  for (const c of SLICE_PALETTE) {
    counts.set(c, 0);
    reserveCounts.set(c, 0);
  }
  for (const e of existing) {
    counts.set(e.color, (counts.get(e.color) ?? 0) + 1);
  }
  for (const e of reserve) {
    reserveCounts.set(e.color, (reserveCounts.get(e.color) ?? 0) + 1);
  }

  const firstColor = existing[0]?.color ?? null;
  let prevColor = existing[existing.length - 1]?.color ?? null;
  const picked: string[] = [];

  for (let i = 0; i < count; i++) {
    const isLastOfBatch = i === count - 1;
    const minCount = Math.min(...SLICE_PALETTE.map((c) => counts.get(c) ?? 0));
    let candidates = SLICE_PALETTE.filter((c) => (counts.get(c) ?? 0) === minCount);

    // Prefer colors not currently sitting in eliminated/reserve either
    if (candidates.length > 1) {
      const minReserve = Math.min(...candidates.map((c) => reserveCounts.get(c) ?? 0));
      candidates = candidates.filter((c) => (reserveCounts.get(c) ?? 0) === minReserve);
    }

    // Avoid matching the adjacent previous slice
    if (prevColor && candidates.length > 1) {
      const withoutPrev = candidates.filter((c) => c !== prevColor);
      if (withoutPrev.length > 0) candidates = withoutPrev;
    }

    // Avoid wrapping into the very first slice's color on the last item
    if (isLastOfBatch && firstColor && candidates.length > 1) {
      const withoutFirst = candidates.filter((c) => c !== firstColor);
      if (withoutFirst.length > 0) candidates = withoutFirst;
    }

    const chosen = candidates[0] ?? SLICE_PALETTE[i % SLICE_PALETTE.length];
    picked.push(chosen);
    counts.set(chosen, (counts.get(chosen) ?? 0) + 1);
    prevColor = chosen;
  }

  return picked;
}

const DEFAULT_WHEEL_ENTRIES: WheelEntry[] = [
  { id: 'def-1', label: 'Gintama', color: SLICE_PALETTE[5], weight: 1 },
  { id: 'def-2', label: 'Mob Psycho 100', color: SLICE_PALETTE[0], weight: 1 },
  { id: 'def-3', label: 'Odd Taxi', color: SLICE_PALETTE[3], weight: 1 },
  { id: 'def-4', label: 'Samurai Champloo', color: SLICE_PALETTE[2], weight: 1 },
  { id: 'def-5', label: 'Baccano!', color: SLICE_PALETTE[4], weight: 1 },
  { id: 'def-6', label: 'Redline', color: SLICE_PALETTE[9], weight: 1 },
];

type SpinMode = 'classic' | 'elimination';

interface SliceSegment {
  entry: WheelEntry;
  startDeg: number;
  endDeg: number;
  midDeg: number;
}

interface WheelPageProps {
  profile: UserProfile | null;
  yatoMode: boolean;
  tierLists: TierList[];
  defaultTargetListId?: string | null;
  onAddWinnerToTierLists: (
    listIds: string[],
    anime: { anilist_id: number; title: string; cover_url: string | null; episodes?: number },
  ) => Promise<string[]>;
  onShowToast: (text: string, type?: 'ok' | 'err') => void;
  onOpenLinkAniList: () => void;
}

function readStored<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeWedgePath(
  cx: number,
  cy: number,
  r: number,
  startDeg: number,
  endDeg: number,
): string {
  const start = polarToCartesian(cx, cy, r, endDeg);
  const end = polarToCartesian(cx, cy, r, startDeg);
  const largeArcFlag = endDeg - startDeg <= 180 ? '0' : '1';
  return [
    `M ${cx} ${cy}`,
    `L ${start.x.toFixed(2)} ${start.y.toFixed(2)}`,
    `A ${r} ${r} 0 ${largeArcFlag} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`,
    'Z',
  ].join(' ');
}



export function WheelPage({
  profile,
  yatoMode,
  tierLists,
  defaultTargetListId = null,
  onAddWinnerToTierLists,
  onShowToast,
  onOpenLinkAniList,
}: WheelPageProps) {
  const [initialSharedEntries] = useState<WheelEntry[] | null>(() =>
    parseSharedEntriesFromHash(),
  );
  const [isViewingSharedWheel, setIsViewingSharedWheel] = useState<boolean>(
    () => Boolean(initialSharedEntries && initialSharedEntries.length > 0),
  );
  const [entries, setEntries] = useState<WheelEntry[]>(() => {
    if (initialSharedEntries && initialSharedEntries.length > 0) return initialSharedEntries;
    return readStored<WheelEntry[]>(WHEEL_ENTRIES_KEY, DEFAULT_WHEEL_ENTRIES);
  });

  const handleSaveSharedWheel = () => {
    try {
      localStorage.setItem(WHEEL_ENTRIES_KEY, JSON.stringify(entries));
    } catch {
      // ignore quota errors
    }
    setIsViewingSharedWheel(false);
    window.history.replaceState(null, '', '#/wheel');
    onShowToast('Saved shared wheel as your wheel!');
  };

  const handleDismissSharedWheel = () => {
    setEntries(readStored<WheelEntry[]>(WHEEL_ENTRIES_KEY, DEFAULT_WHEEL_ENTRIES));
    setEliminatedEntries([]);
    setIsViewingSharedWheel(false);
    window.history.replaceState(null, '', '#/wheel');
  };

  const [ptwPool, setPtwPool] = useState<AniListAnimeEntry[]>(() =>
    readStored<AniListAnimeEntry[]>(PTW_POOL_KEY, []),
  );
  const [customPicks, setCustomPicks] = useState<AniListAnimeEntry[]>(() =>
    readStored<AniListAnimeEntry[]>(WHEEL_PICKS_KEY, []),
  );
  const [poolTab, setPoolTab] = useState<'picks' | 'ptw'>('picks');
  const [ptwUsername, setPtwUsername] = useState<string>(
    () => localStorage.getItem(PTW_USER_KEY) || profile?.anilist_username || '',
  );
  const [ptwSearch, setPtwSearch] = useState('');
  const [inspectedCard, setInspectedCard] = useState<{
    anime: AniListAnimeEntry;
    source: 'ptw' | 'picks' | 'wheel';
  } | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importLoading, setImportLoading] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  const [newEntryText, setNewEntryText] = useState('');
  const [bulkMode, setBulkMode] = useState(false);
  const [bulkText, setBulkText] = useState('');

  const [spinMode, setSpinMode] = useState<SpinMode>('classic');
  const [muted, setMuted] = useState<boolean>(() => isSoundMuted());
  const [soundStyle, setSoundStyle] = useState<WheelSoundStyle>(() =>
    getSelectedWheelSoundStyle(),
  );

  useEffect(() => subscribeSoundMuted(setMuted), []);
  const [rotation, setRotation] = useState(0);
  const [isSpinning, setIsSpinning] = useState(false);
  const [spinTension, setSpinTension] = useState(false);
  const [lanternStep, setLanternStep] = useState(0);
  const [pointerTick, setPointerTick] = useState(false);
  const [activePointerEntry, setActivePointerEntry] = useState<WheelEntry | null>(null);

  const [resultModal, setResultModal] = useState<{
    entry: WheelEntry;
    kind: 'winner' | 'eliminated' | 'survivor';
  } | null>(null);
  const [selectedTargetListId, setSelectedTargetListId] = useState<string>(
    () => defaultTargetListId ?? tierLists[0]?.id ?? '',
  );
  const [addingMode, setAddingMode] = useState<'one' | 'all' | null>(null);
  const [addedToListIds, setAddedToListIds] = useState<Set<string>>(() => new Set());
  const [history, setHistory] = useState<{ entry: WheelEntry; kind: 'winner' | 'eliminated' }[]>(
    () => readStored<{ entry: WheelEntry; kind: 'winner' | 'eliminated' }[]>(WHEEL_HISTORY_KEY, []).slice(0, 5),
  );
  const [eliminatedEntries, setEliminatedEntries] = useState<WheelEntry[]>([]);

  // Load shared wheel links arriving while already on the Wheel tab without overwriting localStorage.
  useEffect(() => {
    const onHashChange = () => {
      const shared = parseSharedEntriesFromHash();
      if (shared && shared.length > 0) {
        setEntries(shared);
        setEliminatedEntries([]);
        setIsViewingSharedWheel(true);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);
  const [isDragOverWheel, setIsDragOverWheel] = useState(false);
  const [draggedAlreadyOnWheel, setDraggedAlreadyOnWheel] = useState(false);

  const wheelContainerRef = useRef<HTMLDivElement | null>(null);
  const draggingAnimeRef = useRef<AniListAnimeEntry | null>(null);
  const wheelDropCounterRef = useRef(0);
  const rotationRef = useRef(0);
  const animFrameRef = useRef<number | null>(null);
  const pointerTimerRef = useRef<number | null>(null);
  const mutedRef = useRef(muted);
  const soundStyleRef = useRef<WheelSoundStyle>(soundStyle);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    soundStyleRef.current = soundStyle;
  }, [soundStyle]);

  // Sync prefilled AniList username once profile loads
  const [prevProfileAniList, setPrevProfileAniList] = useState(profile?.anilist_username ?? '');
  if (prevProfileAniList !== (profile?.anilist_username ?? '')) {
    setPrevProfileAniList(profile?.anilist_username ?? '');
    if (!ptwUsername && profile?.anilist_username) {
      setPtwUsername(profile.anilist_username);
    }
  }

  // Keep selected tier-list target valid as lists load or change
  const effectiveTargetListId = useMemo(() => {
    if (tierLists.length === 0) return '';
    if (selectedTargetListId && tierLists.some((l) => l.id === selectedTargetListId)) {
      return selectedTargetListId;
    }
    if (defaultTargetListId && tierLists.some((l) => l.id === defaultTargetListId)) {
      return defaultTargetListId;
    }
    return tierLists[0].id;
  }, [tierLists, selectedTargetListId, defaultTargetListId]);
  const [prevResultKey, setPrevResultKey] = useState<string>('');
  const resultKey = `${resultModal?.entry.id ?? ''}:${resultModal?.kind ?? ''}`;
  if (prevResultKey !== resultKey) {
    setPrevResultKey(resultKey);
    setAddedToListIds(new Set());
    setAddingMode(null);
  }

  const handleAddWinnerToLists = async (listIds: string[], mode: 'one' | 'all') => {
    if (!resultModal?.entry.anilist_id || listIds.length === 0 || addingMode) return;
    const { entry } = resultModal;
    const poolMatch =
      ptwPool.find((a) => a.anilist_id === entry.anilist_id) ??
      customPicks.find((a) => a.anilist_id === entry.anilist_id);

    setAddingMode(mode);
    try {
      const presentOrAdded = await onAddWinnerToTierLists(listIds, {
        anilist_id: entry.anilist_id!,
        title: entry.label,
        cover_url: entry.cover_url ?? null,
        episodes: poolMatch?.total_episodes ?? 0,
      });
      if (presentOrAdded.length > 0) {
        setAddedToListIds((prev) => {
          const next = new Set(prev);
          for (const id of presentOrAdded) next.add(id);
          return next;
        });
      }
    } finally {
      setAddingMode(null);
    }
  };

  // Persist entries & PTW pool to localStorage (never overwrite saved wheel while viewing a shared link)
  useEffect(() => {
    if (isViewingSharedWheel) return;
    try {
      localStorage.setItem(WHEEL_ENTRIES_KEY, JSON.stringify(entries));
    } catch {
      // ignore quota errors
    }
  }, [entries, isViewingSharedWheel]);

  useEffect(() => {
    try {
      localStorage.setItem(PTW_POOL_KEY, JSON.stringify(ptwPool));
    } catch {
      // ignore quota errors
    }
  }, [ptwPool]);

  useEffect(() => {
    try {
      localStorage.setItem(WHEEL_PICKS_KEY, JSON.stringify(customPicks));
    } catch {
      // ignore quota errors
    }
  }, [customPicks]);

  useEffect(() => {
    try {
      localStorage.setItem(WHEEL_HISTORY_KEY, JSON.stringify(history.slice(0, 5)));
    } catch {
      // ignore quota errors
    }
  }, [history]);

  // Cleanup timers on unmount
  useEffect(() => {
    return () => {
      if (animFrameRef.current !== null) cancelAnimationFrame(animFrameRef.current);
      if (pointerTimerRef.current !== null) window.clearTimeout(pointerTimerRef.current);
    };
  }, []);

  // Build angular slice segments respecting entry weights
  const segments = useMemo<SliceSegment[]>(() => {
    if (entries.length === 0) return [];
    const totalWeight = entries.reduce((sum, e) => sum + Math.max(1, e.weight), 0);
    let cursor = 0;
    return entries.map((entry) => {
      const span = (Math.max(1, entry.weight) / totalWeight) * 360;
      const startDeg = cursor;
      const endDeg = cursor + span;
      cursor = endDeg;
      return {
        entry,
        startDeg,
        endDeg,
        midDeg: (startDeg + endDeg) / 2,
      };
    });
  }, [entries]);

  const findSegmentAtRotation = useCallback(
    (rotDeg: number): SliceSegment | null => {
      if (segments.length === 0) return null;
      const pointerLocalDeg = (((-rotDeg) % 360) + 360) % 360;
      return (
        segments.find((s) => pointerLocalDeg >= s.startDeg && pointerLocalDeg < s.endDeg) ??
        segments[segments.length - 1]
      );
    },
    [segments],
  );

  // Keep live pointer readout updated when idle
  useEffect(() => {
    if (!isSpinning) {
      setActivePointerEntry(findSegmentAtRotation(rotationRef.current)?.entry ?? null);
    }
  }, [segments, isSpinning, findSegmentAtRotation]);

  const triggerPointerBounce = () => {
    setPointerTick(true);
    if (pointerTimerRef.current !== null) window.clearTimeout(pointerTimerRef.current);
    pointerTimerRef.current = window.setTimeout(() => setPointerTick(false), 90);
  };

  const handleSpin = useCallback(() => {
    if (isSpinning || segments.length === 0) return;

    if (segments.length === 1) {
      const sole = segments[0].entry;
      if (!mutedRef.current) playWinnerChime();
      setResultModal({ entry: sole, kind: 'winner' });
      return;
    }

    setResultModal(null);
    setIsSpinning(true);

    // Weighted random pick using crypto when available
    const totalWeight = entries.reduce((sum, e) => sum + Math.max(1, e.weight), 0);
    const randBuf = new Uint32Array(1);
    crypto.getRandomValues(randBuf);
    let targetWeight = (randBuf[0] / 0x100000000) * totalWeight;
    let chosenSegment = segments[segments.length - 1];
    for (const seg of segments) {
      targetWeight -= Math.max(1, seg.entry.weight);
      if (targetWeight <= 0) {
        chosenSegment = seg;
        break;
      }
    }

    // Pick a landing angle comfortably inside the chosen slice (with thrilling occasional near-edge stops)
    const span = chosenSegment.endDeg - chosenSegment.startDeg;
    const edgeMargin = Math.min(span * 0.14, 3);
    const offsetRand = Math.random();
    const targetLocalDeg =
      chosenSegment.startDeg + edgeMargin + offsetRand * Math.max(0.5, span - edgeMargin * 2);

    const startRot = rotationRef.current;
    const desiredMod = (((360 - targetLocalDeg) % 360) + 360) % 360;
    const currentMod = ((startRot % 360) + 360) % 360;
    const deltaMod = (((desiredMod - currentMod) % 360) + 360) % 360;
    const extraTurns = 6 + Math.floor(Math.random() * 4); // 6–9 dramatic full rotations
    const finalRot = startRot + extraTurns * 360 + deltaMod;

    const durationMs = 5100 + Math.floor(Math.random() * 700);
    const startTime = performance.now();
    let lastSegmentId = findSegmentAtRotation(startRot)?.entry.id ?? null;

    const step = (now: number) => {
      const t = Math.min(1, (now - startTime) / durationMs);
      // Quintic ease-out for long, nail-biting suspense at the end
      const eased = 1 - Math.pow(1 - t, 4.4);
      const currentRot = startRot + (finalRot - startRot) * eased;
      rotationRef.current = currentRot;
      setRotation(currentRot);

      if (t > 0.62 && t < 1) {
        setSpinTension(true);
      }

      const segNow = findSegmentAtRotation(currentRot);
      if (segNow && segNow.entry.id !== lastSegmentId) {
        lastSegmentId = segNow.entry.id;
        setActivePointerEntry(segNow.entry);
        setLanternStep((s) => (s + 1) % 24);
        triggerPointerBounce();
        if (!mutedRef.current) {
          playWheelTick(soundStyleRef.current, 1 - t);
        }
      }

      if (t < 1) {
        animFrameRef.current = requestAnimationFrame(step);
      } else {
        setIsSpinning(false);
        setSpinTension(false);
        const landed = chosenSegment.entry;
        setActivePointerEntry(landed);

        const rect = wheelContainerRef.current?.getBoundingClientRect();
        const burstX = rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
        const burstY = rect ? rect.top + rect.height / 2 : window.innerHeight / 2;

        if (spinMode === 'elimination' && entries.length > 2) {
          if (!mutedRef.current) playEliminateSound();
          emitCanvasBurst({ x: burstX, y: burstY, color: '#fb7185', variant: 'f-tier' });
          setEntries((prev) => prev.filter((e) => e.id !== landed.id));
          setEliminatedEntries((prev) => [landed, ...prev]);
          setHistory((prev) => [{ entry: landed, kind: 'eliminated' as const }, ...prev].slice(0, 5));
          setResultModal({ entry: landed, kind: 'eliminated' });
        } else if (spinMode === 'elimination' && entries.length === 2) {
          const survivor = entries.find((e) => e.id !== landed.id) ?? landed;
          if (!mutedRef.current) playWinnerChime();
          emitCanvasBurst({ x: burstX, y: burstY, color: survivor.color, variant: 'wheel-win' });
          setEntries([survivor]);
          setEliminatedEntries((prev) => [landed, ...prev]);
          setHistory((prev) =>
            [
              { entry: survivor, kind: 'winner' as const },
              { entry: landed, kind: 'eliminated' as const },
              ...prev,
            ].slice(0, 5),
          );
          setResultModal({ entry: survivor, kind: 'survivor' });
        } else {
          if (!mutedRef.current) playWinnerChime();
          emitCanvasBurst({ x: burstX, y: burstY, color: landed.color, variant: 'wheel-win' });
          setHistory((prev) => [{ entry: landed, kind: 'winner' as const }, ...prev].slice(0, 5));
          setResultModal({ entry: landed, kind: 'winner' });
        }
      }
    };

    animFrameRef.current = requestAnimationFrame(step);
  }, [isSpinning, segments, entries, findSegmentAtRotation, spinMode]);

  // Press Space to spin when not typing in an input/textarea
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || importOpen || resultModal) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') return;
      e.preventDefault();
      handleSpin();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSpin, importOpen, resultModal]);

  const handleAddCustomText = (rawText: string) => {
    const text = rawText.trim();
    if (!text) return;

    // Support pasting multiple lines directly into single input too
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    setEntries((prev) => {
      const colors = pickNextSliceColors(prev, lines.length, eliminatedEntries);
      return [
        ...prev,
        ...lines.map((line, i) => ({
          id: generateLocalId(),
          label: line.slice(0, 120),
          color: colors[i],
          weight: 1,
        })),
      ];
    });
    playWheelEntryToggle(true);
    setNewEntryText('');
  };

  const handleSelectAniListSuggestion = (anime: AniListSearchResult) => {
    if (isSpinning) return;

    const poolEntry: AniListAnimeEntry = {
      anilist_id: anime.anilist_id,
      title: anime.title,
      cover_url: anime.cover_url,
      user_score: 0,
      watch_status: '',
      episodes_watched: 0,
      total_episodes: anime.episodes,
    };

    const inPtw = ptwPool.some((a) => a.anilist_id === anime.anilist_id);
    if (!inPtw) {
      setCustomPicks((prev) =>
        prev.some((a) => a.anilist_id === anime.anilist_id) ? prev : [poolEntry, ...prev],
      );
      setPoolTab('picks');
    }

    if (!isAnimeOnWheel(poolEntry)) {
      playWheelEntryToggle(true);
      setEntries((prev) => {
        const [color] = pickNextSliceColors(prev, 1, eliminatedEntries);
        return [
          ...prev,
          {
            id: generateLocalId(),
            label: anime.title,
            color,
            weight: 1,
            anilist_id: anime.anilist_id,
            cover_url: anime.cover_url,
          },
        ];
      });
      onShowToast(`Added "${anime.title}" to The Wheel`);
    } else {
      onShowToast(`"${anime.title}" is already on The Wheel`);
    }
  };

  const handleApplyBulkAdd = () => {
    const lines = bulkText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) {
      setBulkMode(false);
      return;
    }
    setEntries((prev) => {
      const colors = pickNextSliceColors(prev, lines.length, eliminatedEntries);
      return [
        ...prev,
        ...lines.map((line, i) => ({
          id: generateLocalId(),
          label: line.slice(0, 120),
          color: colors[i],
          weight: 1,
        })),
      ];
    });
    setBulkText('');
    setBulkMode(false);
    playWheelEntryToggle(true);
    onShowToast(`Added ${lines.length} ${lines.length === 1 ? 'entry' : 'entries'} to The Wheel`);
  };

  const handleRemoveEntry = (id: string) => {
    if (isSpinning) return;
    setEntries((prev) => prev.filter((e) => e.id !== id));
  };

  const handleCycleWeight = (id: string) => {
    if (isSpinning) return;
    setEntries((prev) =>
      prev.map((e) => (e.id === id ? { ...e, weight: e.weight >= 3 ? 1 : e.weight + 1 } : e)),
    );
  };

  const handleCycleColor = (id: string) => {
    if (isSpinning) return;
    setEntries((prev) =>
      prev.map((e) => {
        if (e.id !== id) return e;
        const idx = SLICE_PALETTE.indexOf(e.color);
        return { ...e, color: SLICE_PALETTE[(idx + 1) % SLICE_PALETTE.length] };
      }),
    );
  };

  const handleShuffle = () => {
    if (isSpinning || entries.length < 2) return;
    playShuffleRiff();
    setEntries((prev) => shuffleArray(prev));
  };

  const handleClearEntries = () => {
    if (isSpinning) return;
    setEntries([]);
    setEliminatedEntries([]);
  };

  const handleRestoreEliminated = () => {
    if (isSpinning || eliminatedEntries.length === 0) return;
    setEntries((prev) => [...prev, ...eliminatedEntries]);
    setEliminatedEntries([]);
    onShowToast('Restored eliminated entries to The Wheel');
  };

  const handleShareWheel = async () => {
    if (entries.length === 0) {
      onShowToast('Add at least one entry before sharing.', 'err');
      return;
    }
    try {
      const compact = entries.map((e) => ({
        l: e.label,
        ...(e.weight > 1 ? { w: e.weight } : {}),
        ...(e.anilist_id ? { a: e.anilist_id } : {}),
        ...(e.cover_url ? { c: e.cover_url } : {}),
      }));
      const encoded = btoa(unescape(encodeURIComponent(JSON.stringify(compact))));
      const baseUrl = `${window.location.origin}${window.location.pathname}`;
      const shareUrl = `${baseUrl}#/wheel?items=${encodeURIComponent(encoded)}`;
      await navigator.clipboard.writeText(shareUrl);
      onShowToast('Copied shareable Wheel link!');
    } catch {
      onShowToast('Could not copy Wheel link.', 'err');
    }
  };

  // Plan to Watch Pool helpers
  const onWheelAniListIds = useMemo(
    () => new Set(entries.map((e) => e.anilist_id).filter((id): id is number => Boolean(id))),
    [entries],
  );
  const onWheelLabels = useMemo(
    () => new Set(entries.map((e) => e.label.trim().toLowerCase())),
    [entries],
  );

  const isAnimeOnWheel = useCallback(
    (anime: AniListAnimeEntry) =>
      (anime.anilist_id > 0 && onWheelAniListIds.has(anime.anilist_id)) ||
      onWheelLabels.has(anime.title.trim().toLowerCase()),
    [onWheelAniListIds, onWheelLabels],
  );

  const handleRemoveFromPtwPool = (anilistId: number) => {
    setPtwPool((prev) => prev.filter((a) => a.anilist_id !== anilistId));
    if (inspectedCard?.anime.anilist_id === anilistId && inspectedCard.source === 'ptw') {
      setInspectedCard(null);
    }
  };

  const handleRemoveFromCustomPicks = (anilistId: number) => {
    setCustomPicks((prev) => prev.filter((a) => a.anilist_id !== anilistId));
    if (inspectedCard?.anime.anilist_id === anilistId && inspectedCard.source === 'picks') {
      setInspectedCard(null);
    }
  };

  const handleAddRandomFromCustomPicks = (count = 3) => {
    if (isSpinning) return;
    const available = customPicks.filter((a) => !isAnimeOnWheel(a));
    if (available.length === 0) {
      onShowToast('All shows from your AniList Picks are already on The Wheel!', 'err');
      return;
    }
    const shuffled = shuffleArray(available);
    const picked = shuffled.slice(0, count);
    setEntries((prev) => {
      const colors = pickNextSliceColors(prev, picked.length, eliminatedEntries);
      return [
        ...prev,
        ...picked.map((anime, i) => ({
          id: generateLocalId(),
          label: anime.title,
          color: colors[i],
          weight: 1,
          anilist_id: anime.anilist_id,
          cover_url: anime.cover_url,
        })),
      ];
    });
    playShuffleRiff();
    onShowToast(`Tossed ${picked.length} random AniList Picks onto The Wheel!`);
  };

  const handleAddAnimeToWheelOnly = (anime: AniListAnimeEntry) => {
    if (isSpinning) return;
    if (isAnimeOnWheel(anime)) {
      onShowToast(`"${anime.title}" is already on The Wheel`);
      return;
    }
    playWheelEntryToggle(true);
    setEntries((prev) => {
      const [color] = pickNextSliceColors(prev, 1, eliminatedEntries);
      return [
        ...prev,
        {
          id: generateLocalId(),
          label: anime.title,
          color,
          weight: 1,
          anilist_id: anime.anilist_id,
          cover_url: anime.cover_url,
        },
      ];
    });
    onShowToast(`Added "${anime.title}" to The Wheel`);
  };

  const handleAnimeCardDragStart = (
    e: React.DragEvent<HTMLDivElement>,
    anime: AniListAnimeEntry,
  ) => {
    if (isSpinning) {
      e.preventDefault();
      return;
    }
    draggingAnimeRef.current = anime;
    setDraggedAlreadyOnWheel(isAnimeOnWheel(anime));
    try {
      e.dataTransfer.setData(WHEEL_ANIME_MIME, JSON.stringify(anime));
      e.dataTransfer.effectAllowed = 'copy';
    } catch {
      // Fallback relies on draggingAnimeRef
    }
  };

  const handleAnimeCardDragEnd = () => {
    draggingAnimeRef.current = null;
    wheelDropCounterRef.current = 0;
    setIsDragOverWheel(false);
    setDraggedAlreadyOnWheel(false);
  };

  const isWheelAnimeDragEvent = (e: React.DragEvent): boolean =>
    draggingAnimeRef.current !== null || Array.from(e.dataTransfer.types).includes(WHEEL_ANIME_MIME);

  const handleWheelDragEnter = (e: React.DragEvent<HTMLElement>) => {
    if (!isWheelAnimeDragEvent(e) || isSpinning) return;
    e.preventDefault();
    wheelDropCounterRef.current += 1;
    setIsDragOverWheel(true);
  };

  const handleWheelDragOver = (e: React.DragEvent<HTMLElement>) => {
    if (!isWheelAnimeDragEvent(e) || isSpinning) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  };

  const handleWheelDragLeave = (e: React.DragEvent<HTMLElement>) => {
    if (!isWheelAnimeDragEvent(e)) return;
    wheelDropCounterRef.current = Math.max(0, wheelDropCounterRef.current - 1);
    if (wheelDropCounterRef.current === 0) {
      setIsDragOverWheel(false);
    }
  };

  const handleWheelDrop = (e: React.DragEvent<HTMLElement>) => {
    if (!isWheelAnimeDragEvent(e)) return;
    e.preventDefault();
    wheelDropCounterRef.current = 0;
    setIsDragOverWheel(false);
    setDraggedAlreadyOnWheel(false);

    let anime = draggingAnimeRef.current;
    draggingAnimeRef.current = null;
    if (!anime) {
      try {
        const raw = e.dataTransfer.getData(WHEEL_ANIME_MIME);
        if (raw) anime = JSON.parse(raw) as AniListAnimeEntry;
      } catch {
        anime = null;
      }
    }
    if (anime) {
      handleAddAnimeToWheelOnly(anime);
    }
  };

  const handleToggleAnimeOnWheel = (anime: AniListAnimeEntry) => {
    if (isSpinning) return;
    if (isAnimeOnWheel(anime)) {
      playWheelEntryToggle(false);
      setEntries((prev) =>
        prev.filter(
          (e) =>
            !(
              (anime.anilist_id > 0 && e.anilist_id === anime.anilist_id) ||
              e.label.trim().toLowerCase() === anime.title.trim().toLowerCase()
            ),
        ),
      );
    } else {
      playWheelEntryToggle(true);
      setEntries((prev) => {
        const [color] = pickNextSliceColors(prev, 1, eliminatedEntries);
        return [
          ...prev,
          {
            id: generateLocalId(),
            label: anime.title,
            color,
            weight: 1,
            anilist_id: anime.anilist_id,
            cover_url: anime.cover_url,
          },
        ];
      });
    }
  };

  const handleAddRandomFromPool = (count = 3) => {
    if (isSpinning) return;
    const available = ptwPool.filter((a) => !isAnimeOnWheel(a));
    if (available.length === 0) {
      onShowToast('All shows from your Plan to Watch pool are already on The Wheel!', 'err');
      return;
    }
    const shuffled = shuffleArray(available);
    const picked = shuffled.slice(0, count);
    setEntries((prev) => {
      const colors = pickNextSliceColors(prev, picked.length, eliminatedEntries);
      return [
        ...prev,
        ...picked.map((anime, i) => ({
          id: generateLocalId(),
          label: anime.title,
          color: colors[i],
          weight: 1,
          anilist_id: anime.anilist_id,
          cover_url: anime.cover_url,
        })),
      ];
    });
    playShuffleRiff();
    onShowToast(`Tossed ${picked.length} random Plan to Watch shows onto The Wheel!`);
  };

  const handleImportPlanning = async (options: { useMe?: boolean; sample?: boolean }) => {
    setImportLoading(true);
    setImportError(null);
    try {
      let fetched: AniListAnimeEntry[];
      if (options.sample) {
        fetched = SAMPLE_ANIME_ENTRIES;
      } else if (options.useMe) {
        fetched = await fetchAniListAnimeList({ useMe: true, status: 'planning' });
      } else {
        if (!ptwUsername.trim()) {
          setImportError('Enter an AniList username first.');
          setImportLoading(false);
          return;
        }
        fetched = await fetchAniListAnimeList({
          username: ptwUsername.trim(),
          status: 'planning',
        });
        localStorage.setItem(PTW_USER_KEY, ptwUsername.trim());
      }

      if (fetched.length === 0) {
        setImportError('No "Plan to Watch" anime found for that AniList account.');
        return;
      }

      setPtwPool(fetched);
      setImportOpen(false);
      playImportSuccess();
      onShowToast(`Imported ${fetched.length} Plan to Watch shows!`);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Failed to import from AniList.');
    } finally {
      setImportLoading(false);
    }
  };

  const filteredPtwPool = useMemo(() => {
    const q = ptwSearch.trim().toLowerCase();
    if (!q) return ptwPool;
    return ptwPool.filter((a) => a.title.toLowerCase().includes(q));
  }, [ptwPool, ptwSearch]);

  // SVG constants
  const size = 480;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 216;
  const totalSlices = segments.length;
  const sliceFontSize = totalSlices <= 6 ? 15 : totalSlices <= 12 ? 12.5 : totalSlices <= 18 ? 10.5 : 9;
  const maxChars = totalSlices <= 6 ? 20 : totalSlices <= 12 ? 18 : 15;

  return (
    <div className="space-y-3">
      {/* Page Title Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2
          style={{ fontFamily: 'var(--font-display)' }}
          className="text-2xl font-extrabold tracking-tight text-slate-100 sm:text-[28px]"
        >
          The Wheel
          <span className="ml-0.5 font-sans text-xl font-bold text-slate-300 sm:text-2xl">
            ™
          </span>
        </h2>

        <div className="flex flex-wrap items-center gap-2">
          {/* Classic vs Elimination Mode */}
          <div className="flex items-center gap-1 rounded-xl border border-white/[0.08] bg-[#0c1018]/90 p-1">
            <button
              type="button"
              disabled={isSpinning}
              onClick={() => setSpinMode('classic')}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                spinMode === 'classic'
                  ? 'accent-tab-active'
                  : 'border-transparent text-slate-400 hover:text-slate-100'
              }`}
            >
              <Trophy className="h-3.5 w-3.5" />
              Classic
            </button>
            <button
              type="button"
              disabled={isSpinning}
              onClick={() => setSpinMode('elimination')}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                spinMode === 'elimination'
                  ? 'border-rose-400/40 bg-rose-500/15 text-rose-100 shadow-[0_0_16px_-6px_rgba(244,63,94,0.55)]'
                  : 'border-transparent text-slate-400 hover:text-slate-100'
              }`}
              title="Eliminate each landed pick until only one survivor remains!"
            >
              <Skull className="h-3.5 w-3.5" />
              Elimination
            </button>
          </div>

          {/* Sound Toggle + Tick Style Picker */}
          <div className="flex items-center rounded-xl border border-white/[0.1] bg-[#0c1018]/90 p-0.5">
            <button
              type="button"
              onClick={() => setSoundMuted(!muted)}
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-200 transition hover:bg-white/[0.08]"
              title={muted ? 'Unmute sounds' : 'Mute sounds'}
            >
              {muted ? (
                <VolumeX className="h-4 w-4 text-slate-400" />
              ) : (
                <Volume2 className="h-4 w-4" style={{ color: 'var(--sl-accent-soft)' }} />
              )}
              <span className="hidden sm:inline">{muted ? 'Muted' : 'Sound'}</span>
            </button>
            {!muted && (
              <select
                aria-label="Wheel tick sound style"
                value={soundStyle}
                onChange={(e) => {
                  const next = e.target.value as WheelSoundStyle;
                  setSoundStyle(next);
                  setSelectedWheelSoundStyle(next);
                  playWheelTick(next, 0.55);
                }}
                className="cursor-pointer rounded-lg border-l border-white/[0.08] bg-transparent py-1.5 pr-2 pl-2 text-xs font-medium text-slate-300 outline-none hover:text-white"
              >
                {WHEEL_SOUND_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id} className="bg-[#0b0e16] text-slate-100">
                    {opt.label}
                  </option>
                ))}
              </select>
            )}
          </div>

          <button
            type="button"
            onClick={handleShareWheel}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.1] bg-white/[0.04] px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:border-white/25 hover:bg-white/[0.08]"
          >
            <Share2 className="h-3.5 w-3.5" style={{ color: 'var(--sl-accent-soft)' }} />
            Copy Wheel Link
          </button>
        </div>
      </div>

      {isViewingSharedWheel && (
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-[#0a0f1a]/95 px-4 py-2.5 shadow-[4px_4px_0px_rgba(0,0,0,0.65)]"
          style={{ borderColor: 'var(--sl-accent-border)' }}
        >
          <div className="flex items-center gap-2.5 text-sm">
            <Share2 className="h-4 w-4 shrink-0" style={{ color: 'var(--sl-accent-soft)' }} />
            <span className="font-semibold text-slate-100">
              Viewing a shared wheel
            </span>
            <span className="hidden text-xs text-slate-400 sm:inline">
              Your saved wheel is untouched.
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              disabled={isSpinning}
              onClick={handleSaveSharedWheel}
              className="btn-silver inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-extrabold transition disabled:opacity-50"
            >
              <Check className="h-3.5 w-3.5" />
              Save as my wheel
            </button>
            <button
              type="button"
              disabled={isSpinning}
              onClick={handleDismissSharedWheel}
              className="rounded-lg border border-white/15 bg-white/[0.05] px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-white/30 hover:bg-white/[0.1] disabled:opacity-50"
            >
              Back to my wheel
            </button>
          </div>
        </div>
      )}

      {/* Main 3-Column Hub: Left Entries | Center Wheel Stage | Right Plan to Watch Pool */}
      <div className="flex flex-col gap-5 xl:flex-row xl:items-start">
        {/* LEFT PANEL: Custom Plain-Text Entries & Spin History */}
        <section className="manga-panel silver-top-hairline order-2 flex flex-col overflow-hidden rounded-xl p-3.5 xl:order-1 xl:sticky xl:top-[76px] xl:max-h-[calc(100vh-96px)] xl:w-[310px] xl:shrink-0 2xl:w-[340px]">
          <div className="mb-2.5 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <h3
                className="text-xs font-bold uppercase tracking-[0.12em] text-slate-300"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Suggestions
              </h3>
              <span
                className="rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-semibold"
                style={{
                  borderColor: 'var(--sl-accent-border)',
                  backgroundColor: 'var(--sl-accent-bg)',
                  color: 'var(--sl-accent-soft)',
                }}
                title={`${entries.length} ${entries.length === 1 ? 'slice' : 'slices'} on The Wheel`}
              >
                {entries.length}
              </span>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setBulkMode((b) => !b)}
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition ${
                  bulkMode
                    ? 'accent-chip-active border'
                    : 'text-slate-400 hover:bg-white/[0.06] hover:text-slate-100'
                }`}
                title="Paste multiple suggestions at once (one per line)"
              >
                <ListPlus className="h-3.5 w-3.5" />
                Bulk
              </button>
              <button
                type="button"
                disabled={isSpinning || entries.length < 2}
                onClick={handleShuffle}
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/[0.06] hover:text-white disabled:opacity-30"
                title="Shuffle slices"
              >
                <Shuffle className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={isSpinning || entries.length === 0}
                onClick={handleClearEntries}
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-500/15 hover:text-rose-400 disabled:opacity-30"
                title="Clear all slices"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Quick Add Input or Bulk Paste Box */}
          {bulkMode ? (
            <div className="mb-3 space-y-2">
              <textarea
                rows={4}
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                placeholder={'Paste suggestions (one per line)...\nCowboy Bebop\nPing Pong the Animation\nMovie Night'}
                className="w-full resize-none rounded-xl border border-white/[0.1] bg-[#06080d] p-2.5 text-xs text-slate-100 placeholder:text-slate-500 outline-none focus:border-sky-300/45"
              />
              <div className="flex justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => setBulkMode(false)}
                  className="rounded-lg px-2.5 py-1 text-xs text-slate-400 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleApplyBulkAdd}
                  className="btn-silver rounded-lg px-3 py-1 text-xs font-semibold"
                >
                  Add All
                </button>
              </div>
            </div>
          ) : (
            <AniListSearchInput
              value={newEntryText}
              onChange={setNewEntryText}
              onSelectAnime={handleSelectAniListSuggestion}
              onSubmitCustomText={handleAddCustomText}
              isAlreadyAdded={(id) => onWheelAniListIds.has(id)}
              addedBadgeLabel="On Wheel"
              placeholder="Search AniList or add text..."
              disabled={isSpinning}
              className="mb-3"
            />
          )}

          {/* Active Entries List */}
          <div className="flex-1 space-y-1.5 overflow-y-auto overscroll-y-contain pr-0.5">
            {entries.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/10 bg-white/[0.02] px-3 py-6 text-center text-xs text-slate-500">
                Type custom suggestions above or click anime in your{' '}
                <span className="text-slate-300">Plan to Watch</span> pool on the right!
              </div>
            ) : (
              entries.map((entry) => {
                const isUnderPointer = activePointerEntry?.id === entry.id;
                return (
                  <div
                    key={entry.id}
                    className={`group flex items-center gap-2 rounded-xl border px-2.5 py-1.5 transition ${
                      isUnderPointer && isSpinning
                        ? 'border-white/30 bg-white/[0.09]'
                        : 'border-white/[0.06] bg-white/[0.025] hover:border-white/15 hover:bg-white/[0.05]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleCycleColor(entry.id)}
                      disabled={isSpinning}
                      className="h-3.5 w-3.5 shrink-0 rounded-full ring-1 ring-white/25 transition hover:scale-125"
                      style={{ backgroundColor: entry.color }}
                      title="Click to change slice color"
                    />
                    {entry.cover_url && (
                      <button
                        type="button"
                        onClick={() => {
                          if (!entry.anilist_id) return;
                          const fromPtw = ptwPool.find((a) => a.anilist_id === entry.anilist_id);
                          const fromPicks = customPicks.find(
                            (a) => a.anilist_id === entry.anilist_id,
                          );
                          setInspectedCard({
                            anime: fromPtw ??
                              fromPicks ?? {
                                anilist_id: entry.anilist_id,
                                title: entry.label,
                                cover_url: entry.cover_url ?? null,
                                user_score: 0,
                                watch_status: '',
                                episodes_watched: 0,
                                total_episodes: 0,
                              },
                            source: fromPtw ? 'ptw' : fromPicks ? 'picks' : 'wheel',
                          });
                        }}
                        disabled={!entry.anilist_id}
                        className="shrink-0 overflow-hidden rounded ring-1 ring-white/10 transition hover:ring-white/40 disabled:cursor-default"
                        title={entry.anilist_id ? `Inspect ${entry.label}` : undefined}
                      >
                        <img src={entry.cover_url} alt="" className="h-7 w-5 object-cover" />
                      </button>
                    )}
                    <span className="min-w-0 flex-1 truncate text-xs font-medium text-slate-100">
                      {entry.label}
                    </span>
                    {entry.anilist_id && (
                      <button
                        type="button"
                        onClick={() => {
                          const fromPtw = ptwPool.find((a) => a.anilist_id === entry.anilist_id);
                          const fromPicks = customPicks.find(
                            (a) => a.anilist_id === entry.anilist_id,
                          );
                          setInspectedCard({
                            anime: fromPtw ??
                              fromPicks ?? {
                                anilist_id: entry.anilist_id!,
                                title: entry.label,
                                cover_url: entry.cover_url ?? null,
                                user_score: 0,
                                watch_status: '',
                                episodes_watched: 0,
                                total_episodes: 0,
                              },
                            source: fromPtw ? 'ptw' : fromPicks ? 'picks' : 'wheel',
                          });
                        }}
                        className="hidden shrink-0 rounded-md p-1 text-slate-400 transition hover:bg-white/[0.08] hover:text-white group-hover:inline-flex"
                        title="Anime details"
                        aria-label={`Inspect ${entry.label}`}
                      >
                        <Info className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isSpinning}
                      onClick={() => handleCycleWeight(entry.id)}
                      className={`shrink-0 rounded-md px-1.5 py-0.5 font-mono text-[10px] font-bold transition ${
                        entry.weight > 1
                          ? 'accent-chip-active border'
                          : 'text-slate-500 hover:bg-white/[0.08] hover:text-slate-200'
                      }`}
                      title="Click to adjust slice weight (1x / 2x / 3x)"
                    >
                      {entry.weight}×
                    </button>
                    <button
                      type="button"
                      disabled={isSpinning}
                      onClick={() => handleRemoveEntry(entry.id)}
                      className="shrink-0 rounded-md p-1 text-slate-500 transition hover:bg-rose-500/15 hover:text-rose-400 disabled:opacity-30"
                      title="Remove slice"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>

          {/* Eliminated / Restore Footer */}
          {eliminatedEntries.length > 0 && (
            <div className="mt-3 border-t border-white/[0.07] pt-2.5">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-rose-300/90">
                  Eliminated ({eliminatedEntries.length})
                </span>
                <button
                  type="button"
                  disabled={isSpinning}
                  onClick={handleRestoreEliminated}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-300 transition hover:text-white"
                >
                  <RotateCcw className="h-3 w-3" />
                  Restore All
                </button>
              </div>
              <div className="flex max-h-20 flex-wrap gap-1 overflow-y-auto">
                {eliminatedEntries.map((el) => (
                  <span
                    key={el.id}
                    className="max-w-[140px] truncate rounded-md border border-rose-500/20 bg-rose-500/10 px-2 py-0.5 text-[11px] text-rose-200/75 line-through"
                  >
                    {el.label}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Recent Winners Strip */}
          {history.length > 0 && eliminatedEntries.length === 0 && (
            <div className="mt-3 border-t border-white/[0.07] pt-2.5">
              <p className="mb-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Recent Spins
              </p>
              <div className="flex flex-wrap gap-1">
                {history.slice(0, 5).map((h, i) => (
                  <span
                    key={`${h.entry.id}-${i}`}
                    className="max-w-[140px] truncate rounded-md border border-white/[0.07] bg-white/[0.03] px-2 py-0.5 text-[11px] text-slate-300"
                  >
                    {h.entry.label}
                  </span>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* CENTER STAGE: THE WHEEL — Kabukichō Fukubiki Arena */}
        <section
          onDragEnter={handleWheelDragEnter}
          onDragOver={handleWheelDragOver}
          onDragLeave={handleWheelDragLeave}
          onDrop={handleWheelDrop}
          className={`manga-panel silver-top-hairline relative order-1 flex min-w-0 flex-1 flex-col items-center justify-center overflow-hidden rounded-xl px-4 py-6 transition-[box-shadow,border-color] duration-150 xl:order-2 ${
            isDragOverWheel ? 'ring-2' : ''
          }`}
          style={
            isDragOverWheel
              ? {
                  borderColor: draggedAlreadyOnWheel
                    ? 'rgba(148, 163, 184, 0.55)'
                    : 'var(--sl-accent)',
                  boxShadow: draggedAlreadyOnWheel
                    ? 'inset 0 0 0 2px rgba(148,163,184,0.35)'
                    : 'inset 0 0 0 2px var(--sl-accent-border), 0 0 36px -8px var(--sl-accent-glow)',
                }
              : undefined
          }
        >
          {isDragOverWheel && (
            <div className="pointer-events-none absolute inset-3 z-40 flex items-center justify-center rounded-xl border-2 border-dashed bg-[#05070c]/55 backdrop-blur-[2px]"
              style={{
                borderColor: draggedAlreadyOnWheel
                  ? 'rgba(148, 163, 184, 0.55)'
                  : 'var(--sl-accent)',
              }}
            >
              <div
                className="inline-flex items-center gap-2 rounded-full border px-5 py-2.5 text-sm font-extrabold shadow-2xl"
                style={
                  draggedAlreadyOnWheel
                    ? {
                        borderColor: 'rgba(148, 163, 184, 0.45)',
                        backgroundColor: 'rgba(15, 23, 42, 0.94)',
                        color: '#cbd5e1',
                      }
                    : {
                        borderColor: 'var(--sl-accent-border)',
                        backgroundColor: 'rgba(9, 13, 22, 0.94)',
                        color: 'var(--sl-accent-soft)',
                        boxShadow: '0 0 24px -4px var(--sl-accent-glow)',
                      }
                }
              >
                {draggedAlreadyOnWheel ? (
                  <>
                    <Check className="h-4 w-4" />
                    Already on The Wheel (odds unchanged)
                  </>
                ) : (
                  <>
                    <Plus className="h-4 w-4" />
                    Drop to add to The Wheel™
                  </>
                )}
              </div>
            </div>
          )}
          {/* Tension vignette tightening during final deceleration */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 transition-opacity duration-500"
            style={{
              opacity: spinTension ? 1 : 0,
              background:
                'radial-gradient(circle at center, transparent 38%, rgba(0,0,0,0.68) 100%)',
            }}
          />

          {/* Live Ticker Readout above the pointer */}
          <div className="relative z-10 mb-4 flex h-10 items-center justify-center">
            {activePointerEntry ? (
              <div
                className="kinetic-skew inline-flex max-w-sm items-center rounded-lg border-2 px-5 py-1.5 text-sm font-extrabold text-white shadow-lg transition-colors duration-150"
                style={{
                  borderColor: isSpinning ? activePointerEntry.color : 'rgba(255,255,255,0.16)',
                  backgroundColor: isSpinning
                    ? `color-mix(in srgb, ${activePointerEntry.color} 26%, #070a12)`
                    : 'rgba(255,255,255,0.05)',
                  boxShadow: isSpinning
                    ? `3px 3px 0px ${activePointerEntry.color}`
                    : '3px 3px 0px rgba(0,0,0,0.6)',
                }}
              >
                <span className="kinetic-unskew inline-flex max-w-full items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: activePointerEntry.color }}
                  />
                  <span className="truncate">{activePointerEntry.label}</span>
                </span>
              </div>
            ) : (
              <span className="text-xs text-slate-500">Add entries to spin The Wheel™</span>
            )}
          </div>

          {/* Interactive SVG Wheel Container */}
          <div
            ref={wheelContainerRef}
            className="relative z-10 flex w-full max-w-[470px] items-center justify-center"
          >
            {/* Ambient halo behind wheel */}
            <div
              className="pointer-events-none absolute inset-6 rounded-full opacity-60 blur-3xl transition-colors duration-700"
              style={{
                background:
                  'radial-gradient(circle, var(--sl-accent-glow) 0%, transparent 70%)',
              }}
            />

            {/* Top Mechanical Flapper Pointer (12 o'clock) */}
            <div
              className="pointer-events-none absolute -top-2.5 left-1/2 z-30 -translate-x-1/2 origin-top transition-transform duration-75"
              style={{
                transform: `translateX(-50%) rotate(${pointerTick ? '-22deg' : '0deg'})`,
              }}
            >
              <svg width="38" height="46" viewBox="0 0 38 46" fill="none">
                <path
                  d="M19 44 L4 11 C2.5 7 5.5 2 10 2 L28 2 C32.5 2 35.5 7 34 11 Z"
                  fill={yatoMode ? '#ef4444' : '#f1f5f9'}
                  stroke="#05070c"
                  strokeWidth="2.5"
                />
                <circle cx="19" cy="12" r="4" fill="#05070c" />
              </svg>
            </div>

            {/* SVG Wheel */}
            <svg
              viewBox={`0 0 ${size} ${size}`}
              className="relative z-10 h-auto w-full select-none drop-shadow-[0_24px_50px_rgba(0,0,0,0.9)]"
            >
              <defs>
                <radialGradient id="wheel-bezel-grad" cx="50%" cy="30%" r="70%">
                  <stop offset="0%" stopColor="#334155" />
                  <stop offset="55%" stopColor="#0f172a" />
                  <stop offset="100%" stopColor="#020617" />
                </radialGradient>
                <radialGradient id="wheel-sheen" cx="35%" cy="25%" r="70%">
                  <stop offset="0%" stopColor="rgba(255,255,255,0.16)" />
                  <stop offset="55%" stopColor="rgba(255,255,255,0.0)" />
                  <stop offset="100%" stopColor="rgba(0,0,0,0.3)" />
                </radialGradient>
              </defs>

              {/* Outer Metallic Obsidian Bezel */}
              <circle
                cx={cx}
                cy={cy}
                r={radius + 18}
                fill="url(#wheel-bezel-grad)"
                stroke="var(--sl-accent-border)"
                strokeWidth="2.5"
              />

              {/* 24 Animated Kabukichō Festival Rim Lantern Bulbs */}
              {Array.from({ length: 24 }, (_, idx) => {
                const pos = polarToCartesian(cx, cy, radius + 10.5, (idx * 360) / 24);
                const lit = isSpinning
                  ? (idx + lanternStep) % 3 === 0
                  : idx % 2 === 0;
                return (
                  <circle
                    key={idx}
                    cx={pos.x}
                    cy={pos.y}
                    r={lit ? 3.1 : 2.1}
                    fill={
                      lit
                        ? yatoMode
                          ? '#fca5a5'
                          : '#bae6fd'
                        : 'rgba(148, 163, 184, 0.28)'
                    }
                  />
                );
              })}

              <circle
                cx={cx}
                cy={cy}
                r={radius + 4}
                fill="none"
                stroke="rgba(255,255,255,0.12)"
                strokeWidth="1.5"
              />

              {/* Rotating Wheel Group */}
              <g
                style={{
                  transform: `rotate(${rotation}deg)`,
                  transformOrigin: `${cx}px ${cy}px`,
                }}
              >
                {segments.length === 0 ? (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={radius}
                    fill="#111622"
                    stroke="rgba(255,255,255,0.08)"
                    strokeWidth="2"
                  />
                ) : segments.length === 1 ? (
                  <g>
                    <circle cx={cx} cy={cy} r={radius} fill={segments[0].entry.color} />
                    <text
                      x={cx}
                      y={cy - radius * 0.45}
                      textAnchor="middle"
                      fill="#ffffff"
                      fontSize="18"
                      fontWeight="800"
                      style={{
                        fontFamily: 'var(--font-display)',
                        textShadow: '0 2px 6px rgba(0,0,0,0.75)',
                      }}
                    >
                      {segments[0].entry.label.slice(0, 22)}
                    </text>
                  </g>
                ) : (
                  segments.map((seg) => {
                    const label =
                      seg.entry.label.length > maxChars
                        ? `${seg.entry.label.slice(0, maxChars - 1)}…`
                        : seg.entry.label;
                    const pegPos = polarToCartesian(cx, cy, radius - 5, seg.startDeg);
                    // midDeg is 0° at 12 o'clock clockwise; slices in (180°, 360°) sit on the left half
                    // and would render upside down without rotating an extra 180°.
                    const isLeftHalf = seg.midDeg > 180 && seg.midDeg < 360;
                    const textAngle = isLeftHalf ? seg.midDeg - 90 + 180 : seg.midDeg - 90;
                    return (
                      <g key={seg.entry.id}>
                        <path
                          d={describeWedgePath(cx, cy, radius, seg.startDeg, seg.endDeg)}
                          fill={seg.entry.color}
                          stroke="rgba(6, 8, 13, 0.72)"
                          strokeWidth="2"
                        />
                        <text
                          x={isLeftHalf ? cx - radius * 0.88 : cx + radius * 0.88}
                          y={cy}
                          fill="#f8fafc"
                          fontSize={sliceFontSize}
                          fontWeight="700"
                          textAnchor={isLeftHalf ? 'start' : 'end'}
                          dominantBaseline="central"
                          transform={`rotate(${textAngle}, ${cx}, ${cy})`}
                          style={{
                            fontFamily: 'var(--font-display)',
                            textShadow: '0 1px 4px rgba(0,0,0,0.85)',
                          }}
                        >
                          {label}
                        </text>
                        {/* Rim Peg */}
                        <circle
                          cx={pegPos.x}
                          cy={pegPos.y}
                          r="3.2"
                          fill="#f8fafc"
                          stroke="#06080d"
                          strokeWidth="1.2"
                        />
                      </g>
                    );
                  })
                )}

                {/* Subtle glass shading over slices */}
                <circle
                  cx={cx}
                  cy={cy}
                  r={radius}
                  fill="url(#wheel-sheen)"
                  pointerEvents="none"
                />
              </g>
            </svg>

            {/* Clickable Center Hub Button */}
            <button
              type="button"
              onClick={handleSpin}
              disabled={isSpinning || entries.length === 0}
              className="absolute top-1/2 left-1/2 z-20 flex h-[76px] w-[76px] -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center rounded-full border-2 bg-[#090c14] shadow-[0_0_30px_rgba(0,0,0,0.9)] transition hover:scale-105 active:scale-95 disabled:cursor-not-allowed disabled:opacity-60"
              style={{
                borderColor: 'var(--sl-accent)',
                boxShadow: '0 0 26px -4px var(--sl-accent-glow), inset 0 1px 0 rgba(255,255,255,0.22)',
              }}
              title="Spin The Wheel (Space)"
            >
              <span
                style={{ fontFamily: 'var(--font-brush-jp)', color: 'var(--sl-accent-soft)' }}
                className="text-2xl leading-none font-bold"
              >
                {yatoMode ? '夜' : '銀'}
              </span>
              <span className="mt-0.5 font-mono text-[9px] font-bold tracking-[0.2em] text-slate-300">
                SPIN
              </span>
            </button>
          </div>

          {/* Primary Spin CTA & Shortcut Hint */}
          <div className="mt-5 flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={handleSpin}
              disabled={isSpinning || entries.length === 0}
              className="btn-silver inline-flex items-center gap-2.5 rounded-xl px-8 py-3 text-base font-extrabold tracking-tight transition hover:-translate-y-0.5 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:translate-y-0"
              style={{
                fontFamily: 'var(--font-display)',
                boxShadow:
                  isSpinning || entries.length === 0
                    ? undefined
                    : '0 0 28px -4px rgba(var(--sl-accent-rgb), 0.7), 3px 3px 0px var(--sl-panel-shadow), inset 0 1px 0 #ffffff',
              }}
            >
              <Sparkles className={`h-4 w-4 ${isSpinning ? 'animate-spin' : ''}`} />
              {isSpinning
                ? 'Spinning The Wheel...'
                : spinMode === 'elimination'
                  ? 'Spin to Eliminate'
                  : 'Spin The Wheel'}
            </button>
            <p className="font-mono text-[11px] text-slate-500">
              <span className="hidden [@media(hover:hover)_and_(pointer:fine)]:inline">
                Press <kbd className="rounded border border-white/15 bg-white/[0.05] px-1.5 py-0.5 text-slate-300">Space</kbd> or click the center seal
              </span>
              <span className="[@media(hover:hover)_and_(pointer:fine)]:hidden">
                Tap the seal to spin
              </span>
            </p>
          </div>
        </section>

        {/* RIGHT SIDEBAR: Plan to Watch Pool & AniList Picks (Manga Panel Sticky Sidebar) */}
        <aside className="manga-panel silver-top-hairline order-3 flex flex-col overflow-hidden rounded-xl p-2.5 xl:sticky xl:top-[76px] xl:max-h-[calc(100vh-96px)] xl:w-[418px] xl:shrink-0">
          {/* Segmented Pool Switcher */}
          <div className="mb-2 flex shrink-0 items-center justify-between gap-2 border-b border-white/[0.06] px-1 pb-2">
            <div className="flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#06080d] p-0.5">
              <button
                type="button"
                onClick={() => setPoolTab('picks')}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-bold tracking-wide transition ${
                  poolTab === 'picks'
                    ? 'accent-chip-active border'
                    : 'border border-transparent text-slate-400 hover:text-slate-100'
                }`}
              >
                <span style={{ fontFamily: 'var(--font-display)' }}>AniList Picks</span>
                <span className="font-mono text-[10px] opacity-85">{customPicks.length}</span>
              </button>
              <button
                type="button"
                onClick={() => setPoolTab('ptw')}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-bold tracking-wide transition ${
                  poolTab === 'ptw'
                    ? 'accent-chip-active border'
                    : 'border border-transparent text-slate-400 hover:text-slate-100'
                }`}
              >
                <span style={{ fontFamily: 'var(--font-display)' }}>Plan to Watch</span>
                <span className="font-mono text-[10px] opacity-85">{ptwPool.length}</span>
              </button>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {poolTab === 'ptw' ? (
                <>
                  {ptwPool.length > 0 && (
                    <button
                      type="button"
                      disabled={isSpinning}
                      onClick={() => handleAddRandomFromPool(3)}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-[11px] font-semibold text-slate-200 transition hover:border-white/25 hover:bg-white/[0.09] disabled:opacity-40"
                      title="Add 3 random Plan to Watch shows to The Wheel"
                    >
                      <Dices className="h-3 w-3" style={{ color: 'var(--sl-accent-soft)' }} />
                      +3
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setImportOpen(true)}
                    className="btn-silver inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition"
                  >
                    <Download className="h-3 w-3" />
                    Import
                  </button>
                </>
              ) : (
                customPicks.length > 0 && (
                  <button
                    type="button"
                    disabled={isSpinning}
                    onClick={() => handleAddRandomFromCustomPicks(3)}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-[11px] font-semibold text-slate-200 transition hover:border-white/25 hover:bg-white/[0.09] disabled:opacity-40"
                    title="Add 3 random AniList Picks to The Wheel"
                  >
                    <Dices className="h-3 w-3" style={{ color: 'var(--sl-accent-soft)' }} />
                    +3
                  </button>
                )
              )}
            </div>
          </div>

          {poolTab === 'ptw' ? (
            <>
              {ptwPool.length > 0 && (
                <div className="relative mb-2 shrink-0 px-1">
                  <Search className="pointer-events-none absolute top-1/2 left-3.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                  <input
                    type="text"
                    value={ptwSearch}
                    onChange={(e) => setPtwSearch(e.target.value)}
                    placeholder="Filter Plan to Watch..."
                    className="w-full rounded-xl border border-white/[0.08] bg-[#06080d] py-1.5 pr-3 pl-8 text-xs text-slate-100 placeholder:text-slate-500 outline-none focus:border-white/25"
                  />
                </div>
              )}

              <div className="flex-1 overflow-y-auto overscroll-y-contain">
                {ptwPool.length === 0 ? (
                  <div className="flex flex-col items-center justify-center px-4 py-14 text-center">
                    <p className="text-sm font-semibold text-slate-200">
                      No Plan to Watch shows loaded
                    </p>
                    <p className="mt-1 max-w-[260px] text-xs text-slate-400">
                      Import your AniList <span className="text-slate-200">Planning</span> list here, or switch to{' '}
                      <button
                        type="button"
                        onClick={() => setPoolTab('picks')}
                        className="font-semibold underline-offset-2 hover:underline"
                        style={{ color: 'var(--sl-accent-soft)' }}
                      >
                        AniList Picks
                      </button>{' '}
                      to search and add shows directly.
                    </p>
                    <button
                      type="button"
                      onClick={() => setImportOpen(true)}
                      className="btn-silver mt-4 inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Import Plan to Watch
                    </button>
                  </div>
                ) : filteredPtwPool.length === 0 ? (
                  <p className="py-10 text-center text-xs text-slate-500">
                    No Plan to Watch anime match &ldquo;{ptwSearch}&rdquo;.
                  </p>
                ) : (
                  <div className="grid grid-cols-[repeat(auto-fill,minmax(84px,1fr))] gap-2 p-2 sm:grid-cols-[repeat(auto-fill,minmax(108px,1fr))] sm:gap-2.5 sm:p-2.5">
                    {filteredPtwPool.map((anime) => {
                      const active = isAnimeOnWheel(anime);
                      return (
                        <div
                          key={anime.anilist_id}
                          role="button"
                          tabIndex={0}
                          draggable={!isSpinning}
                          onDragStart={(e) => handleAnimeCardDragStart(e, anime)}
                          onDragEnd={handleAnimeCardDragEnd}
                          aria-disabled={isSpinning}
                          onClick={() => handleToggleAnimeOnWheel(anime)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              handleToggleAnimeOnWheel(anime);
                            }
                          }}
                          className={`group anime-card-frame relative aspect-[112/154] w-full cursor-pointer overflow-hidden rounded-xl border-2 bg-[#111520] text-left focus:outline-none ${
                            active ? 'ring-2' : 'border-white/[0.14]'
                          } ${isSpinning ? 'pointer-events-none opacity-60' : ''}`}
                          style={
                            {
                              '--card-glow': 'var(--sl-accent-soft)',
                              ...(active
                                ? {
                                    borderColor: 'var(--sl-accent)',
                                    boxShadow: '0 0 18px -4px var(--sl-accent-glow)',
                                  }
                                : {}),
                            } as React.CSSProperties
                          }
                          title={
                            active
                              ? `Remove "${anime.title}" from The Wheel™`
                              : `Click or drag onto The Wheel™ to add "${anime.title}"`
                          }
                        >
                          {anime.cover_url ? (
                            <img
                              src={anime.cover_url}
                              alt={anime.title}
                              draggable={false}
                              loading="lazy"
                              decoding="async"
                              className={`h-full w-full object-cover select-none transition ${
                                active ? 'brightness-90' : ''
                              }`}
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center bg-slate-800 p-1.5 text-center text-[11px] text-slate-300">
                              {anime.title}
                            </div>
                          )}

                          {active && (
                            <div
                              className="absolute top-1.5 left-1.5 z-10 flex items-center gap-0.5 rounded-md px-1.5 py-0.5 font-mono text-[9px] font-bold text-zinc-950 shadow"
                              style={{ backgroundColor: 'var(--sl-accent-soft)' }}
                            >
                              <Check className="h-2.5 w-2.5 stroke-[3]" />
                              ON
                            </div>
                          )}

                          <div className="absolute top-1.5 right-1.5 z-20 hidden items-center gap-1 group-hover:flex">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setInspectedCard({ anime, source: 'ptw' });
                              }}
                              className="rounded-full border border-white/20 bg-[#05070c]/92 p-1 text-slate-200 transition-colors hover:border-sky-300/60 hover:bg-sky-500/30 hover:text-white"
                              title="Anime details"
                              aria-label={`Inspect ${anime.title}`}
                            >
                              <Info className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleRemoveFromPtwPool(anime.anilist_id);
                              }}
                              className="rounded-md border border-white/15 bg-[#05070c]/92 p-1 text-slate-300 transition-colors hover:border-rose-400/50 hover:bg-rose-600 hover:text-white"
                              title="Remove from Plan to Watch pool"
                              aria-label={`Remove ${anime.title} from Plan to Watch pool`}
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </div>

                          <div className="pointer-events-none absolute -inset-x-px -bottom-px bg-gradient-to-t from-[#05070c] via-[#05070c]/82 to-transparent px-2 pt-7 pb-2">
                            <p className="line-clamp-2 text-[11px] leading-tight font-medium text-slate-100 [text-shadow:0_1px_2px_rgba(0,0,0,0.95)]">
                              {anime.title}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="mb-2 shrink-0 px-1">
                <AniListSearchInput
                  onSelectAnime={handleSelectAniListSuggestion}
                  isAlreadyAdded={(id) =>
                    customPicks.some((a) => a.anilist_id === id) && onWheelAniListIds.has(id)
                  }
                  addedBadgeLabel="On Wheel"
                  placeholder="Search AniList to add anime cards..."
                  disabled={isSpinning}
                  compact
                />
              </div>

              <div className="flex-1 overflow-y-auto overscroll-y-contain">
                {customPicks.length === 0 ? (
                  <div className="flex flex-col items-center justify-center px-4 py-14 text-center">
                    <p className="text-sm font-semibold text-slate-200">No AniList picks yet</p>
                    <p className="mt-1 max-w-[260px] text-xs text-slate-400">
                      Search any anime above (or from Suggestions on the left) to keep its full card here separate from your Plan to Watch list.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-[repeat(auto-fill,minmax(84px,1fr))] gap-2 p-2 sm:grid-cols-[repeat(auto-fill,minmax(108px,1fr))] sm:gap-2.5 sm:p-2.5">
                    {customPicks.map((anime) => {
                      const active = isAnimeOnWheel(anime);
                      return (
                        <div
                          key={anime.anilist_id}
                          role="button"
                          tabIndex={0}
                          draggable={!isSpinning}
                          onDragStart={(e) => handleAnimeCardDragStart(e, anime)}
                          onDragEnd={handleAnimeCardDragEnd}
                          aria-disabled={isSpinning}
                          onClick={() => handleToggleAnimeOnWheel(anime)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              handleToggleAnimeOnWheel(anime);
                            }
                          }}
                          className={`group anime-card-frame relative aspect-[112/154] w-full cursor-pointer overflow-hidden rounded-xl border-2 bg-[#111520] text-left focus:outline-none ${
                            active ? 'ring-2' : 'border-white/[0.14]'
                          } ${isSpinning ? 'pointer-events-none opacity-60' : ''}`}
                          style={
                            {
                              '--card-glow': 'var(--sl-accent-soft)',
                              ...(active
                                ? {
                                    borderColor: 'var(--sl-accent)',
                                    boxShadow: '0 0 18px -4px var(--sl-accent-glow)',
                                  }
                                : {}),
                            } as React.CSSProperties
                          }
                          title={
                            active
                              ? `Remove "${anime.title}" from The Wheel™`
                              : `Click or drag onto The Wheel™ to add "${anime.title}"`
                          }
                        >
                          {anime.cover_url ? (
                            <img
                              src={anime.cover_url}
                              alt={anime.title}
                              draggable={false}
                              loading="lazy"
                              decoding="async"
                              className={`h-full w-full object-cover select-none transition ${
                                active ? 'brightness-90' : ''
                              }`}
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center bg-slate-800 p-1.5 text-center text-[11px] text-slate-300">
                              {anime.title}
                            </div>
                          )}

                          {active && (
                            <div
                              className="absolute top-1.5 left-1.5 z-10 flex items-center gap-0.5 rounded-md px-1.5 py-0.5 font-mono text-[9px] font-bold text-zinc-950 shadow"
                              style={{ backgroundColor: 'var(--sl-accent-soft)' }}
                            >
                              <Check className="h-2.5 w-2.5 stroke-[3]" />
                              ON
                            </div>
                          )}

                          <div className="absolute top-1.5 right-1.5 z-20 hidden items-center gap-1 group-hover:flex">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setInspectedCard({ anime, source: 'picks' });
                              }}
                              className="rounded-full border border-white/20 bg-[#05070c]/92 p-1 text-slate-200 transition-colors hover:border-sky-300/60 hover:bg-sky-500/30 hover:text-white"
                              title="Anime details"
                              aria-label={`Inspect ${anime.title}`}
                            >
                              <Info className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleRemoveFromCustomPicks(anime.anilist_id);
                              }}
                              className="rounded-md border border-white/15 bg-[#05070c]/92 p-1 text-slate-300 transition-colors hover:border-rose-400/50 hover:bg-rose-600 hover:text-white"
                              title="Remove from AniList Picks"
                              aria-label={`Remove ${anime.title} from AniList Picks`}
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </div>

                          <div className="pointer-events-none absolute -inset-x-px -bottom-px bg-gradient-to-t from-[#05070c] via-[#05070c]/82 to-transparent px-2 pt-7 pb-2">
                            <p className="line-clamp-2 text-[11px] leading-tight font-medium text-slate-100 [text-shadow:0_1px_2px_rgba(0,0,0,0.95)]">
                              {anime.title}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </aside>
      </div>

      {/* Wheel Anime Details Modal (reuses CardInspectModal with live AniList info) */}
      <CardInspectModal
        item={
          inspectedCard
            ? ({
                id: `${inspectedCard.source}-${inspectedCard.anime.anilist_id}`,
                list_id: 'wheel',
                tier_id: null,
                anilist_id: inspectedCard.anime.anilist_id,
                title: inspectedCard.anime.title,
                cover_url: inspectedCard.anime.cover_url,
                user_score: inspectedCard.anime.user_score,
                watch_status: inspectedCard.anime.watch_status || null,
                episodes_watched: inspectedCard.anime.episodes_watched,
                total_episodes: inspectedCard.anime.total_episodes,
                position: 0,
              } satisfies TierItem)
            : null
        }
        tiers={[]}
        onClose={() => setInspectedCard(null)}
        onAssignTier={() => {}}
        onDelete={() => {}}
        hideTierBadge
        customFooter={
          inspectedCard ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                disabled={isSpinning}
                onClick={() => {
                  handleToggleAnimeOnWheel(inspectedCard.anime);
                  setInspectedCard(null);
                }}
                className="btn-silver inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-extrabold transition disabled:opacity-45"
              >
                {isAnimeOnWheel(inspectedCard.anime) ? (
                  <>
                    <X className="h-3.5 w-3.5" />
                    Remove from The Wheel™
                  </>
                ) : (
                  <>
                    <Plus className="h-3.5 w-3.5" />
                    Add to The Wheel™
                  </>
                )}
              </button>
              {inspectedCard.source !== 'wheel' && (
                <button
                  type="button"
                  onClick={() =>
                    inspectedCard.source === 'ptw'
                      ? handleRemoveFromPtwPool(inspectedCard.anime.anilist_id)
                      : handleRemoveFromCustomPicks(inspectedCard.anime.anilist_id)
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/25 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-300 transition hover:bg-rose-500/20 hover:text-rose-200"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {inspectedCard.source === 'ptw' ? 'Remove from Plan to Watch' : 'Remove from Picks'}
                </button>
              )}
            </div>
          ) : null
        }
      />

      {/* Plan to Watch Importer Modal */}
      {importOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          onClick={() => setImportOpen(false)}
        >
          <div
            className="silver-top-hairline relative w-full max-w-md rounded-2xl border border-white/[0.12] bg-[#0b0e16] p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setImportOpen(false)}
              className="absolute top-4 right-4 rounded-lg p-1.5 text-slate-400 hover:bg-white/[0.08] hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>

            <h3
              className="text-xl font-extrabold text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Import Plan to Watch
            </h3>
            <p className="mt-1 text-sm text-slate-400">
              Loads anime with <strong className="text-slate-200">Planning</strong> status from AniList into your sidebar pool.
            </p>

            {importError && (
              <div className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
                {importError}
              </div>
            )}

            {/* One-Click Linked AniList Account */}
            <div className="mt-4">
              {profile?.anilist_username && isSupabaseConfigured ? (
                <button
                  type="button"
                  disabled={importLoading}
                  onClick={() => handleImportPlanning({ useMe: true })}
                  className="accent-tab-active flex w-full items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold transition hover:brightness-110 disabled:opacity-50"
                >
                  {importLoading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <User className="h-4 w-4" />
                  )}
                  Import My Plan to Watch ({profile.anilist_username})
                </button>
              ) : (
                isSupabaseConfigured && (
                  <button
                    type="button"
                    onClick={() => {
                      setImportOpen(false);
                      onOpenLinkAniList();
                    }}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-white/15 px-4 py-2.5 text-xs font-medium text-slate-300 transition hover:border-white/30 hover:text-white"
                  >
                    Connect your AniList account for 1-click import
                  </button>
                )
              )}
            </div>

            {/* Public AniList Username Form */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleImportPlanning({});
              }}
              className="mt-4 space-y-2.5 border-t border-white/[0.08] pt-4"
            >
              <label className="block text-xs font-medium text-slate-400">
                Or import any public AniList username
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={ptwUsername}
                  onChange={(e) => setPtwUsername(e.target.value)}
                  placeholder="AniList username..."
                  className="min-w-0 flex-1 rounded-xl border border-white/[0.1] bg-[#06080d] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 outline-none focus:border-white/30"
                />
                <button
                  type="submit"
                  disabled={importLoading}
                  className="btn-silver inline-flex shrink-0 items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-bold disabled:opacity-50"
                >
                  {importLoading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Download className="h-4 w-4" />
                  )}
                  Load
                </button>
              </div>
            </form>

            <div className="mt-4 border-t border-white/[0.08] pt-3">
              <button
                type="button"
                disabled={importLoading}
                onClick={() => handleImportPlanning({ sample: true })}
                className="w-full rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-xs font-medium text-slate-300 transition hover:bg-white/[0.07] hover:text-white"
              >
                Load Sample Anime Pack
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Winner / Elimination Result Modal with Framer Motion Spring Slam + 3D Holo Poster */}
      {resultModal && (
        <m.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/82 p-4 backdrop-blur-sm"
          onClick={() => setResultModal(null)}
        >
          <m.div
            initial={{ opacity: 0, scale: 0.84, y: 24 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 420, damping: 26 }}
            className="manga-panel silver-top-hairline relative w-full max-w-md rounded-xl p-6 text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setResultModal(null)}
              className="absolute top-4 right-4 rounded-lg p-1.5 text-slate-400 hover:bg-white/[0.08] hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>

            <div className="mb-3 inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[11px] font-bold uppercase tracking-widest"
              style={
                resultModal.kind === 'eliminated'
                  ? {
                      borderColor: 'rgba(244, 63, 94, 0.4)',
                      backgroundColor: 'rgba(244, 63, 94, 0.14)',
                      color: '#fda4af',
                    }
                  : {
                      borderColor: 'var(--sl-accent-border)',
                      backgroundColor: 'var(--sl-accent-bg)',
                      color: 'var(--sl-accent-soft)',
                    }
              }
            >
              {resultModal.kind === 'eliminated' ? (
                <>
                  <Skull className="h-3.5 w-3.5" />
                  Eliminated
                </>
              ) : resultModal.kind === 'survivor' ? (
                <>
                  <Trophy className="h-3.5 w-3.5" />
                  Last One Standing
                </>
              ) : (
                <>
                  <Trophy className="h-3.5 w-3.5" />
                  The Wheel™ Has Spoken
                </>
              )}
            </div>

            {resultModal.entry.cover_url ? (
              <HoloCard
                intensity={12}
                className="mx-auto mt-2 h-[244px] w-[174px] rounded-xl"
              >
                <div
                  className="h-full w-full overflow-hidden rounded-xl border-2 shadow-2xl"
                  style={{
                    borderColor:
                      resultModal.kind === 'eliminated' ? '#fb7185' : resultModal.entry.color,
                    boxShadow:
                      resultModal.kind === 'eliminated'
                        ? '0 20px 44px -10px rgba(0,0,0,0.95), 0 0 28px -4px rgba(244,63,94,0.55)'
                        : `0 20px 44px -10px rgba(0,0,0,0.95), 0 0 36px -4px ${resultModal.entry.color}`,
                  }}
                >
                  <img
                    src={resultModal.entry.cover_url}
                    alt={resultModal.entry.label}
                    className={`h-full w-full object-cover ${
                      resultModal.kind === 'eliminated' ? 'grayscale-[45%]' : ''
                    }`}
                  />
                </div>
              </HoloCard>
            ) : (
              <div
                className="mx-auto mt-3 flex h-24 w-24 items-center justify-center rounded-2xl border-2 shadow-xl"
                style={{
                  backgroundColor: `color-mix(in srgb, ${resultModal.entry.color} 28%, #0b0e16)`,
                  borderColor: resultModal.entry.color,
                  boxShadow: `0 0 32px -6px ${resultModal.entry.color}`,
                }}
              >
                <span
                  style={{ fontFamily: 'var(--font-brush-jp)' }}
                  className="text-4xl font-bold text-white"
                >
                  {resultModal.kind === 'eliminated' ? '斬' : '決'}
                </span>
              </div>
            )}

            <h3
              className="mt-4 text-2xl font-black leading-tight text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {resultModal.entry.label}
            </h3>

            {resultModal.entry.anilist_id && resultModal.entry.anilist_id > 0 && (
              <a
                href={`https://anilist.co/anime/${resultModal.entry.anilist_id}`}
                target="_blank"
                rel="noreferrer"
                className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium hover:underline"
                style={{ color: 'var(--sl-accent-soft)' }}
              >
                View on AniList
                <ExternalLink className="h-3 w-3" />
              </a>
            )}

            {resultModal.kind !== 'eliminated' &&
              resultModal.entry.anilist_id &&
              resultModal.entry.anilist_id > 0 &&
              tierLists.length > 0 && (
                <div className="mt-4 rounded-xl border border-white/[0.1] bg-[#060911]/85 p-3 text-left">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Add to Tier List (Unranked)
                    </span>
                    {tierLists.length > 1 && (
                      <button
                        type="button"
                        disabled={addingMode !== null}
                        onClick={() =>
                          void handleAddWinnerToLists(
                            tierLists.map((l) => l.id),
                            'all',
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-bold transition hover:brightness-115 disabled:opacity-50"
                        style={{
                          borderColor: 'var(--sl-accent-border)',
                          backgroundColor: 'var(--sl-accent-bg)',
                          color: 'var(--sl-accent-soft)',
                        }}
                        title="Add this anime to the Unranked pool of all your tier lists"
                      >
                        {addingMode === 'all' ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : tierLists.every((l) => addedToListIds.has(l.id)) ? (
                          <Check className="h-3 w-3" />
                        ) : (
                          <Layers className="h-3 w-3" />
                        )}
                        {tierLists.every((l) => addedToListIds.has(l.id))
                          ? 'Added to All'
                          : `Add to All (${tierLists.length})`}
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <select
                      value={effectiveTargetListId}
                      onChange={(e) => setSelectedTargetListId(e.target.value)}
                      disabled={addingMode !== null}
                      className="min-w-0 flex-1 rounded-lg border border-white/12 bg-[#0b101b] px-2.5 py-1.5 text-xs font-medium text-slate-100 outline-none transition focus:border-white/35 disabled:opacity-50"
                    >
                      {tierLists.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.title} ({l.mode === 'anilist_score' ? 'Auto-Score' : 'Manual'})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={addingMode !== null || !effectiveTargetListId}
                      onClick={() => void handleAddWinnerToLists([effectiveTargetListId], 'one')}
                      className="btn-silver inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-extrabold transition disabled:opacity-50"
                    >
                      {addingMode === 'one' ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : addedToListIds.has(effectiveTargetListId) ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : (
                        <Plus className="h-3.5 w-3.5" />
                      )}
                      {addedToListIds.has(effectiveTargetListId) ? 'Added' : 'Add'}
                    </button>
                  </div>
                </div>
              )}

            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {resultModal.kind === 'winner' && entries.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    handleRemoveEntry(resultModal.entry.id);
                    setResultModal(null);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/12 px-4 py-2 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/20"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Remove Winner
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setResultModal(null);
                  if (entries.length > 1) {
                    window.setTimeout(() => handleSpin(), 60);
                  }
                }}
                disabled={entries.length <= 1}
                className="btn-silver inline-flex items-center gap-1.5 rounded-xl px-5 py-2 text-xs font-bold transition disabled:opacity-40"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {resultModal.kind === 'eliminated' ? 'Next Spin' : 'Spin Again'}
              </button>
              <button
                type="button"
                onClick={() => setResultModal(null)}
                className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2 text-xs font-semibold text-slate-300 transition hover:bg-white/[0.09] hover:text-white"
              >
                Done
              </button>
            </div>
          </m.div>
        </m.div>
      )}
    </div>
  );
}
