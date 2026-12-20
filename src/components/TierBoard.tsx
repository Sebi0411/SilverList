import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  KeyboardSensor,
  pointerWithin,
  rectIntersection,
  useSensor,
  useSensors,
  useDroppable,
  type Collision,
  type CollisionDetection,
  type DragCancelEvent,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  useSortable,
  arrayMove,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Search,
  RotateCcw,
  Star,
  Download,
  Palette,
  X,
  Dices,
} from 'lucide-react';
import type { ListMode, TierItem, TierRow } from '../types';
import { TIER_COLOR_PRESETS } from '../lib/sampleData';
import { RouletteModal } from './RouletteModal';
import { CardInspectModal } from './CardInspectModal';

const UNRANKED_ID = '__unranked__';

const KANJI_BY_LETTER: Record<string, string> = {
  S: '極',
  'S+': '神',
  SS: '神',
  A: '優',
  B: '良',
  C: '可',
  D: '凡',
  E: '劣',
  F: '外',
};
const KANJI_FALLBACK = ['極', '優', '良', '可', '凡', '劣', '外', '魂'];

function getTierKanji(label: string, index: number): string {
  const key = label.trim().toUpperCase();
  return KANJI_BY_LETTER[key] ?? KANJI_FALLBACK[index % KANJI_FALLBACK.length];
}

const S_TIER_SPARKS = [
  { left: '12%', top: '-4px', size: 5, x: '-14px', y: '-26px', delay: '0s' },
  { left: '34%', top: '-6px', size: 4, x: '-6px', y: '-34px', delay: '0.07s' },
  { left: '62%', top: '-6px', size: 5, x: '7px', y: '-32px', delay: '0.04s' },
  { left: '86%', top: '-2px', size: 4, x: '16px', y: '-24px', delay: '0.1s' },
  { left: '-4px', top: '28%', size: 4, x: '-18px', y: '-18px', delay: '0.08s' },
  { left: '100%', top: '24%', size: 4, x: '18px', y: '-20px', delay: '0.12s' },
];

interface DropFxState {
  id: string;
  kind: 'top' | 'bottom' | 'normal';
  color: string;
}

interface TierBoardProps {
  mode: ListMode;
  tiers: TierRow[];
  items: TierItem[];
  onItemsChange: (nextItems: TierItem[]) => void;
  onDeleteItem: (itemId: string) => void;
  onAddTier: () => void;
  onUpdateTier: (tier: TierRow) => void;
  onDeleteTier: (tierId: string) => void;
  onReorderTier: (tierId: string, direction: 'up' | 'down') => void;
  onAutoArrangeByScore: () => void;
  onOpenImport: () => void;
  readOnly?: boolean;
}

function AnimeCard({
  item,
  overlay = false,
  onDelete,
  onInspect,
  readOnly,
  showScore = true,
  accentColor,
  dropFx,
}: {
  item: TierItem;
  overlay?: boolean;
  onDelete?: (id: string) => void;
  onInspect?: (item: TierItem) => void;
  readOnly?: boolean;
  showScore?: boolean;
  accentColor?: string;
  dropFx?: DropFxState | null;
}) {
  const hoverRing = accentColor ?? 'var(--sl-accent-soft)';
  const isDropped = !overlay && dropFx?.id === item.id;
  const dropAnimClass = isDropped
    ? dropFx.kind === 'top'
      ? 'card-drop-s-bloom'
      : dropFx.kind === 'bottom'
        ? 'card-drop-f-tier'
        : 'card-drop-settle'
    : '';

  return (
    <div
      onClick={!overlay && onInspect ? () => onInspect(item) : undefined}
      className={`group anime-card-frame relative h-[128px] w-[92px] shrink-0 overflow-hidden rounded-xl border bg-[#111520] sm:h-[154px] sm:w-[112px] ${dropAnimClass} ${
        overlay
          ? 'scale-105 rotate-2 border-white/80 ring-2'
          : 'border-white/[0.11] hover:z-20'
      }`}
      style={
        overlay
          ? {
              boxShadow:
                '0 22px 45px -8px rgba(0,0,0,0.95), 0 0 28px -4px var(--sl-accent-glow)',
              borderColor: 'var(--sl-accent-soft)',
            }
          : ({
              '--card-glow': hoverRing,
              '--drop-color': isDropped ? dropFx.color : undefined,
            } as React.CSSProperties)
      }
      title={`${item.title}${item.user_score > 0 ? ` • Score: ${item.user_score}/10` : ''} (Click to inspect)`}
    >
      {item.cover_url ? (
        <img
          src={item.cover_url}
          alt={item.title}
          className="h-full w-full object-cover select-none"
          draggable={false}
          loading="lazy"
          decoding="async"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center bg-slate-800/90 p-1.5 text-center text-[11px] text-slate-300">
          {item.title}
        </div>
      )}

      {/* Score badge (always shown in auto-score mode; hidden by default in manual mode) */}
      {showScore && item.user_score > 0 && (
        <div className="absolute top-1.5 left-1.5 flex items-center gap-0.5 rounded-md border border-amber-300/25 bg-[#080a10]/90 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
          <Star className="h-2.5 w-2.5 fill-amber-400 text-amber-400" />
          {item.user_score}
        </div>
      )}

      {/* Delete button on hover */}
      {!overlay && !readOnly && onDelete && (
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onDelete(item.id);
          }}
          className="absolute top-1.5 right-1.5 z-10 hidden rounded-md border border-white/10 bg-[#080a10]/90 p-1 text-slate-300 transition-colors hover:border-rose-400/40 hover:bg-rose-600 hover:text-white group-hover:block"
          title="Remove anime"
        >
          <X className="h-3 w-3" />
        </button>
      )}

      {/* Bottom title overlay (-inset-x-px -bottom-px prevents subpixel poster bleed on hover scale) */}
      <div className="pointer-events-none absolute -inset-x-px -bottom-px bg-gradient-to-t from-[#05070c] via-[#05070c]/80 to-transparent px-2 pt-7 pb-2">
        <p className="line-clamp-2 text-[11px] leading-tight font-medium text-slate-100 [text-shadow:0_1px_2px_rgba(0,0,0,0.95)]">
          {item.title}
        </p>
      </div>
    </div>
  );
}

function SortableAnimeCard({
  item,
  onDelete,
  onInspect,
  readOnly,
  showScore,
  accentColor,
  dropFx,
}: {
  item: TierItem;
  onDelete: (id: string) => void;
  onInspect: (item: TierItem) => void;
  readOnly?: boolean;
  showScore: boolean;
  accentColor?: string;
  dropFx: DropFxState | null;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.id,
    disabled: readOnly,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.28 : 1,
  };

  const isTopDrop = dropFx?.id === item.id && dropFx.kind === 'top';

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      className={`relative focus:outline-none ${
        isDragging ? 'rounded-xl outline-2 outline-dashed outline-white/25 -outline-offset-2' : ''
      } ${readOnly ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing'}`}
    >
      {isTopDrop && (
        <>
          <span className="s-drop-ring z-30" aria-hidden="true" />
          {S_TIER_SPARKS.map((sp, i) => (
            <span
              key={i}
              aria-hidden="true"
              className="s-drop-spark z-30"
              style={
                {
                  left: sp.left,
                  top: sp.top,
                  width: `${sp.size}px`,
                  height: `${sp.size}px`,
                  '--spark-x': sp.x,
                  '--spark-y': sp.y,
                  '--spark-delay': sp.delay,
                } as React.CSSProperties
              }
            />
          ))}
        </>
      )}
      <AnimeCard
        item={item}
        onDelete={onDelete}
        onInspect={onInspect}
        readOnly={readOnly}
        showScore={showScore}
        accentColor={accentColor}
        dropFx={dropFx}
      />
    </div>
  );
}

function DroppableRowContainer({
  id,
  children,
  emptyLabel,
  accentColor,
  isDropTarget = false,
}: {
  id: string;
  children: React.ReactNode;
  emptyLabel: string;
  accentColor?: string;
  isDropTarget?: boolean;
}) {
  const { setNodeRef } = useDroppable({ id });
  const hasChildren = Array.isArray(children) ? children.length > 0 : Boolean(children);

  const baseGradient = accentColor
    ? `linear-gradient(90deg, color-mix(in srgb, ${accentColor} 16%, transparent) 0%, color-mix(in srgb, ${accentColor} 6.5%, transparent) 42%, color-mix(in srgb, ${accentColor} 1.5%, transparent) 75%, transparent 96%)`
    : undefined;

  return (
    <div
      ref={setNodeRef}
      className="flex min-h-[144px] flex-1 flex-wrap items-center gap-2.5 p-2.5 transition-[background-color,box-shadow] duration-200 sm:min-h-[174px]"
      style={{
        backgroundColor: isDropTarget ? 'var(--sl-accent-bg)' : 'transparent',
        backgroundImage: baseGradient,
        boxShadow: isDropTarget ? 'inset 0 0 0 1px var(--sl-accent-border)' : 'none',
      }}
    >
      {children}
      {!hasChildren && (
        <span className="px-2 text-xs tracking-wide text-slate-500/90 select-none">
          {emptyLabel}
        </span>
      )}
    </div>
  );
}

function TierLabelInput({
  value,
  onCommit,
}: {
  value: string;
  onCommit: (next: string) => void;
}) {
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    setDraft(value);
  }, [value]);

  const commit = () => {
    const trimmed = draft.trim() || value;
    setDraft(trimmed);
    if (trimmed !== value) {
      onCommit(trimmed);
    }
  };

  const isShort = draft.trim().length <= 3;

  return (
    <textarea
      rows={isShort ? 1 : 2}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      style={{ fontFamily: 'var(--font-display)' }}
      className={`w-full resize-none bg-transparent text-center font-extrabold leading-tight tracking-tight text-zinc-950 outline-none placeholder:text-zinc-900/50 focus:rounded focus:bg-black/10 ${
        isShort ? 'text-2xl sm:text-3xl' : 'text-sm sm:text-lg'
      }`}
    />
  );
}

export function TierBoard({
  mode,
  tiers,
  items,
  onItemsChange,
  onDeleteItem,
  onAddTier,
  onUpdateTier,
  onDeleteTier,
  onReorderTier,
  onAutoArrangeByScore,
  onOpenImport,
  readOnly = false,
}: TierBoardProps) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [dragItems, setDragItems] = useState<TierItem[] | null>(null);
  const [hoveredContainer, setHoveredContainer] = useState<string | null>(null);
  const [, setCollisionTick] = useState(0);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [colorMenuTierId, setColorMenuTierId] = useState<string | null>(null);
  const [rouletteOpen, setRouletteOpen] = useState(false);
  const [inspectedItem, setInspectedItem] = useState<TierItem | null>(null);
  const [dropFx, setDropFx] = useState<DropFxState | null>(null);

  const dropFxTimerRef = useRef<number | null>(null);
  const dragOriginContainerRef = useRef<string | null>(null);
  const stableCollisionRef = useRef<Collision[] | null>(null);
  const pendingCollisionRef = useRef<{ id: string; collisions: Collision[] } | null>(null);
  const collisionTimerRef = useRef<number | null>(null);
  const latestRawOverIdRef = useRef<string | null>(null);
  const latestRawContainerRef = useRef<string | null>(null);

  const PREVIEW_DEBOUNCE_MS = 85;

  const clearDragTimers = useCallback(() => {
    if (collisionTimerRef.current !== null) {
      window.clearTimeout(collisionTimerRef.current);
      collisionTimerRef.current = null;
    }
    pendingCollisionRef.current = null;
  }, []);

  useEffect(() => {
    return () => {
      if (dropFxTimerRef.current !== null) {
        window.clearTimeout(dropFxTimerRef.current);
      }
      clearDragTimers();
    };
  }, [clearDragTimers]);

  const effectiveItems = dragItems ?? items;
  const tierIdSet = useMemo(() => new Set(tiers.map((t) => t.id)), [tiers]);

  const triggerDropFx = (itemId: string, targetTierId: string | null) => {
    if (!targetTierId) return;
    const tierIndex = tiers.findIndex((t) => t.id === targetTierId);
    if (tierIndex === -1) return;
    const tier = tiers[tierIndex];
    const kind: DropFxState['kind'] =
      tierIndex === 0
        ? 'top'
        : tierIndex === tiers.length - 1 && tiers.length > 2
          ? 'bottom'
          : 'normal';

    if (dropFxTimerRef.current !== null) {
      window.clearTimeout(dropFxTimerRef.current);
    }
    setDropFx({ id: itemId, kind, color: tier.color });
    dropFxTimerRef.current = window.setTimeout(
      () => setDropFx(null),
      kind === 'top' ? 1400 : kind === 'bottom' ? 450 : 1200,
    );
  };

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const findContainerIn = useCallback(
    (id: string, sourceItems: TierItem[]): string | null => {
      if (id === UNRANKED_ID || tierIdSet.has(id)) {
        return id;
      }
      const item = sourceItems.find((i) => i.id === id);
      if (!item) return null;
      return item.tier_id && tierIdSet.has(item.tier_id) ? item.tier_id : UNRANKED_ID;
    },
    [tierIdSet],
  );

  // Move an item inside a flat item array to match a target (container or card) without mutating props
  const computeReorderedItems = useCallback(
    (sourceItems: TierItem[], draggedId: string, overId: string): TierItem[] | null => {
      const sourceContainer = findContainerIn(draggedId, sourceItems);
      const targetContainer = findContainerIn(overId, sourceItems);
      if (!sourceContainer || !targetContainer) return null;

      const targetTierId = targetContainer === UNRANKED_ID ? null : targetContainer;

      const grouped = new Map<string, TierItem[]>();
      for (const tier of tiers) grouped.set(tier.id, []);
      grouped.set(UNRANKED_ID, []);

      for (const item of [...sourceItems].sort((a, b) => a.position - b.position)) {
        const key = item.tier_id && grouped.has(item.tier_id) ? item.tier_id : UNRANKED_ID;
        grouped.get(key)!.push({ ...item });
      }

      if (sourceContainer === targetContainer) {
        const list = grouped.get(sourceContainer)!;
        const oldIndex = list.findIndex((i) => i.id === draggedId);
        if (oldIndex === -1) return null;
        const newIndex =
          overId === targetContainer ? list.length - 1 : list.findIndex((i) => i.id === overId);
        if (newIndex === -1 || oldIndex === newIndex) return null;
        grouped.set(sourceContainer, arrayMove(list, oldIndex, newIndex));
      } else {
        const sourceList = grouped.get(sourceContainer)!;
        const targetList = grouped.get(targetContainer)!;
        const movingIdx = sourceList.findIndex((i) => i.id === draggedId);
        if (movingIdx === -1) return null;
        const [movingItem] = sourceList.splice(movingIdx, 1);
        movingItem.tier_id = targetTierId;

        const overIdx = targetList.findIndex((i) => i.id === overId);
        if (overIdx === -1) {
          targetList.push(movingItem);
        } else {
          targetList.splice(overIdx, 0, movingItem);
        }
      }

      const updated: TierItem[] = [];
      for (const [, list] of grouped.entries()) {
        list.forEach((item, idx) => {
          updated.push({ ...item, position: idx });
        });
      }
      return updated;
    },
    [tiers, findContainerIn],
  );

  // Smart gap-aware + debounced collision detection:
  // 1. Bridges the 10px gap between sibling cards so hovering between cards never bounces
  //    to the container ID (which caused both card jitter and false tier-highlight flashes).
  // 2. Debounces visual preview target switches (~85ms) so rapid sweeps don't jitter rows,
  //    while recording the immediate raw target in `latestRawOverIdRef` for instant fast drops.
  const collisionDetection: CollisionDetection = useCallback(
    (args) => {
      const pointerCollisions = pointerWithin(args);
      let rawCollisions: Collision[];

      if (pointerCollisions.length > 0) {
        const cardHit = pointerCollisions.find(
          (c) => c.id !== UNRANKED_ID && !tierIdSet.has(String(c.id)),
        );
        if (cardHit) {
          rawCollisions = [cardHit];
        } else {
          // Pointer is inside a container (e.g. in the 10px gap between cards or open row space).
          // If it's right between two cards (within 24px of a card rect), snap to that card
          // so moving horizontally across a row never drops back to the container ID.
          const containerHit = pointerCollisions[0];
          const containerId = String(containerHit.id);
          const pointer = args.pointerCoordinates;
          let nearestCard: Collision | null = null;
          let nearestDistSq = 26 * 26;

          if (pointer) {
            for (const container of args.droppableContainers) {
              const cid = String(container.id);
              if (cid === UNRANKED_ID || tierIdSet.has(cid)) continue;
              if (findContainerIn(cid, effectiveItems) !== containerId) continue;
              const rect = args.droppableRects.get(container.id);
              if (!rect) continue;
              const dx =
                pointer.x < rect.left
                  ? rect.left - pointer.x
                  : pointer.x > rect.right
                    ? pointer.x - rect.right
                    : 0;
              const dy =
                pointer.y < rect.top
                  ? rect.top - pointer.y
                  : pointer.y > rect.bottom
                    ? pointer.y - rect.bottom
                    : 0;
              const distSq = dx * dx + dy * dy;
              if (distSq <= nearestDistSq) {
                nearestDistSq = distSq;
                nearestCard = { id: container.id, data: { droppableContainer: container, value: distSq } };
              }
            }
          }

          rawCollisions = nearestCard ? [nearestCard] : [containerHit];
        }
      } else {
        rawCollisions = rectIntersection(args);
      }

      const rawTopId = rawCollisions[0] ? String(rawCollisions[0].id) : null;
      latestRawOverIdRef.current = rawTopId;
      latestRawContainerRef.current = rawTopId ? findContainerIn(rawTopId, effectiveItems) : null;

      if (!rawTopId) {
        if (collisionTimerRef.current !== null) {
          window.clearTimeout(collisionTimerRef.current);
          collisionTimerRef.current = null;
        }
        pendingCollisionRef.current = null;
        stableCollisionRef.current = [];
        return [];
      }

      const currentStableId = stableCollisionRef.current?.[0]
        ? String(stableCollisionRef.current[0].id)
        : null;

      // First collision of a drag or unchanged target — return immediately
      if (!currentStableId || currentStableId === rawTopId) {
        if (collisionTimerRef.current !== null) {
          window.clearTimeout(collisionTimerRef.current);
          collisionTimerRef.current = null;
        }
        pendingCollisionRef.current = null;
        stableCollisionRef.current = rawCollisions;
        return rawCollisions;
      }

      // Debounce target changes so sweeping fast across cards/tiers never jitters the board
      if (pendingCollisionRef.current?.id !== rawTopId) {
        pendingCollisionRef.current = { id: rawTopId, collisions: rawCollisions };
        if (collisionTimerRef.current !== null) {
          window.clearTimeout(collisionTimerRef.current);
        }
        collisionTimerRef.current = window.setTimeout(() => {
          if (pendingCollisionRef.current?.id === rawTopId) {
            stableCollisionRef.current = pendingCollisionRef.current.collisions;
            pendingCollisionRef.current = null;
            setCollisionTick((t) => t + 1);
          }
          collisionTimerRef.current = null;
        }, PREVIEW_DEBOUNCE_MS);
      }

      return stableCollisionRef.current ?? rawCollisions;
    },
    [tierIdSet, effectiveItems, findContainerIn],
  );

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return effectiveItems.filter((item) => {
      const matchesQuery = !q || item.title.toLowerCase().includes(q);
      const matchesStatus = statusFilter === 'all' || item.watch_status === statusFilter;
      return matchesQuery && matchesStatus;
    });
  }, [effectiveItems, search, statusFilter]);

  const itemsByContainer = useMemo(() => {
    const map = new Map<string, TierItem[]>();
    for (const tier of tiers) {
      map.set(tier.id, []);
    }
    map.set(UNRANKED_ID, []);

    const sorted = [...filteredItems].sort((a, b) => a.position - b.position);
    for (const item of sorted) {
      const key = item.tier_id && map.has(item.tier_id) ? item.tier_id : UNRANKED_ID;
      map.get(key)!.push(item);
    }
    return map;
  }, [tiers, filteredItems]);

  const activeItem = activeId ? effectiveItems.find((i) => i.id === activeId) ?? null : null;

  const handleDragStart = (event: DragStartEvent) => {
    const id = String(event.active.id);
    clearDragTimers();
    const originContainer = findContainerIn(id, items);
    dragOriginContainerRef.current = originContainer;
    stableCollisionRef.current = null;
    latestRawOverIdRef.current = id;
    latestRawContainerRef.current = originContainer;
    setHoveredContainer(originContainer);
    setDragItems(items);
    setActiveId(id);
  };

  const handleDragMove = () => {
    const next = latestRawContainerRef.current;
    setHoveredContainer((prev) => (prev === next ? prev : next));
  };

  // Live cross-tier (and end-of-row) drop-position preview after debounce settles
  const handleDragOver = (event: DragOverEvent) => {
    const { active, over } = event;
    if (!over) return;

    const draggedId = String(active.id);
    const overId = String(over.id);

    setDragItems((prev) => {
      const current = prev ?? items;
      const sourceContainer = findContainerIn(draggedId, current);
      const targetContainer = findContainerIn(overId, current);
      if (!sourceContainer || !targetContainer) return prev;
      if (sourceContainer === targetContainer && overId !== targetContainer) {
        return prev;
      }
      return computeReorderedItems(current, draggedId, overId) ?? prev;
    });
  };

  const handleDragCancel = (_event: DragCancelEvent) => {
    clearDragTimers();
    dragOriginContainerRef.current = null;
    stableCollisionRef.current = null;
    latestRawOverIdRef.current = null;
    latestRawContainerRef.current = null;
    setHoveredContainer(null);
    setDragItems(null);
    setActiveId(null);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    const originContainer = dragOriginContainerRef.current;
    const rawOverId = latestRawOverIdRef.current ?? (over ? String(over.id) : null);
    const currentSnapshot = dragItems ?? items;

    clearDragTimers();
    dragOriginContainerRef.current = null;
    stableCollisionRef.current = null;
    latestRawOverIdRef.current = null;
    latestRawContainerRef.current = null;
    setHoveredContainer(null);
    setDragItems(null);
    setActiveId(null);

    const draggedId = String(active.id);
    if (!rawOverId) {
      // Dropped outside — if dragItems already moved it during preview, do not commit
      return;
    }

    // Apply any final fast-flick target (in case user released before the 85ms debounce settled)
    const finalItems =
      computeReorderedItems(currentSnapshot, draggedId, rawOverId) ?? currentSnapshot;

    const finalContainer = findContainerIn(draggedId, finalItems);
    const finalTierId = finalContainer && finalContainer !== UNRANKED_ID ? finalContainer : null;

    // Check if anything actually changed compared to pre-drag `items`
    const changed = finalItems.some((next) => {
      const prev = items.find((p) => p.id === next.id);
      return !prev || prev.tier_id !== next.tier_id || prev.position !== next.position;
    });

    if (!changed) return;

    onItemsChange(finalItems);
    if (originContainer && finalContainer && originContainer !== finalContainer) {
      triggerDropFx(draggedId, finalTierId);
    }
  };

  const handleAssignItemToTier = (itemId: string, targetTierId: string | null) => {
    const grouped = new Map<string, TierItem[]>();
    for (const tier of tiers) grouped.set(tier.id, []);
    grouped.set(UNRANKED_ID, []);

    let moving: TierItem | null = null;
    for (const item of [...items].sort((a, b) => a.position - b.position)) {
      if (item.id === itemId) {
        moving = { ...item, tier_id: targetTierId };
        continue;
      }
      const key = item.tier_id && grouped.has(item.tier_id) ? item.tier_id : UNRANKED_ID;
      grouped.get(key)!.push(item);
    }
    if (!moving) return;

    const targetKey = targetTierId && grouped.has(targetTierId) ? targetTierId : UNRANKED_ID;
    grouped.get(targetKey)!.push(moving);

    const updated: TierItem[] = [];
    for (const [, list] of grouped.entries()) {
      list.forEach((item, idx) => {
        updated.push({ ...item, position: idx });
      });
    }
    onItemsChange(updated);
    triggerDropFx(itemId, targetTierId);
  };

  const unrankedItems = itemsByContainer.get(UNRANKED_ID) ?? [];

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="silver-top-hairline flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-[#0e121b]/95 p-3 shadow-[0_12px_32px_-16px_rgba(0,0,0,0.85)]">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <div className="relative min-w-[200px] flex-1 max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              placeholder="Filter anime..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-xl border border-white/[0.08] bg-[#080a10]/90 py-2 pr-3 pl-9 text-sm text-slate-100 placeholder:text-slate-500 outline-none transition focus:border-sky-300/45 focus:ring-2 focus:ring-sky-400/15"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-white/[0.08] bg-[#080a10]/90 px-3 py-2 text-sm text-slate-200 outline-none transition focus:border-sky-300/45 focus:ring-2 focus:ring-sky-400/15"
          >
            <option value="all">All Statuses</option>
            <option value="completed">Completed</option>
            <option value="current">Watching</option>
            <option value="paused">Paused</option>
            <option value="dropped">Dropped</option>
            <option value="planning">Planning</option>
          </select>

          <span className="rounded-lg border border-white/[0.06] bg-white/[0.03] px-2.5 py-1 font-mono text-xs text-slate-400">
            {filteredItems.length} / {items.length} anime
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {unrankedItems.length > 0 && (
            <button
              onClick={() => setRouletteOpen(true)}
              className="accent-tab-active inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-semibold transition hover:brightness-110 active:scale-[0.98]"
              title="Spin a random anime from your Unranked Pool"
            >
              <Dices className="h-4 w-4" />
              Roulette
            </button>
          )}
          {mode === 'anilist_score' && !readOnly && (
            <button
              onClick={onAutoArrangeByScore}
              className="inline-flex items-center gap-2 rounded-xl border border-amber-300/30 bg-amber-400/12 px-4 py-2 text-sm font-semibold text-amber-200 transition hover:border-amber-300/50 hover:bg-amber-400/20"
            >
              <RotateCcw className="h-4 w-4" />
              Re-arrange by Score
            </button>
          )}
          {!readOnly && (
            <>
              <button
                onClick={onAddTier}
                className="inline-flex items-center gap-2 rounded-xl border border-white/[0.12] bg-white/[0.05] px-4 py-2 text-sm font-semibold text-slate-100 transition hover:border-white/25 hover:bg-white/[0.1]"
              >
                <Plus className="h-4 w-4" style={{ color: 'var(--sl-accent-soft)' }} />
                Add Tier
              </button>
              <button
                onClick={onOpenImport}
                className="btn-silver inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition"
              >
                <Download className="h-4 w-4" />
                Import AniList
              </button>
            </>
          )}
        </div>
      </div>

      {/* Tier Board + Right-Side Unranked Pool */}
      <DndContext
        sensors={sensors}
        collisionDetection={collisionDetection}
        onDragStart={handleDragStart}
        onDragMove={handleDragMove}
        onDragOver={handleDragOver}
        onDragCancel={handleDragCancel}
        onDragEnd={handleDragEnd}
      >
        <div className="flex flex-col gap-4 xl:flex-row xl:items-start">
          {/* Tier Rows */}
          <div className="silver-top-hairline min-w-0 flex-1 overflow-hidden rounded-2xl border border-white/[0.1] bg-[#0b0e16]/94 shadow-[0_24px_60px_-24px_rgba(0,0,0,0.92)]">
            {tiers.map((tier, index) => {
              const tierItems = itemsByContainer.get(tier.id) ?? [];
              const kanjiMark = getTierKanji(tier.label, index);
              return (
                <div
                  key={tier.id}
                  className="flex border-b border-white/[0.07] last:border-b-0"
                >
                  {/* Edo Lacquer Tier Plaque */}
                  <div
                    className={`tier-plaque relative flex w-24 shrink-0 flex-col items-center justify-center overflow-hidden p-2 text-center sm:w-32 ${
                      index === 0 && dropFx?.kind === 'top' ? 's-plaque-celebrate' : ''
                    }`}
                    style={{ backgroundColor: tier.color }}
                  >
                    <div className="tier-lacquer-grain pointer-events-none absolute inset-0" />
                    {/* Giant ghosted brush-calligraphy kanji stamp behind the tier label */}
                    <span
                      aria-hidden="true"
                      style={{ fontFamily: 'var(--font-brush-jp)' }}
                      className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-[78px] leading-none font-bold text-black/[0.11] select-none sm:text-[96px]"
                    >
                      {kanjiMark}
                    </span>
                    <div className="relative z-10 flex w-full flex-col items-center">
                      {readOnly ? (
                        <span
                          style={{ fontFamily: 'var(--font-display)' }}
                          className={`font-extrabold leading-tight tracking-tight text-zinc-950 ${
                            tier.label.trim().length <= 3
                              ? 'text-2xl sm:text-3xl'
                              : 'text-sm sm:text-lg'
                          }`}
                        >
                          {tier.label}
                        </span>
                      ) : (
                        <TierLabelInput
                          value={tier.label}
                          onCommit={(label) => onUpdateTier({ ...tier, label })}
                        />
                      )}
                      <span className="mt-1 text-[13px] font-bold tracking-tight text-zinc-950/85 tabular-nums">
                        {tierItems.length} {tierItems.length === 1 ? 'show' : 'shows'}
                      </span>
                    </div>
                  </div>

                  {/* Droppable Anime Cards Area */}
                  <SortableContext
                    items={tierItems.map((i) => i.id)}
                    strategy={rectSortingStrategy}
                  >
                    <DroppableRowContainer
                      id={tier.id}
                      accentColor={tier.color}
                      isDropTarget={Boolean(
                        activeId &&
                          hoveredContainer === tier.id &&
                          dragOriginContainerRef.current !== tier.id,
                      )}
                      emptyLabel={
                        mode === 'anilist_score' && tier.score_min !== null
                          ? `No anime rated ${tier.score_min}${tier.score_max !== tier.score_min ? `–${tier.score_max}` : ''}`
                          : 'Drag anime here'
                      }
                    >
                      {tierItems.map((item) => (
                        <SortableAnimeCard
                          key={item.id}
                          item={item}
                          onDelete={onDeleteItem}
                          onInspect={setInspectedItem}
                          readOnly={readOnly}
                          showScore={mode === 'anilist_score'}
                          accentColor={tier.color}
                          dropFx={dropFx}
                        />
                      ))}
                    </DroppableRowContainer>
                  </SortableContext>

                  {/* Row Controls */}
                  {!readOnly && (
                    <div className="relative flex w-10 shrink-0 flex-col items-center justify-center gap-1 border-l border-white/[0.06] bg-[#080a10]/65 py-1.5">
                      <button
                        onClick={() => onReorderTier(tier.id, 'up')}
                        disabled={index === 0}
                        className="rounded-md p-1 text-slate-500 transition hover:bg-white/[0.07] hover:text-slate-100 disabled:opacity-25"
                        title="Move tier up"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() =>
                          setColorMenuTierId((cur) => (cur === tier.id ? null : tier.id))
                        }
                        className="rounded-md p-1 text-slate-500 transition hover:bg-white/[0.07] hover:text-white"
                        title="Change tier color"
                      >
                        <Palette className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => onReorderTier(tier.id, 'down')}
                        disabled={index === tiers.length - 1}
                        className="rounded-md p-1 text-slate-500 transition hover:bg-white/[0.07] hover:text-slate-100 disabled:opacity-25"
                        title="Move tier down"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => onDeleteTier(tier.id)}
                        className="rounded-md p-1 text-slate-500/80 transition hover:bg-rose-500/15 hover:text-rose-400"
                        title="Delete tier"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>

                      {colorMenuTierId === tier.id && (
                        <div className="absolute top-1/2 right-12 z-30 grid -translate-y-1/2 grid-cols-3 gap-1.5 rounded-xl border border-white/[0.12] bg-[#0e121b]/95 p-2 shadow-2xl shadow-black/80 backdrop-blur-xl">
                          {TIER_COLOR_PRESETS.map((preset) => (
                            <button
                              key={preset}
                              onClick={() => {
                                onUpdateTier({ ...tier, color: preset });
                                setColorMenuTierId(null);
                              }}
                              className={`h-6 w-6 rounded-full border-2 transition hover:scale-110 ${
                                tier.color === preset ? 'border-white' : 'border-transparent'
                              }`}
                              style={{ backgroundColor: preset }}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Unranked / Unscored Pool (sticky 3-column right sidebar on xl+) */}
          <aside className="silver-top-hairline flex flex-col overflow-hidden rounded-2xl border border-white/[0.1] bg-[#0b0e16]/94 p-2.5 shadow-[0_24px_60px_-24px_rgba(0,0,0,0.92)] xl:sticky xl:top-[120px] xl:max-h-[calc(100vh-140px)] xl:w-[414px] xl:shrink-0">
            <div className="mb-2 flex shrink-0 items-center justify-between border-b border-white/[0.06] px-1.5 pb-2">
              <div className="flex items-center gap-2">
                <h3
                  className="text-xs font-bold uppercase tracking-[0.12em] text-slate-300"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {mode === 'anilist_score' ? 'Unrated Pool' : 'Unranked Pool'}
                </h3>
                <span
                  className="rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-semibold"
                  style={{
                    borderColor: 'var(--sl-accent-border)',
                    backgroundColor: 'var(--sl-accent-bg)',
                    color: 'var(--sl-accent-soft)',
                  }}
                >
                  {unrankedItems.length}
                </span>
              </div>
              {items.length === 0 && !readOnly && (
                <button
                  onClick={onOpenImport}
                  className="text-xs font-medium hover:underline"
                  style={{ color: 'var(--sl-accent-soft)' }}
                >
                  Import →
                </button>
              )}
            </div>
            <div className="flex-1 overflow-y-auto overscroll-y-contain">
              <SortableContext
                items={unrankedItems.map((i) => i.id)}
                strategy={rectSortingStrategy}
              >
                <DroppableRowContainer
                  id={UNRANKED_ID}
                  isDropTarget={Boolean(
                    activeId &&
                      hoveredContainer === UNRANKED_ID &&
                      dragOriginContainerRef.current !== UNRANKED_ID,
                  )}
                  emptyLabel="No unranked anime here. Drag items back to unrank them or import an AniList list."
                >
                  {unrankedItems.map((item) => (
                    <SortableAnimeCard
                      key={item.id}
                      item={item}
                      onDelete={onDeleteItem}
                      onInspect={setInspectedItem}
                      readOnly={readOnly}
                      showScore={mode === 'anilist_score'}
                      dropFx={dropFx}
                    />
                  ))}
                </DroppableRowContainer>
              </SortableContext>
            </div>
          </aside>
        </div>

        <DragOverlay dropAnimation={null}>
          {activeItem ? (
            <AnimeCard
              item={activeItem}
              overlay
              showScore={mode === 'anilist_score'}
            />
          ) : null}
        </DragOverlay>
      </DndContext>

      <RouletteModal
        isOpen={rouletteOpen}
        onClose={() => setRouletteOpen(false)}
        unrankedItems={unrankedItems}
        tiers={tiers}
        onAssignTier={(itemId, tierId) => handleAssignItemToTier(itemId, tierId)}
        readOnly={readOnly}
      />

      <CardInspectModal
        item={inspectedItem}
        tiers={tiers}
        onClose={() => setInspectedItem(null)}
        onAssignTier={handleAssignItemToTier}
        onDelete={onDeleteItem}
        readOnly={readOnly}
      />
    </div>
  );
}
