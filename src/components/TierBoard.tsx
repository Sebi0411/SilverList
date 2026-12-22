import { memo, useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  KeyboardSensor,
  pointerWithin,
  rectIntersection,
  useSensor,
  useSensors,
  useDndContext,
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
  Gamepad2,
  MoreVertical,
  SlidersHorizontal,
} from 'lucide-react';
import type { ListMode, TierItem, TierRow } from '../types';
import {
  CARD_SIZE_CLASSES,
  CARD_SIZE_LABELS,
  CARD_SIZE_ORDER,
  getTierKanji,
  WATCH_STATUS_BADGES,
  type CardSize,
  type CardTitleMode,
} from '../lib/cardDisplay';
import { RouletteModal } from './RouletteModal';
import { CardInspectModal } from './CardInspectModal';
import { HoloCard } from './HoloCard';
import { CoverImage } from './CoverImage';
import { TierColorPicker } from './TierColorPicker';
import { isDarkHexColor } from '../lib/colorUtils';
import { AniListSearchInput } from './AniListSearchInput';
import type { AniListSearchResult } from '../lib/storage';
import { emitCanvasBurst } from '../lib/canvasFx';
import { playTierDrop } from '../lib/wheelSound';
import { moveItemsToTiers } from '../lib/games';

const UNRANKED_ID = '__unranked__';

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
  /** Pauses updates from other people until the returned function is called. */
  onHoldUpdates: () => () => void;
  onDeleteItem: (itemId: string) => void;
  onAddTier: () => void;
  onUpdateTier: (tier: TierRow) => void;
  onDeleteTier: (tierId: string) => void;
  onReorderTier: (tierId: string, direction: 'up' | 'down') => void;
  onAutoArrangeByScore: () => void;
  onOpenImport: () => void;
  onOpenGames: () => void;
  onAddAnime?: (anime: AniListSearchResult) => Promise<void> | void;
  cardSize: CardSize;
  cardTitleMode: CardTitleMode;
  showScoreBadge: boolean;
  showStatusBadge: boolean;
  onChangeCardSize: (size: CardSize) => void;
  onChangeCardTitleMode: (mode: CardTitleMode) => void;
  onToggleScoreBadge: () => void;
  onToggleStatusBadge: () => void;
  readOnly?: boolean;
}

// Memoized: a drag re-renders every sortable wrapper, but the card inside rarely changes.
const AnimeCard = memo(function AnimeCard({
  item,
  overlay = false,
  onDelete,
  onInspect,
  readOnly,
  showScore = true,
  showStatus = false,
  cardSize = 'normal',
  titleMode = 'always',
  accentColor,
  dropFx,
  isTopTier = false,
  disableHolo = false,
  fillWidth = false,
}: {
  item: TierItem;
  overlay?: boolean;
  onDelete?: (id: string) => void;
  onInspect?: (item: TierItem) => void;
  readOnly?: boolean;
  showScore?: boolean;
  showStatus?: boolean;
  cardSize?: CardSize;
  titleMode?: CardTitleMode;
  accentColor?: string;
  dropFx?: DropFxState | null;
  isTopTier?: boolean;
  disableHolo?: boolean;
  fillWidth?: boolean;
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
  const statusBadge =
    showStatus && item.watch_status
      ? WATCH_STATUS_BADGES[item.watch_status.toLowerCase()]
      : undefined;

  const cardInner = (
    <div
      onClick={!overlay && onInspect ? () => onInspect(item) : undefined}
      className={`group anime-card-frame relative shrink-0 overflow-hidden rounded-xl border-2 bg-[#0d111b] ${
        fillWidth
          ? 'aspect-[112/154] w-full'
          : CARD_SIZE_CLASSES[cardSize].fixed
      } ${dropAnimClass} ${
        overlay
          ? 'scale-105 rotate-2 border-white/90 ring-2'
          : isTopTier
            ? 's-tier-card-rim hover:z-20'
            : 'border-white/[0.14] hover:z-20'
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
      <CoverImage
        src={item.cover_url}
        small
        alt={item.title}
        className="h-full w-full object-cover select-none"
        draggable={false}
        loading="lazy"
        decoding="async"
        fallback={
          <div className="flex h-full w-full items-center justify-center bg-slate-800/90 p-1.5 text-center text-[11px] text-slate-300">
            {item.title}
          </div>
        }
      />

      {/* Score badge (toggleable in Display menu) */}
      {showScore && item.user_score > 0 && (
        <div className="absolute top-1.5 left-1.5 flex items-center gap-0.5 rounded-md border border-amber-300/35 bg-[#05070c]/92 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
          <Star className="h-2.5 w-2.5 fill-amber-400 text-amber-400" />
          {item.user_score}
        </div>
      )}

      {/* Watch status badge (toggleable in Display menu; hidden on hover when delete button shows) */}
      {statusBadge && (
        <div
          className={`pointer-events-none absolute top-1.5 right-1.5 rounded border px-1 py-0.5 font-mono text-[8.5px] leading-none font-extrabold tracking-wide ${statusBadge.className} ${
            !overlay && !readOnly && onDelete ? 'group-hover:hidden' : ''
          }`}
        >
          {statusBadge.label}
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
          className="card-delete-btn absolute top-1.5 right-1.5 z-30 hidden rounded-md border border-white/15 bg-[#05070c]/92 p-1 text-slate-300 transition-colors hover:border-rose-400/50 hover:bg-rose-600 hover:text-white group-hover:block"
          title="Remove anime"
        >
          <X className="h-3 w-3" />
        </button>
      )}

      {/* Bottom title overlay (-inset-x-px -bottom-px prevents subpixel poster bleed on hover scale) */}
      <div
        className={`pointer-events-none absolute -inset-x-px -bottom-px bg-gradient-to-t from-[#04060b] via-[#04060b]/82 to-transparent px-1 pt-7 pb-1.5 sm:px-1.5 sm:pb-2 ${
          !overlay && titleMode === 'hover'
            ? 'opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100'
            : ''
        }`}
      >
        <p
          className={`line-clamp-2 text-center font-semibold break-words text-slate-100 [text-shadow:0_1px_2px_rgba(0,0,0,0.95)] ${CARD_SIZE_CLASSES[cardSize].title}`}
        >
          {item.title}
        </p>
      </div>
    </div>
  );

  // S-tier cards get real 3D cursor-tracked perspective tilt (paused while dragging for 120fps)
  if (isTopTier && !overlay) {
    return (
      <HoloCard intensity={12} disabled={disableHolo} className="rounded-xl">
        {cardInner}
      </HoloCard>
    );
  }

  return cardInner;
});

/** Re-measures the drop targets when the drag preview moves cards, instead of on a timer. */
function MeasureOnReorder({ dragItems }: { dragItems: TierItem[] | null }) {
  const { droppableContainers, measureDroppableContainers } = useDndContext();
  const measureAll = useEffectEvent(() =>
    measureDroppableContainers(droppableContainers.getEnabled().map((c) => c.id)),
  );
  useEffect(() => {
    if (!dragItems) return;
    measureAll();
    // Rows animate their height for 200ms, so measure once more when they have settled.
    const timer = window.setTimeout(() => measureAll(), 250);
    return () => window.clearTimeout(timer);
  }, [dragItems]);

  // The pool is sticky, so scrolling the page moves it relative to the rows.
  const dragging = dragItems !== null;
  useEffect(() => {
    if (!dragging) return;
    let timer: number | null = null;
    const onScroll = () => {
      timer ??= window.setTimeout(() => {
        timer = null;
        measureAll();
      }, 150);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [dragging]);
  return null;
}

function SortableAnimeCard({
  item,
  onInspect,
  readOnly,
  fillWidth = false,
  children,
}: {
  item: TierItem;
  onInspect: (item: TierItem) => void;
  readOnly?: boolean;
  fillWidth?: boolean;
  children: React.ReactNode;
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

  return (
    <div
      ref={setNodeRef}
      data-anime-card-id={item.id}
      style={style}
      {...attributes}
      {...listeners}
      aria-disabled={false}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && e.target === e.currentTarget && !isDragging) onInspect(item);
        else listeners?.onKeyDown?.(e);
      }}
      className={`relative rounded-xl outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-white ${fillWidth ? 'w-full' : ''} ${
        isDragging ? 'rounded-xl outline-2 outline-dashed outline-white/25 -outline-offset-2' : ''
      } ${readOnly ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing'}`}
    >
      {children}
    </div>
  );
}

function DroppableRowContainer({
  id,
  children,
  emptyLabel,
  emptyContent,
  accentColor,
  isDropTarget = false,
  asGrid = false,
  cardSize = 'normal',
}: {
  id: string;
  children: React.ReactNode;
  emptyLabel: string;
  emptyContent?: React.ReactNode;
  accentColor?: string;
  isDropTarget?: boolean;
  asGrid?: boolean;
  cardSize?: CardSize;
}) {
  const { setNodeRef } = useDroppable({ id });
  const hasChildren = Array.isArray(children) ? children.length > 0 : Boolean(children);
  const sizeTokens = CARD_SIZE_CLASSES[cardSize];

  const baseGradient = accentColor
    ? `linear-gradient(90deg, color-mix(in srgb, ${accentColor} 16%, transparent) 0%, color-mix(in srgb, ${accentColor} 6.5%, transparent) 42%, color-mix(in srgb, ${accentColor} 1.5%, transparent) 75%, transparent 96%)`
    : undefined;

  return (
    <div
      ref={setNodeRef}
      className={
        asGrid
          ? `grid min-h-[120px] flex-1 ${sizeTokens.poolGrid} content-start gap-2 p-2 [contain:layout_style] transition-[background-color,box-shadow] duration-200 sm:gap-2.5 sm:p-2.5`
          : `flex flex-1 flex-wrap items-center gap-1.5 p-1.5 [contain:layout_style] transition-[background-color,box-shadow,min-height] duration-200 sm:gap-2.5 sm:p-2.5 ${
              hasChildren ? sizeTokens.fullRowMinH : sizeTokens.emptyRowMinH
            }`
      }
      style={{
        backgroundColor: isDropTarget ? 'var(--sl-accent-bg)' : 'transparent',
        backgroundImage: baseGradient,
        boxShadow: isDropTarget ? 'inset 0 0 0 1px var(--sl-accent-border)' : 'none',
      }}
    >
      {children}
      {!hasChildren &&
        (emptyContent ?? (
          <span
            className={`px-2 text-xs tracking-wide text-slate-500/90 select-none ${
              asGrid ? 'col-span-full' : ''
            }`}
          >
            {emptyLabel}
          </span>
        ))}
    </div>
  );
}

interface CardListProps {
  id: string;
  items: TierItem[];
  onDelete: (id: string) => void;
  onInspect: (item: TierItem) => void;
  readOnly: boolean;
  showScore: boolean;
  showStatus: boolean;
  cardSize: CardSize;
  titleMode: CardTitleMode;
  accentColor?: string;
  dropFx: DropFxState | null;
  isDropTarget: boolean;
  emptyLabel: string;
  isTopTier?: boolean;
  disableHolo?: boolean;
  asGrid?: boolean;
}

/** The cards of one tier row or of the pool. Re-renders only when its own cards or settings change. */
const CardList = memo(
  function CardList({
    id,
    items,
    onDelete,
    onInspect,
    readOnly,
    showScore,
    showStatus,
    cardSize,
    titleMode,
    accentColor,
    dropFx,
    isDropTarget,
    emptyLabel,
    isTopTier = false,
    disableHolo = false,
    asGrid = false,
  }: CardListProps) {
    // SortableContext re-renders all of its cards whenever this is a new array.
    const itemIds = useMemo(() => items.map((i) => i.id), [items]);
    const cards = useMemo(
      () =>
        items.map((item) => (
          <SortableAnimeCard
            key={item.id}
            item={item}
            onInspect={onInspect}
            readOnly={readOnly}
            fillWidth={asGrid}
          >
            <AnimeCard
              item={item}
              onDelete={onDelete}
              onInspect={onInspect}
              readOnly={readOnly}
              showScore={showScore}
              showStatus={showStatus}
              cardSize={cardSize}
              titleMode={titleMode}
              accentColor={accentColor}
              dropFx={dropFx?.id === item.id ? dropFx : null}
              isTopTier={isTopTier}
              disableHolo={disableHolo}
              fillWidth={asGrid}
            />
          </SortableAnimeCard>
        )),
      [
        items,
        onDelete,
        onInspect,
        readOnly,
        showScore,
        showStatus,
        cardSize,
        titleMode,
        accentColor,
        dropFx,
        isTopTier,
        disableHolo,
        asGrid,
      ],
    );

    return (
      <SortableContext items={itemIds} strategy={rectSortingStrategy}>
        <DroppableRowContainer
          id={id}
          asGrid={asGrid}
          cardSize={cardSize}
          accentColor={accentColor}
          isDropTarget={isDropTarget}
          emptyLabel={emptyLabel}
        >
          {cards}
        </DroppableRowContainer>
      </SortableContext>
    );
  },
  // `items` is rebuilt for every row on each change, so compare its cards instead of the array.
  (prev, next) =>
    (Object.keys({ ...prev, ...next }) as (keyof CardListProps)[]).every((key) =>
      key === 'items'
        ? prev.items.length === next.items.length &&
          prev.items.every((item, i) => item === next.items[i])
        : Object.is(prev[key], next[key]),
    ),
);

function TierLabelInput({
  value,
  onCommit,
  darkBg = false,
}: {
  value: string;
  onCommit: (next: string) => void;
  darkBg?: boolean;
}) {
  const [draft, setDraft] = useState(value);
  const [prevValue, setPrevValue] = useState(value);

  if (prevValue !== value) {
    setPrevValue(value);
    setDraft(value);
  }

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
      className={`w-full resize-none bg-transparent text-center font-extrabold leading-none tracking-tight outline-none focus:rounded sm:leading-tight ${
        darkBg
          ? 'text-white placeholder:text-white/50 focus:bg-white/15'
          : 'text-zinc-950 placeholder:text-zinc-900/50 focus:bg-black/10'
      } ${isShort ? 'text-xl sm:text-3xl' : 'text-[11px] sm:text-lg'}`}
    />
  );
}

export function TierBoard({
  mode,
  tiers,
  items,
  onItemsChange,
  onHoldUpdates,
  onDeleteItem,
  onAddTier,
  onUpdateTier,
  onDeleteTier,
  onReorderTier,
  onAutoArrangeByScore,
  onOpenImport,
  onOpenGames,
  onAddAnime,
  cardSize,
  cardTitleMode,
  showScoreBadge,
  showStatusBadge,
  onChangeCardSize,
  onChangeCardTitleMode,
  onToggleScoreBadge,
  onToggleStatusBadge,
  readOnly = false,
}: TierBoardProps) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [overlayItem, setOverlayItem] = useState<TierItem | null>(null);
  const [dragItems, setDragItems] = useState<TierItem[] | null>(null);
  const [hoveredContainer, setHoveredContainer] = useState<string | null>(null);
  const [dragOriginContainer, setDragOriginContainer] = useState<string | null>(null);
  const [, setCollisionTick] = useState(0);
  const [search, setSearch] = useState('');
  const [unrankedSearch, setUnrankedSearch] = useState('');
  const [mobilePoolOpen, setMobilePoolOpen] = useState(false);
  const [rowMenuTierId, setRowMenuTierId] = useState<string | null>(null);
  const [displayMenuOpen, setDisplayMenuOpen] = useState(false);
  const displayMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!displayMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (displayMenuRef.current && !displayMenuRef.current.contains(e.target as Node)) {
        setDisplayMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDisplayMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [displayMenuOpen]);

  useEffect(() => {
    if (!rowMenuTierId) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest('[data-tier-row-menu]')) {
        setRowMenuTierId(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setRowMenuTierId(null);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [rowMenuTierId]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [colorMenuTierId, setColorMenuTierId] = useState<string | null>(null);
  const [colorAnchorEl, setColorAnchorEl] = useState<HTMLElement | null>(null);
  const [previewTierColor, setPreviewTierColor] = useState<{
    tierId: string;
    color: string;
  } | null>(null);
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
  const lastPointerPosRef = useRef<{ x: number; y: number } | null>(null);

  const PREVIEW_DEBOUNCE_MS = 50;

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

  // A drag works on a copy of the list, so a friend's change must not land until it ends.
  useEffect(() => (activeId ? onHoldUpdates() : undefined), [activeId, onHoldUpdates]);

  const effectiveItems = dragItems ?? items;
  const tierIdSet = useMemo(() => new Set(tiers.map((t) => t.id)), [tiers]);
  const existingAniListIds = useMemo(
    () => new Set(items.map((i) => i.anilist_id).filter((id) => id > 0)),
    [items],
  );

  // O(1) lookup map of itemId -> containerId so collisionDetection never does O(N^2) scans
  const itemContainerMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of effectiveItems) {
      map.set(item.id, item.tier_id && tierIdSet.has(item.tier_id) ? item.tier_id : UNRANKED_ID);
    }
    return map;
  }, [effectiveItems, tierIdSet]);

  const handleInspectItem = useCallback((item: TierItem) => {
    setInspectedItem(item);
  }, []);

  // Same function on every render, so a drop doesn't re-render all cards.
  const onDeleteItemRef = useRef(onDeleteItem);
  useEffect(() => {
    onDeleteItemRef.current = onDeleteItem;
  }, [onDeleteItem]);
  const handleDeleteItem = useCallback((id: string) => onDeleteItemRef.current(id), []);

  const triggerDropFx = (itemId: string, targetTierId: string | null) => {
    if (!targetTierId) {
      playTierDrop('unrank');
      return;
    }
    const tierIndex = tiers.findIndex((t) => t.id === targetTierId);
    if (tierIndex === -1) return;
    const tier = tiers[tierIndex];
    const kind: DropFxState['kind'] =
      tierIndex === 0
        ? 'top'
        : tierIndex === tiers.length - 1 && tiers.length > 2
          ? 'bottom'
          : 'normal';

    playTierDrop(kind);

    if (dropFxTimerRef.current !== null) {
      window.clearTimeout(dropFxTimerRef.current);
    }
    setDropFx({ id: itemId, kind, color: tier.color });
    dropFxTimerRef.current = window.setTimeout(
      () => setDropFx(null),
      kind === 'top' ? 1400 : kind === 'bottom' ? 450 : 1200,
    );

    // Fire foreground Canvas sparks ONLY for the highest (S) tier so lower tiers stay clean
    if (kind === 'top') {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          const safeId =
            typeof window.CSS?.escape === 'function' ? window.CSS.escape(itemId) : itemId;
          const el = document.querySelector(`[data-anime-card-id="${safeId}"]`);
          const rect = el?.getBoundingClientRect();
          const x = rect
            ? rect.left + rect.width / 2
            : lastPointerPosRef.current?.x ?? window.innerWidth * 0.42;
          const y = rect
            ? rect.top + rect.height / 2
            : lastPointerPosRef.current?.y ?? window.innerHeight * 0.35;
          emitCanvasBurst({
            x,
            y,
            color: tier.color,
            variant: 's-tier',
          });
        });
      });
    }
  };

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
      // Enter opens a card, so only Space picks it up.
      keyboardCodes: { start: ['Space'], cancel: ['Escape'], end: ['Space', 'Enter', 'Tab'] },
    }),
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
        grouped.get(key)!.push(item);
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
        const [movingOrig] = sourceList.splice(movingIdx, 1);
        const movingItem: TierItem = { ...movingOrig, tier_id: targetTierId };

        const overIdx = targetList.findIndex((i) => i.id === overId);
        if (overIdx === -1) {
          targetList.push(movingItem);
        } else {
          targetList.splice(overIdx, 0, movingItem);
        }
      }

      // Preserve original object references for untouched items so memoized cards skip re-renders!
      const updated: TierItem[] = [];
      for (const [, list] of grouped.entries()) {
        list.forEach((item, idx) => {
          updated.push(item.position === idx ? item : { ...item, position: idx });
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
      // Test the few rows first, then only the cards in the row under the pointer.
      const pointerCollisions = pointerWithin({
        ...args,
        droppableContainers: args.droppableContainers.filter(
          (c) => c.id === UNRANKED_ID || tierIdSet.has(String(c.id)),
        ),
      });
      let rawCollisions: Collision[];

      if (pointerCollisions.length > 0) {
        const hitRows = new Set(pointerCollisions.map((c) => String(c.id)));
        const [cardHit] = pointerWithin({
          ...args,
          droppableContainers: args.droppableContainers.filter((c) =>
            hitRows.has(itemContainerMap.get(String(c.id)) ?? ''),
          ),
        });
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
              if (itemContainerMap.get(cid) !== containerId) continue;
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

      if (args.pointerCoordinates) {
        lastPointerPosRef.current = {
          x: args.pointerCoordinates.x,
          y: args.pointerCoordinates.y,
        };
      }

      const rawTopId = rawCollisions[0] ? String(rawCollisions[0].id) : null;
      latestRawOverIdRef.current = rawTopId;
      latestRawContainerRef.current = rawTopId
        ? rawTopId === UNRANKED_ID || tierIdSet.has(rawTopId)
          ? rawTopId
          : (itemContainerMap.get(rawTopId) ?? null)
        : null;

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
    [tierIdSet, itemContainerMap],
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

  const handleDragStart = (event: DragStartEvent) => {
    const id = String(event.active.id);
    clearDragTimers();
    const originContainer = findContainerIn(id, items);
    dragOriginContainerRef.current = originContainer;
    setDragOriginContainer(originContainer);
    stableCollisionRef.current = null;
    latestRawOverIdRef.current = id;
    latestRawContainerRef.current = originContainer;
    setHoveredContainer(originContainer);
    setOverlayItem(items.find((i) => i.id === id) ?? null);
    setDragItems(items);
    setActiveId(id);
  };

  const handleDragMove = () => {
    const next = latestRawContainerRef.current;
    setHoveredContainer((prev) => (prev === next ? prev : next));
  };

  // Live cross-tier drop-position preview for Tier rows (S–F).
  // Skip live 40+ card reflow inside Unranked Pool when dragging into it from a tier
  // so hovering back into Unranked stays 120fps instant (commits cleanly on drop).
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
      if (targetContainer === UNRANKED_ID && sourceContainer !== UNRANKED_ID) {
        return prev;
      }
      if (sourceContainer === targetContainer && overId !== targetContainer) {
        return prev;
      }
      return computeReorderedItems(current, draggedId, overId) ?? prev;
    });
  };

  const handleDragCancel = (_event: DragCancelEvent) => {
    clearDragTimers();
    dragOriginContainerRef.current = null;
    setDragOriginContainer(null);
    stableCollisionRef.current = null;
    latestRawOverIdRef.current = null;
    latestRawContainerRef.current = null;
    setHoveredContainer(null);
    setOverlayItem(null);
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
    setDragOriginContainer(null);
    stableCollisionRef.current = null;
    latestRawOverIdRef.current = null;
    latestRawContainerRef.current = null;
    setHoveredContainer(null);
    setOverlayItem(null);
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
    onItemsChange(moveItemsToTiers(items, tiers, [{ itemId, tierId: targetTierId }]));
    triggerDropFx(itemId, targetTierId);
  };

  const unrankedItems = useMemo(
    () => itemsByContainer.get(UNRANKED_ID) ?? [],
    [itemsByContainer],
  );

  const unrankedQuery = unrankedSearch.trim();
  const visibleUnrankedItems = useMemo(() => {
    const q = unrankedQuery.toLowerCase();
    if (!q) return unrankedItems;
    return unrankedItems.filter((item) => item.title.toLowerCase().includes(q));
  }, [unrankedItems, unrankedQuery]);

  return (
    <div className="space-y-4">
      {/* Toolbar — Manga Panel Frame */}
      <div className="manga-panel silver-top-hairline flex flex-col gap-2.5 rounded-xl p-2.5 sm:p-3 lg:flex-row lg:flex-wrap lg:items-center lg:justify-between lg:gap-3">
        <div className="flex w-full flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-2.5 lg:w-auto lg:flex-1">
          {!readOnly && onAddAnime && (
            <AniListSearchInput
              inputId="tierboard-anilist-search"
              variant="add"
              onSelectAnime={onAddAnime}
              isAlreadyAdded={(id) => existingAniListIds.has(id)}
              addedBadgeLabel="In list"
              placeholder="Add anime from AniList..."
              className="w-full sm:min-w-[230px] sm:flex-1 lg:max-w-xs"
            />
          )}

          <div className="flex w-full items-center gap-2 sm:w-auto sm:flex-1">
            <div className="relative min-w-0 flex-1 lg:max-w-[230px]">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                placeholder="Filter this list..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full rounded-lg border-2 border-white/[0.1] bg-[#05070c] py-2 pr-3 pl-9 text-sm text-slate-100 placeholder:text-slate-500 outline-none transition focus:border-white/35"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="shrink-0 rounded-lg border-2 border-white/[0.1] bg-[#05070c] px-2.5 py-2 text-xs text-slate-200 outline-none transition focus:border-white/35 sm:px-3 sm:text-sm"
            >
              <option value="all">All Statuses</option>
              <option value="completed">Completed</option>
              <option value="current">Watching</option>
              <option value="paused">Paused</option>
              <option value="dropped">Dropped</option>
              <option value="planning">Planning</option>
            </select>

            <span className="hidden shrink-0 rounded border border-white/[0.1] bg-white/[0.04] px-2.5 py-1 font-mono text-xs font-semibold text-slate-300 sm:inline-flex">
              {filteredItems.length} / {items.length} anime
            </span>

            {/* Display Settings Popover (Card Size + Score/Status Badges) */}
            <div className="relative shrink-0" ref={displayMenuRef}>
              <button
                type="button"
                onClick={() => setDisplayMenuOpen((o) => !o)}
                aria-expanded={displayMenuOpen}
                aria-label="Card display settings"
                title="Card size & badges"
                className={`inline-flex items-center gap-1.5 rounded-lg border-2 px-2.5 py-2 text-xs font-semibold transition ${
                  displayMenuOpen
                    ? 'accent-chip-active'
                    : 'border-white/[0.1] bg-[#05070c] text-slate-300 hover:border-white/30 hover:text-white'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Display</span>
              </button>

              {displayMenuOpen && (
                <div className="manga-panel silver-top-hairline absolute top-full right-0 z-40 mt-2 w-60 space-y-3 rounded-xl p-3.5 shadow-2xl sm:left-0 sm:right-auto">
                  <div>
                    <div className="mb-1.5 flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        Card Size
                      </span>
                      <span
                        className="font-mono text-[11px] font-bold"
                        style={{ color: 'var(--sl-accent-soft)' }}
                      >
                        {CARD_SIZE_LABELS[cardSize]}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={2}
                      step={1}
                      value={CARD_SIZE_ORDER.indexOf(cardSize)}
                      onChange={(e) => {
                        const next = CARD_SIZE_ORDER[Number(e.target.value)] ?? 'normal';
                        onChangeCardSize(next);
                      }}
                      aria-label="Card size"
                      className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-white/15 accent-sky-400"
                    />
                    <div className="mt-1 flex justify-between text-[10px] text-slate-500">
                      <span>Compact</span>
                      <span>Normal</span>
                      <span>Large</span>
                    </div>
                  </div>

                  <div className="space-y-2 border-t border-white/[0.08] pt-2.5">
                    <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Card Titles
                    </span>
                    <div className="grid grid-cols-2 gap-1 rounded-lg border border-white/[0.08] bg-[#06080d] p-0.5">
                      {(
                        [
                          { id: 'always', label: 'Always on' },
                          { id: 'hover', label: 'On hover' },
                        ] as { id: CardTitleMode; label: string }[]
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => onChangeCardTitleMode(opt.id)}
                          aria-pressed={cardTitleMode === opt.id}
                          className={`rounded-md px-2 py-1.5 text-[11px] font-bold transition ${
                            cardTitleMode === opt.id
                              ? 'accent-tab-active border'
                              : 'border border-transparent text-slate-400 hover:text-slate-100'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2 border-t border-white/[0.08] pt-2.5">
                    <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Card Badges
                    </span>
                    <button
                      type="button"
                      onClick={onToggleScoreBadge}
                      aria-pressed={showScoreBadge}
                      className="flex w-full items-center justify-between rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/[0.07]"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <Star className="h-3.5 w-3.5 text-amber-400" />
                        AniList Score
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                          showScoreBadge
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-white/[0.06] text-slate-500'
                        }`}
                      >
                        {showScoreBadge ? 'ON' : 'OFF'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={onToggleStatusBadge}
                      aria-pressed={showStatusBadge}
                      className="flex w-full items-center justify-between rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/[0.07]"
                    >
                      <span>Watch Status</span>
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                          showStatusBadge
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-white/[0.06] text-slate-500'
                        }`}
                      >
                        {showStatusBadge ? 'ON' : 'OFF'}
                      </span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="flex w-full flex-wrap items-center gap-1.5 sm:gap-2 lg:w-auto">
          {items.length > 0 && (
            <button
              onClick={onOpenGames}
              className="accent-tab-active inline-flex flex-1 items-center justify-center rounded-lg border px-2.5 py-2 text-xs font-bold transition hover:brightness-115 active:scale-[0.97] sm:kinetic-skew sm:flex-none sm:px-4 sm:text-sm"
              title="Play a game with this list"
            >
              <span className="inline-flex items-center gap-1.5 sm:kinetic-unskew sm:gap-2">
                <Gamepad2 className="h-4 w-4 shrink-0" />
                <span>Games</span>
              </span>
            </button>
          )}
          {unrankedItems.length > 0 && (
            <button
              onClick={() => setRouletteOpen(true)}
              className="inline-flex flex-1 items-center justify-center rounded-lg border-2 border-white/[0.15] bg-white/[0.05] px-2.5 py-2 text-xs font-bold text-slate-100 transition hover:border-white/35 hover:bg-white/[0.1] sm:kinetic-skew sm:flex-none sm:px-4 sm:text-sm"
              title="Spin a random anime from your Unranked Pool"
            >
              <span className="inline-flex items-center gap-1.5 sm:kinetic-unskew sm:gap-2">
                <Dices className="h-4 w-4 shrink-0" style={{ color: 'var(--sl-accent-soft)' }} />
                <span>Roulette</span>
              </span>
            </button>
          )}
          {mode === 'anilist_score' && !readOnly && (
            <button
              onClick={onAutoArrangeByScore}
              className="inline-flex flex-1 items-center justify-center rounded-lg border-2 border-white/[0.15] bg-white/[0.05] px-2.5 py-2 text-xs font-bold text-slate-100 transition hover:border-white/35 hover:bg-white/[0.1] sm:kinetic-skew sm:flex-none sm:px-4 sm:text-sm"
              title="Re-arrange by Score"
            >
              <span className="inline-flex items-center gap-1.5 sm:kinetic-unskew sm:gap-2">
                <RotateCcw className="h-4 w-4 shrink-0" style={{ color: 'var(--sl-accent-soft)' }} />
                <span className="sm:hidden">Score</span>
                <span className="hidden sm:inline">Re-arrange by Score</span>
              </span>
            </button>
          )}
          {!readOnly && (
            <>
              <button
                onClick={onAddTier}
                className="inline-flex flex-1 items-center justify-center rounded-lg border-2 border-white/[0.15] bg-white/[0.05] px-2.5 py-2 text-xs font-bold text-slate-100 transition hover:border-white/35 hover:bg-white/[0.1] sm:kinetic-skew sm:flex-none sm:px-4 sm:text-sm"
              >
                <span className="inline-flex items-center gap-1.5 sm:kinetic-unskew sm:gap-2">
                  <Plus className="h-4 w-4 shrink-0" style={{ color: 'var(--sl-accent-soft)' }} />
                  <span className="sm:hidden">Tier</span>
                  <span className="hidden sm:inline">Add Tier</span>
                </span>
              </button>
              <button
                onClick={onOpenImport}
                className="accent-tab-active inline-flex flex-1 items-center justify-center rounded-lg border px-2.5 py-2 text-xs font-bold transition hover:brightness-115 active:scale-[0.97] sm:kinetic-skew sm:flex-none sm:px-4 sm:text-sm"
              >
                <span className="inline-flex items-center gap-1.5 sm:kinetic-unskew sm:gap-2">
                  <Download className="h-4 w-4 shrink-0" />
                  <span className="sm:hidden">Import</span>
                  <span className="hidden sm:inline">Import AniList</span>
                </span>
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
        <MeasureOnReorder dragItems={dragItems} />
        <div
          data-board-dragging={activeId ? 'true' : undefined}
          className="flex flex-col gap-5 xl:flex-row xl:items-start"
        >
          {/* Tier Rows — Stark Manga Panel (overflow-x-clip keeps sticky mobile tier labels working) */}
          <div className="manga-panel silver-top-hairline min-w-0 flex-1 overflow-x-clip rounded-xl">
            {tiers.map((tier, index) => {
              const tierItems = itemsByContainer.get(tier.id) ?? [];
              const kanjiMark = getTierKanji(tier.label, index);
              const displayColor =
                previewTierColor?.tierId === tier.id ? previewTierColor.color : tier.color;
              const darkPlaque = isDarkHexColor(displayColor);
              const isFirst = index === 0;
              const isLast = index === tiers.length - 1;
              return (
                <div
                  key={tier.id}
                  data-tier-row={tier.id}
                  className="group/row flex border-b-2 border-white/[0.08] last:border-b-0"
                >
                  {/* Bold Edo Woodblock Tier Plaque — narrow & top-pinned on mobile */}
                  <div
                    className={`tier-plaque relative flex w-12 shrink-0 flex-col items-center justify-start px-1 py-2 text-center sm:w-32 sm:justify-center sm:px-2 ${
                      tierItems.length === 0 ? 'sm:py-2' : 'sm:py-3'
                    } ${
                      isFirst ? 'rounded-tl-[10px]' : ''
                    } ${isLast ? 'rounded-bl-[10px]' : ''} ${
                      isFirst && dropFx?.kind === 'top' ? 's-plaque-celebrate' : ''
                    }`}
                    style={{ backgroundColor: displayColor }}
                  >
                    <div
                      className={`pointer-events-none absolute inset-0 overflow-hidden ${
                        isFirst ? 'rounded-tl-[10px]' : ''
                      } ${isLast ? 'rounded-bl-[10px]' : ''}`}
                    >
                      <div className="tier-lacquer-grain absolute inset-0" />
                      {/* Giant ghosted brush-calligraphy kanji stamp behind the tier label */}
                      <span
                        aria-hidden="true"
                        style={{ fontFamily: 'var(--font-brush-jp)' }}
                        className={`absolute top-[64%] left-1/2 -translate-x-1/2 -translate-y-1/2 text-[38px] leading-none font-bold select-none sm:top-1/2 sm:text-[96px] ${
                          darkPlaque ? 'text-white/[0.11]' : 'text-black/[0.09]'
                        }`}
                      >
                        {kanjiMark}
                      </span>
                    </div>
                    <div className="relative z-10 flex w-full flex-col items-center max-sm:sticky max-sm:top-3">
                      {readOnly ? (
                        <span
                          style={{ fontFamily: 'var(--font-display)' }}
                          className={`font-black leading-tight tracking-tight ${
                            darkPlaque ? 'text-white' : 'text-zinc-950'
                          } ${
                            tier.label.trim().length <= 3
                              ? 'text-xl sm:text-4xl'
                              : 'text-[11px] sm:text-lg'
                          }`}
                        >
                          {tier.label}
                        </span>
                      ) : (
                        <TierLabelInput
                          value={tier.label}
                          darkBg={darkPlaque}
                          onCommit={(label) => onUpdateTier({ ...tier, label })}
                        />
                      )}
                      <span
                        className={`text-[11px] leading-none font-extrabold tracking-tight tabular-nums sm:mt-1 sm:text-[13px] ${
                          darkPlaque ? 'text-white/85' : 'text-zinc-950/85'
                        }`}
                      >
                        <span>{tierItems.length}</span>
                        <span className="hidden sm:inline">
                          {' '}
                          {tierItems.length === 1 ? 'show' : 'shows'}
                        </span>
                      </span>
                    </div>
                  </div>

                  {/* Droppable Anime Cards Area */}
                  <CardList
                    id={tier.id}
                    items={tierItems}
                    onDelete={handleDeleteItem}
                    onInspect={handleInspectItem}
                    readOnly={readOnly}
                    showScore={showScoreBadge}
                    showStatus={showStatusBadge}
                    cardSize={cardSize}
                    titleMode={cardTitleMode}
                    accentColor={displayColor}
                    dropFx={dropFx}
                    isTopTier={index === 0}
                    disableHolo={index === 0 && Boolean(activeId)}
                    isDropTarget={Boolean(
                      activeId && hoveredContainer === tier.id && dragOriginContainer !== tier.id,
                    )}
                    emptyLabel={
                      mode === 'anilist_score' && tier.score_min !== null
                        ? `No anime rated ${tier.score_min}${tier.score_max !== tier.score_min ? `–${tier.score_max}` : ''}`
                        : 'Drag anime here'
                    }
                  />

                  {/* Row Controls — single "⋯" menu on mobile, vertical rail on desktop */}
                  {!readOnly && (
                    <div
                      data-tier-row-menu
                      className="relative flex w-7 shrink-0 flex-col items-center justify-start border-l border-white/[0.06] bg-[#080a10]/65 py-1.5 sm:w-10 sm:justify-center sm:gap-1"
                    >
                      {/* Mobile overflow trigger */}
                      <button
                        type="button"
                        onClick={() =>
                          setRowMenuTierId((cur) => (cur === tier.id ? null : tier.id))
                        }
                        aria-label={`Tier ${tier.label} actions`}
                        aria-expanded={rowMenuTierId === tier.id}
                        className="rounded-md p-1 text-slate-400 transition hover:bg-white/[0.08] hover:text-white sm:hidden"
                      >
                        <MoreVertical className="h-4 w-4" />
                      </button>

                      {rowMenuTierId === tier.id && (
                        <div className="manga-panel silver-top-hairline absolute top-8 right-1 z-40 w-40 rounded-xl p-1 shadow-2xl sm:hidden">
                          <button
                            type="button"
                            disabled={index === 0}
                            onClick={() => {
                              setRowMenuTierId(null);
                              onReorderTier(tier.id, 'up');
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-slate-200 hover:bg-white/[0.07] disabled:opacity-35"
                          >
                            <ArrowUp className="h-3.5 w-3.5" /> Move up
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              const anchor = e.currentTarget.closest('[data-tier-row-menu]') as HTMLElement | null;
                              setRowMenuTierId(null);
                              setColorMenuTierId(tier.id);
                              setColorAnchorEl(anchor ?? e.currentTarget);
                              setPreviewTierColor(null);
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-slate-200 hover:bg-white/[0.07]"
                          >
                            <Palette className="h-3.5 w-3.5" /> Change color
                          </button>
                          <button
                            type="button"
                            disabled={index === tiers.length - 1}
                            onClick={() => {
                              setRowMenuTierId(null);
                              onReorderTier(tier.id, 'down');
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-slate-200 hover:bg-white/[0.07] disabled:opacity-35"
                          >
                            <ArrowDown className="h-3.5 w-3.5" /> Move down
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRowMenuTierId(null);
                              onDeleteTier(tier.id);
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-rose-300 hover:bg-rose-500/12"
                          >
                            <Trash2 className="h-3.5 w-3.5" /> Delete tier
                          </button>
                        </div>
                      )}

                      {/* Desktop vertical controls — always visible, Trash separated */}
                      <div className="hidden flex-col items-center gap-0.5 sm:flex">
                        <button
                          onClick={() => onReorderTier(tier.id, 'up')}
                          disabled={index === 0}
                          className="rounded-md p-1 text-slate-400 transition hover:bg-white/[0.08] hover:text-slate-100 disabled:opacity-25"
                          title="Move tier up"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            if (colorMenuTierId === tier.id) {
                              setColorMenuTierId(null);
                              setColorAnchorEl(null);
                              setPreviewTierColor(null);
                            } else {
                              setColorMenuTierId(tier.id);
                              setColorAnchorEl(e.currentTarget);
                              setPreviewTierColor(null);
                            }
                          }}
                          className={`rounded-md p-1 transition hover:bg-white/[0.08] hover:text-white ${
                            colorMenuTierId === tier.id
                              ? 'bg-white/[0.12] text-white'
                              : 'text-slate-400'
                          }`}
                          title="Change tier color"
                          aria-label={`Change color for tier ${tier.label}`}
                          aria-expanded={colorMenuTierId === tier.id}
                        >
                          <Palette className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => onReorderTier(tier.id, 'down')}
                          disabled={index === tiers.length - 1}
                          className="rounded-md p-1 text-slate-400 transition hover:bg-white/[0.08] hover:text-slate-100 disabled:opacity-25"
                          title="Move tier down"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <div className="mt-1.5 border-t border-white/[0.08] pt-1.5">
                          <button
                            onClick={() => onDeleteTier(tier.id)}
                            className="rounded-md p-1 text-slate-500 transition hover:bg-rose-500/15 hover:text-rose-400"
                            title="Delete tier"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Unranked / Unscored Pool — sticky sidebar on desktop, slide-up bottom drawer on mobile */}
          {!mobilePoolOpen && !activeId && (
            <button
              type="button"
              onClick={() => setMobilePoolOpen(true)}
              className="fixed right-4 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-30 inline-flex items-center gap-2 rounded-full border-2 bg-[#0a0e18]/96 px-4 py-2 text-xs font-extrabold text-slate-100 shadow-[0_10px_28px_rgba(0,0,0,0.85)] backdrop-blur-md transition active:scale-95 lg:bottom-4 xl:hidden"
              style={{ borderColor: 'var(--sl-accent-border)' }}
            >
              <span>{mode === 'anilist_score' ? 'Unrated Pool' : 'Unranked Pool'}</span>
              <span
                className="rounded-full border px-1.5 py-0.5 font-mono text-[10px] font-bold"
                style={{
                  borderColor: 'var(--sl-accent-border)',
                  backgroundColor: 'var(--sl-accent-bg)',
                  color: 'var(--sl-accent-soft)',
                }}
              >
                {unrankedItems.length}
              </span>
            </button>
          )}
          <aside
            className={`manga-panel silver-top-hairline flex flex-col overflow-hidden p-2.5 transition-transform duration-200 max-xl:fixed max-xl:inset-x-0 max-xl:bottom-[calc(4rem+env(safe-area-inset-bottom))] max-xl:z-30 max-xl:max-h-[58vh] max-xl:rounded-t-2xl max-xl:border-b-0 max-xl:shadow-[0_-18px_40px_rgba(0,0,0,0.88)] max-xl:lg:bottom-0 xl:sticky xl:top-[120px] xl:max-h-[calc(100vh-140px)] xl:w-[418px] xl:shrink-0 xl:rounded-xl ${
              mobilePoolOpen && !activeId
                ? 'max-xl:translate-y-0'
                : 'max-xl:pointer-events-none max-xl:translate-y-full'
            }`}
          >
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
                  {unrankedQuery
                    ? `${visibleUnrankedItems.length} / ${unrankedItems.length}`
                    : unrankedItems.length}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] text-slate-500 xl:hidden">Tap to rank • Hold to drag</span>
                {items.length === 0 && !readOnly && (
                  <button
                    onClick={onOpenImport}
                    className="text-xs font-medium hover:underline"
                    style={{ color: 'var(--sl-accent-soft)' }}
                  >
                    Import →
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setMobilePoolOpen(false)}
                  aria-label="Close unranked pool drawer"
                  className="rounded-lg p-1 text-slate-400 transition hover:bg-white/10 hover:text-white xl:hidden"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="mb-2 shrink-0 px-1">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  value={unrankedSearch}
                  onChange={(e) => setUnrankedSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape' && unrankedSearch) {
                      setUnrankedSearch('');
                    }
                  }}
                  placeholder={
                    mode === 'anilist_score' ? 'Search unrated anime...' : 'Search unranked anime...'
                  }
                  aria-label={
                    mode === 'anilist_score' ? 'Search unrated anime' : 'Search unranked anime'
                  }
                  className="w-full rounded-lg border-2 border-white/[0.1] bg-[#05070c] py-1.5 pr-8 pl-8 text-xs text-slate-100 placeholder:text-slate-500 outline-none transition focus:border-white/35"
                />
                {unrankedSearch && (
                  <button
                    type="button"
                    onClick={() => setUnrankedSearch('')}
                    className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-slate-400 transition hover:bg-white/10 hover:text-slate-100"
                    title="Clear search"
                    aria-label="Clear unranked search"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
            <div className="flex-1 overflow-y-auto overscroll-y-contain">
              <CardList
                id={UNRANKED_ID}
                asGrid
                items={visibleUnrankedItems}
                onDelete={handleDeleteItem}
                onInspect={handleInspectItem}
                readOnly={readOnly}
                showScore={showScoreBadge}
                showStatus={showStatusBadge}
                cardSize={cardSize}
                titleMode={cardTitleMode}
                dropFx={dropFx}
                isDropTarget={Boolean(
                  activeId &&
                    hoveredContainer === UNRANKED_ID &&
                    dragOriginContainer !== UNRANKED_ID,
                )}
                emptyLabel={
                  unrankedQuery
                    ? `No ${mode === 'anilist_score' ? 'unrated' : 'unranked'} anime match "${unrankedQuery}".`
                    : 'No unranked anime here. Add anime from AniList or import a list.'
                }
              />
            </div>
          </aside>
        </div>

        <DragOverlay dropAnimation={null}>
          {overlayItem ? (
            <div className="will-change-transform">
              <AnimeCard
                item={overlayItem}
                overlay
                showScore={showScoreBadge}
                showStatus={showStatusBadge}
                cardSize={cardSize}
                titleMode={cardTitleMode}
              />
            </div>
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

      {(() => {
        const activeColorTier = colorMenuTierId
          ? tiers.find((t) => t.id === colorMenuTierId) ?? null
          : null;
        if (!activeColorTier || readOnly) return null;
        return (
          <TierColorPicker
            tierLabel={activeColorTier.label}
            color={
              previewTierColor?.tierId === activeColorTier.id
                ? previewTierColor.color
                : activeColorTier.color
            }
            anchorEl={colorAnchorEl}
            onPreview={(hex) =>
              setPreviewTierColor({ tierId: activeColorTier.id, color: hex })
            }
            onCommit={(hex) => {
              setPreviewTierColor(null);
              if (hex.toLowerCase() !== activeColorTier.color.toLowerCase()) {
                onUpdateTier({ ...activeColorTier, color: hex });
              }
            }}
            onClose={() => {
              setColorMenuTierId(null);
              setColorAnchorEl(null);
              setPreviewTierColor(null);
            }}
          />
        );
      })()}
    </div>
  );
}
