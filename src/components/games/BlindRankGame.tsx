import { useState } from 'react';
import type { TierItem } from '../../types';
import { spreadOverTiers } from '../../lib/games';
import { shuffleArray } from '../../lib/wheelUtils';
import { playTierDrop, playWinnerChime } from '../../lib/wheelSound';
import { PlainButton, PoolPicker, Poster, PrimaryButton, type GameProps } from './shared';

const MAX_SLOTS = 10;

export function BlindRankGame({ tiers, items, readOnly, onPlace, onBusy }: GameProps) {
  const [queue, setQueue] = useState<TierItem[] | null>(null);
  const [slots, setSlots] = useState<(TierItem | null)[]>([]);

  if (!queue) {
    return (
      <PoolPicker
        items={items}
        tiers={tiers}
        intro={`Up to ${MAX_SLOTS} random anime appear one at a time. Give each one a place before you see the next. No take-backs.`}
        onStart={(pool) => {
          const picked = shuffleArray(pool).slice(0, MAX_SLOTS);
          setQueue(picked);
          setSlots(picked.map(() => null));
        }}
      />
    );
  }

  const placed = slots.filter((s) => s !== null);
  const current = queue[placed.length] as TierItem | undefined;

  const place = (index: number) => {
    if (!current || slots[index]) return;
    setSlots(slots.map((s, i) => (i === index ? current : s)));
    const last = placed.length === queue.length - 1;
    onBusy(!last || !readOnly);
    if (last) playWinnerChime();
    else playTierDrop(index === 0 ? 'top' : index === slots.length - 1 ? 'bottom' : 'normal');
  };

  const spread = spreadOverTiers(slots.length, tiers.length);

  return (
    <div className="grid gap-4 sm:grid-cols-[210px_1fr]">
      <div className="flex items-center gap-3 sm:flex-col sm:text-center" aria-live="polite">
        {current ? (
          <>
            <Poster
              item={current}
              className="h-32 w-[88px] shrink-0 rounded-lg sm:h-[285px] sm:w-[200px]"
            />
            <div className="min-w-0">
              <p className="font-mono text-xs text-slate-400">
                {placed.length + 1} of {queue.length}
              </p>
              <p className="line-clamp-3 text-sm font-bold text-white">{current.title}</p>
            </div>
          </>
        ) : (
          <div className="w-full space-y-3">
            <p className="text-lg font-extrabold text-white">Locked in. Any regrets?</p>
            {!readOnly && tiers.length > 0 && (
              <>
                <PrimaryButton
                  onClick={() =>
                    onPlace(
                      placed.map((item, i) => ({ itemId: item.id, tierId: tiers[spread[i]].id })),
                    )
                  }
                >
                  Put them in my tiers
                </PrimaryButton>
                <p className="text-xs text-slate-400">
                  Moves these {placed.length} anime from wherever they are now.
                </p>
              </>
            )}
            <PlainButton
              onClick={() => {
                setQueue(null);
                onBusy(false);
              }}
            >
              Play again
            </PlainButton>
          </div>
        )}
      </div>

      <ol className="space-y-1">
        {slots.map((item, index) => (
          <li key={index}>
            <button
              type="button"
              disabled={!current || item !== null}
              onClick={() => place(index)}
              aria-label={item ? `Place ${index + 1}: ${item.title}` : `Put it in place ${index + 1}`}
              className={`flex h-11 w-full items-center gap-3 rounded-lg border px-2 text-left text-sm transition ${
                item
                  ? 'border-white/[0.08] bg-white/[0.06] text-slate-100'
                  : 'border-dashed border-white/20 text-slate-500 hover:border-[var(--sl-accent)] hover:bg-white/[0.06] hover:text-white'
              }`}
            >
              <span className="w-6 text-center font-mono font-bold">{index + 1}</span>
              {item && <Poster item={item} className="h-9 w-6 shrink-0 rounded-sm text-[0px]" />}
              <span className="min-w-0 truncate">{item?.title ?? 'Put it here'}</span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
