import { useEffect, useEffectEvent, useState } from 'react';
import type { TierItem } from '../../types';
import {
  duelRanking,
  duelTarget,
  nextDuel,
  recordDuel,
  spreadOverTiers,
  type DuelCard,
} from '../../lib/games';
import { playWheelEntryToggle, playWinnerChime } from '../../lib/wheelSound';
import { PlainButton, PoolPicker, Poster, PrimaryButton, TierPreview, type GameProps } from './shared';

interface DuelState {
  cards: DuelCard[];
  met: Set<string>;
  pair: [DuelCard, DuelCard] | null;
}

export function DuelGame({ tiers, items, onPlace, onBusy }: GameProps) {
  const [game, setGame] = useState<DuelState | null>(null);
  const [showResult, setShowResult] = useState(false);

  const start = (pool: TierItem[]) => {
    const cards = pool.map((item) => ({ item, rating: 1000, picks: 0 }));
    setGame({ cards, met: new Set(), pair: nextDuel(cards, new Set()) });
  };

  const pick = (score: 0 | 0.5 | 1) => {
    if (!game?.pair) return;
    const next = recordDuel(game.cards, game.met, game.pair, score);
    const pair = nextDuel(next.cards, next.met);
    setGame({ ...next, pair });
    onBusy(true);
    if (!pair || next.met.size === duelTarget(game.cards.length)) {
      playWinnerChime();
      setShowResult(true);
    } else {
      playWheelEntryToggle(true);
    }
  };

  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (!game?.pair || showResult || e.repeat) return;
    if (e.key === 'ArrowLeft') pick(1);
    else if (e.key === 'ArrowRight') pick(0);
  });
  useEffect(() => {
    const listener = (e: KeyboardEvent) => onKey(e);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);

  if (!game) {
    return (
      <PoolPicker
        items={items}
        tiers={tiers}
        intro="Two anime appear and you pick the one you like more. Your picks decide who lands in which tier. You can stop early."
        onStart={start}
      />
    );
  }

  if (showResult || !game.pair) {
    const ranking = duelRanking(game.cards);
    const spread = spreadOverTiers(ranking.length, tiers.length);
    const replaced = ranking.filter((i) => i.tier_id).length;
    return (
      <div className="space-y-4">
        <TierPreview tiers={tiers} ranking={ranking} spread={spread} />
        <p className="text-center text-xs text-slate-400">
          {replaced > 0
            ? `This moves ${replaced} anime out of the tier they are in now, and it can't be undone.`
            : 'These anime will move from Unranked into your tiers.'}
          {ranking.length < game.cards.length &&
            ` ${game.cards.length - ranking.length} never came up, so they stay where they are.`}
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          <PrimaryButton
            onClick={() =>
              onPlace(ranking.map((item, i) => ({ itemId: item.id, tierId: tiers[spread[i]].id })))
            }
          >
            Put them in my tiers
          </PrimaryButton>
          {game.pair && <PlainButton onClick={() => setShowResult(false)}>Keep picking</PlainButton>}
        </div>
      </div>
    );
  }

  const [left, right] = game.pair;
  return (
    <div className="space-y-4 text-center">
      <p className="font-mono text-xs text-slate-400">
        Pick {game.met.size + 1}
        {game.met.size < duelTarget(game.cards.length) && ` of ${duelTarget(game.cards.length)}`}
      </p>
      <div className="grid grid-cols-2 gap-3 sm:gap-6">
        {([left, right] as const).map((card, side) => (
          <button
            key={`${side}-${card.item.id}`}
            type="button"
            onClick={() => pick(side === 0 ? 1 : 0)}
            className="group flex min-w-0 flex-col items-center gap-2 rounded-xl border-2 border-white/[0.1] bg-white/[0.03] p-2 transition hover:border-[var(--sl-accent)] hover:bg-white/[0.07] sm:p-3"
          >
            <Poster
              item={card.item}
              className="aspect-[2/3] max-h-[46vh] w-full max-w-[230px] rounded-lg"
            />
            <span className="line-clamp-2 min-h-10 text-sm font-bold text-white">
              {card.item.title}
            </span>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        <PlainButton onClick={() => pick(0.5)}>Can&rsquo;t decide</PlainButton>
        {game.met.size > 0 && (
          <PlainButton onClick={() => setShowResult(true)}>Stop and show my tiers</PlainButton>
        )}
      </div>
      <p className="hidden text-xs text-slate-500 sm:block">You can also use the ← and → keys.</p>
    </div>
  );
}
