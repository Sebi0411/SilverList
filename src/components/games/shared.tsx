import type { ReactNode } from 'react';
import type { TierItem, TierRow } from '../../types';
import type { CardMove } from '../../lib/games';
import { isDarkHexColor } from '../../lib/colorUtils';
import { CoverImage } from '../CoverImage';

export interface GameProps {
  tiers: TierRow[];
  items: TierItem[];
  readOnly: boolean;
  /** Puts the cards into tiers and closes the games. */
  onPlace: (moves: CardMove[]) => void;
  /** Tells the pop-up that closing now would lose progress. */
  onBusy: (busy: boolean) => void;
}

export function Poster({ item, className = '' }: { item: TierItem; className?: string }) {
  return (
    <CoverImage
      key={item.id}
      src={item.cover_url}
      alt=""
      draggable={false}
      className={`object-cover ${className}`}
      fallback={
        <span
          className={`flex items-center justify-center bg-[#111520] p-2 text-center text-xs font-semibold text-slate-300 ${className}`}
        >
          {item.title}
        </span>
      }
    />
  );
}

export function PrimaryButton({
  onClick,
  children,
}: {
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="btn-silver rounded-xl px-5 py-2 text-sm font-extrabold transition"
    >
      {children}
    </button>
  );
}

export function PlainButton({
  onClick,
  children,
}: {
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-xl border border-white/15 bg-white/[0.06] px-5 py-2 text-sm font-semibold text-slate-100 transition hover:border-white/30 hover:bg-white/[0.12]"
    >
      {children}
    </button>
  );
}

/** Start screen of the ranking games: which cards to play with. */
export function PoolPicker({
  items,
  tiers,
  intro,
  onStart,
}: {
  items: TierItem[];
  tiers: TierRow[];
  intro: string;
  onStart: (pool: TierItem[]) => void;
}) {
  const tierIds = new Set(tiers.map((t) => t.id));
  const unranked = items.filter((i) => !i.tier_id || !tierIds.has(i.tier_id));
  return (
    <div className="space-y-5 py-4 text-center">
      <p className="mx-auto max-w-md text-sm text-slate-300">{intro}</p>
      {items.length < 2 ? (
        <p className="text-sm text-slate-400">Add at least two anime to this list first.</p>
      ) : (
        <div className="flex flex-wrap justify-center gap-2">
          {unranked.length >= 2 && (
            <PrimaryButton onClick={() => onStart(unranked)}>
              Unranked anime ({unranked.length})
            </PrimaryButton>
          )}
          {unranked.length < items.length && (
            <PlainButton onClick={() => onStart(items)}>Whole list ({items.length})</PlainButton>
          )}
        </div>
      )}
    </div>
  );
}

/** The outcome of a ranking game, tier by tier. `ranking[i]` goes to tier `spread[i]`. */
export function TierPreview({
  tiers,
  ranking,
  spread,
}: {
  tiers: TierRow[];
  ranking: TierItem[];
  spread: number[];
}) {
  return (
    <div className="overflow-hidden rounded-xl border-2 border-white/[0.08]">
      {tiers.map((tier, index) => (
        <div key={tier.id} className="flex border-b border-white/[0.08] last:border-b-0">
          <div
            style={{ backgroundColor: tier.color, fontFamily: 'var(--font-display)' }}
            className={`flex w-14 shrink-0 items-center justify-center p-1 text-center text-sm font-extrabold break-words ${
              isDarkHexColor(tier.color) ? 'text-white' : 'text-zinc-950'
            }`}
          >
            {tier.label}
          </div>
          <div className="flex min-h-[52px] min-w-0 flex-1 flex-wrap gap-1 p-1">
            {ranking.map((item, rank) =>
              spread[rank] === index ? (
                <span key={item.id} title={item.title}>
                  <Poster item={item} className="h-14 w-10 rounded text-[8px]" />
                  <span className="sr-only">{item.title}</span>
                </span>
              ) : null,
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
