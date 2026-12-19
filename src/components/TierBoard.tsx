import { useEffect, useMemo, useState } from 'react';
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
  type CollisionDetection,
  type DragEndEvent,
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
} from 'lucide-react';
import type { ListMode, TierItem, TierRow } from '../types';
import { TIER_COLOR_PRESETS } from '../lib/sampleData';

const UNRANKED_ID = '__unranked__';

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
  readOnly,
  showScore = true,
}: {
  item: TierItem;
  overlay?: boolean;
  onDelete?: (id: string) => void;
  readOnly?: boolean;
  showScore?: boolean;
}) {
  return (
    <div
      className={`group relative h-24 w-[72px] shrink-0 overflow-hidden rounded-lg border border-zinc-700/80 bg-zinc-900 shadow-md transition sm:h-28 sm:w-20 ${
        overlay ? 'scale-105 rotate-2 ring-2 ring-indigo-500 shadow-2xl' : 'hover:border-zinc-500'
      }`}
      title={`${item.title}${item.user_score > 0 ? ` • Score: ${item.user_score}/10` : ''}`}
    >
      {item.cover_url ? (
        <img
          src={item.cover_url}
          alt={item.title}
          className="h-full w-full object-cover select-none"
          draggable={false}
          decoding="async"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center bg-zinc-800 p-1 text-center text-[10px] text-zinc-300">
          {item.title}
        </div>
      )}

      {/* Score badge (always shown in auto-score mode; hidden by default in manual mode) */}
      {showScore && item.user_score > 0 && (
        <div className="absolute top-1 left-1 flex items-center gap-0.5 rounded bg-black/80 px-1 py-0.5 text-[10px] font-bold text-amber-400 backdrop-blur-sm">
          <Star className="h-2.5 w-2.5 fill-amber-400" />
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
          className="absolute top-1 right-1 hidden rounded bg-black/80 p-0.5 text-zinc-300 hover:bg-rose-600 hover:text-white group-hover:block"
          title="Remove anime"
        >
          <X className="h-3 w-3" />
        </button>
      )}

      {/* Bottom title overlay */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/70 to-transparent px-1 pt-4 pb-1">
        <p className="line-clamp-2 text-[9px] leading-tight font-medium text-zinc-100">
          {item.title}
        </p>
      </div>
    </div>
  );
}

function SortableAnimeCard({
  item,
  onDelete,
  readOnly,
  showScore,
}: {
  item: TierItem;
  onDelete: (id: string) => void;
  readOnly?: boolean;
  showScore: boolean;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.id,
    disabled: readOnly,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.35 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      className={readOnly ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'}
    >
      <AnimeCard item={item} onDelete={onDelete} readOnly={readOnly} showScore={showScore} />
    </div>
  );
}

function DroppableRowContainer({
  id,
  children,
  emptyLabel,
}: {
  id: string;
  children: React.ReactNode;
  emptyLabel: string;
}) {
  const { setNodeRef, isOver } = useDroppable({ id });
  const hasChildren = Array.isArray(children) ? children.length > 0 : Boolean(children);

  return (
    <div
      ref={setNodeRef}
      className={`flex min-h-[112px] flex-1 flex-wrap items-center gap-2 p-2.5 transition-colors sm:min-h-[124px] ${
        isOver ? 'bg-indigo-500/10 ring-1 ring-inset ring-indigo-500/40' : 'bg-zinc-900/60'
      }`}
    >
      {children}
      {!hasChildren && (
        <span className="px-2 text-xs text-zinc-500 select-none">{emptyLabel}</span>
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

  return (
    <textarea
      rows={2}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      className="w-full resize-none bg-transparent text-center text-sm font-extrabold leading-tight text-zinc-950 outline-none placeholder:text-zinc-900/50 focus:rounded focus:bg-black/10 sm:text-base"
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
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [colorMenuTierId, setColorMenuTierId] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  // Prefer the exact container/card under the pointer so empty wide tier rows
  // never snap to S tier or Unranked (a common issue with closestCorners).
  const collisionDetection: CollisionDetection = (args) => {
    const pointerCollisions = pointerWithin(args);
    if (pointerCollisions.length > 0) {
      const cardHit = pointerCollisions.find(
        (c) => c.id !== UNRANKED_ID && !tiers.some((t) => t.id === String(c.id)),
      );
      if (cardHit) return [cardHit];
      return pointerCollisions;
    }
    return rectIntersection(args);
  };

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      const matchesQuery = !q || item.title.toLowerCase().includes(q);
      const matchesStatus = statusFilter === 'all' || item.watch_status === statusFilter;
      return matchesQuery && matchesStatus;
    });
  }, [items, search, statusFilter]);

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

  const activeItem = activeId ? items.find((i) => i.id === activeId) ?? null : null;

  const findContainer = (id: string): string | null => {
    if (id === UNRANKED_ID || tiers.some((t) => t.id === id)) {
      return id;
    }
    const item = items.find((i) => i.id === id);
    if (!item) return null;
    return item.tier_id && tiers.some((t) => t.id === item.tier_id) ? item.tier_id : UNRANKED_ID;
  };

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(String(event.active.id));
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveId(null);
    if (!over) return;

    const draggedId = String(active.id);
    const overId = String(over.id);

    const sourceContainer = findContainer(draggedId);
    const targetContainer = findContainer(overId);
    if (!sourceContainer || !targetContainer) return;

    const targetTierId = targetContainer === UNRANKED_ID ? null : targetContainer;

    const grouped = new Map<string, TierItem[]>();
    for (const tier of tiers) grouped.set(tier.id, []);
    grouped.set(UNRANKED_ID, []);

    for (const item of [...items].sort((a, b) => a.position - b.position)) {
      const key = item.tier_id && grouped.has(item.tier_id) ? item.tier_id : UNRANKED_ID;
      grouped.get(key)!.push(item);
    }

    if (sourceContainer === targetContainer) {
      const list = grouped.get(sourceContainer)!;
      const oldIndex = list.findIndex((i) => i.id === draggedId);
      const newIndex = list.findIndex((i) => i.id === overId);
      if (oldIndex === -1 || newIndex === -1 || oldIndex === newIndex) return;
      grouped.set(sourceContainer, arrayMove(list, oldIndex, newIndex));
    } else {
      const sourceList = grouped.get(sourceContainer)!;
      const targetList = grouped.get(targetContainer)!;
      const movingIdx = sourceList.findIndex((i) => i.id === draggedId);
      if (movingIdx === -1) return;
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
    onItemsChange(updated);
  };

  const unrankedItems = itemsByContainer.get(UNRANKED_ID) ?? [];

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-800 bg-zinc-900/70 p-3">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <div className="relative min-w-[180px] flex-1 max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              placeholder="Filter anime..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 py-1.5 pr-3 pl-9 text-sm text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-indigo-500"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-sm text-zinc-200 outline-none focus:border-indigo-500"
          >
            <option value="all">All Statuses</option>
            <option value="completed">Completed</option>
            <option value="current">Watching</option>
            <option value="paused">Paused</option>
            <option value="dropped">Dropped</option>
            <option value="planning">Planning</option>
          </select>

          <span className="text-xs text-zinc-500">
            {filteredItems.length} / {items.length} anime
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {mode === 'anilist_score' && !readOnly && (
            <button
              onClick={onAutoArrangeByScore}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-300 transition hover:bg-amber-500/20"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Re-arrange by Score
            </button>
          )}
          {!readOnly && (
            <>
              <button
                onClick={onAddTier}
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-semibold text-zinc-100 transition hover:bg-zinc-700"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Tier
              </button>
              <button
                onClick={onOpenImport}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-500"
              >
                <Download className="h-3.5 w-3.5" />
                Import AniList
              </button>
            </>
          )}
        </div>
      </div>

      {/* Tier Rows */}
      <DndContext
        sensors={sensors}
        collisionDetection={collisionDetection}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
      >
        <div className="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-950 shadow-xl">
          {tiers.map((tier, index) => {
            const tierItems = itemsByContainer.get(tier.id) ?? [];
            return (
              <div
                key={tier.id}
                className="flex border-b border-zinc-800 last:border-b-0"
              >
                {/* Tier Label Header */}
                <div
                  className="relative flex w-24 shrink-0 flex-col items-center justify-center p-2 text-center sm:w-32"
                  style={{ backgroundColor: tier.color }}
                >
                  {readOnly ? (
                    <span className="text-sm font-extrabold text-zinc-950 sm:text-base">
                      {tier.label}
                    </span>
                  ) : (
                    <TierLabelInput
                      value={tier.label}
                      onCommit={(label) => onUpdateTier({ ...tier, label })}
                    />
                  )}
                  <span className="mt-0.5 text-[10px] font-bold text-zinc-950/70">
                    {tierItems.length} {tierItems.length === 1 ? 'show' : 'shows'}
                  </span>
                </div>

                {/* Droppable Anime Cards Area */}
                <SortableContext
                  items={tierItems.map((i) => i.id)}
                  strategy={rectSortingStrategy}
                >
                  <DroppableRowContainer
                    id={tier.id}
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
                        readOnly={readOnly}
                        showScore={mode === 'anilist_score'}
                      />
                    ))}
                  </DroppableRowContainer>
                </SortableContext>

                {/* Row Controls */}
                {!readOnly && (
                  <div className="relative flex w-10 shrink-0 flex-col items-center justify-center gap-1 border-l border-zinc-800 bg-zinc-900 py-1.5">
                    <button
                      onClick={() => onReorderTier(tier.id, 'up')}
                      disabled={index === 0}
                      className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white disabled:opacity-25"
                      title="Move tier up"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() =>
                        setColorMenuTierId((cur) => (cur === tier.id ? null : tier.id))
                      }
                      className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
                      title="Change tier color"
                    >
                      <Palette className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => onReorderTier(tier.id, 'down')}
                      disabled={index === tiers.length - 1}
                      className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white disabled:opacity-25"
                      title="Move tier down"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => onDeleteTier(tier.id)}
                      className="rounded p-1 text-zinc-500 hover:bg-rose-500/20 hover:text-rose-400"
                      title="Delete tier"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>

                    {colorMenuTierId === tier.id && (
                      <div className="absolute top-1/2 right-12 z-30 grid -translate-y-1/2 grid-cols-3 gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 p-2 shadow-2xl">
                        {TIER_COLOR_PRESETS.map((preset) => (
                          <button
                            key={preset}
                            onClick={() => {
                              onUpdateTier({ ...tier, color: preset });
                              setColorMenuTierId(null);
                            }}
                            className={`h-6 w-6 rounded-full border-2 ${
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

        {/* Unranked / Unscored Pool */}
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-3">
          <div className="mb-2 flex items-center justify-between px-1">
            <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
              {mode === 'anilist_score' ? 'Unrated / Other Entries' : 'Unranked Pool'} ({unrankedItems.length})
            </h3>
            {items.length === 0 && !readOnly && (
              <button
                onClick={onOpenImport}
                className="text-xs font-medium text-indigo-400 hover:text-indigo-300"
              >
                Import from AniList to get started →
              </button>
            )}
          </div>
          <SortableContext
            items={unrankedItems.map((i) => i.id)}
            strategy={rectSortingStrategy}
          >
            <DroppableRowContainer
              id={UNRANKED_ID}
              emptyLabel="No unranked anime here. Drag items back to unrank them or import an AniList list."
            >
              {unrankedItems.map((item) => (
                <SortableAnimeCard
                  key={item.id}
                  item={item}
                  onDelete={onDeleteItem}
                  readOnly={readOnly}
                  showScore={mode === 'anilist_score'}
                />
              ))}
            </DroppableRowContainer>
          </SortableContext>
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
    </div>
  );
}
