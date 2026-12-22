import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { heatTitle, hotTakes, type RatedCard } from '../../lib/games';
import { fetchAniListStats } from '../../lib/storage';
import { PlainButton, Poster, type GameProps } from './shared';

const MIN_CARDS = 5;

export function HotTakeGame({ tiers, items }: GameProps) {
  // Taken once on open, so a friend's edit doesn't start a new download.
  const [ranked] = useState(() =>
    items
      .map((item) => ({ item, tier: tiers.findIndex((t) => t.id === item.tier_id) }))
      .filter((c) => c.tier >= 0 && c.item.anilist_id > 0),
  );
  const [cards, setCards] = useState<RatedCard[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const enough = ranked.length >= MIN_CARDS && new Set(ranked.map((c) => c.tier)).size > 1;

  useEffect(() => {
    if (!enough) return;
    const controller = new AbortController();
    fetchAniListStats(
      ranked.map((c) => c.item.anilist_id),
      controller.signal,
    )
      .then((stats) =>
        setCards(
          ranked.flatMap((c) => {
            const average = stats.get(c.item.anilist_id)?.average;
            return average ? [{ ...c, average }] : [];
          }),
        ),
      )
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : 'Could not reach AniList right now.');
      });
    return () => controller.abort();
  }, [ranked, enough, attempt]);

  if (!enough || (cards && cards.length < MIN_CARDS)) {
    return (
      <p className="py-10 text-center text-sm text-slate-400">
        Rank at least {MIN_CARDS} anime in two or more tiers first. No opinions, no crimes.
      </p>
    );
  }
  if (error) {
    return (
      <div className="space-y-4 py-10 text-center" role="alert">
        <p className="text-sm text-rose-300">{error}</p>
        <PlainButton
          onClick={() => {
            setError(null);
            setAttempt((n) => n + 1);
          }}
        >
          Try again
        </PlainButton>
      </div>
    );
  }
  if (!cards) {
    return (
      <p className="flex items-center justify-center gap-2 py-10 text-sm text-slate-400">
        <Loader2 className="h-4 w-4 animate-spin" /> Asking the rest of the world...
      </p>
    );
  }

  const { heat, worst } = hotTakes(cards);
  return (
    <div className="space-y-5">
      <div className="text-center">
        <p className="font-mono text-xs text-slate-400">
          {cards.length} ranked anime compared with AniList&rsquo;s average scores
        </p>
        <p
          className="mt-1 text-3xl font-black text-white uppercase"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          {heatTitle(heat)}
        </p>
        <div className="mx-auto mt-3 h-3 max-w-md overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full rounded-full bg-gradient-to-r from-amber-400 to-red-500"
            style={{ width: `${heat}%` }}
          />
        </div>
        <p className="mt-1 font-mono text-sm font-bold text-amber-300">{heat}% hot</p>
      </div>

      {worst.length === 0 ? (
        <p className="text-center text-sm text-slate-400">
          Not a single crime. This list agrees with everyone.
        </p>
      ) : (
        <div>
          <h3 className="text-center text-xs font-bold tracking-wider text-slate-400 uppercase">
            Worst crimes
          </h3>
          <p className="mt-0.5 mb-2.5 text-center text-[11px] text-slate-500">
            Ranked relative to this list, using your same tier sizes
          </p>
          <ul className="space-y-2">
            {worst.map(({ item, tier, worldTier, average }) => (
              <li
                key={item.id}
                className="flex items-center gap-3 rounded-lg border border-white/[0.08] bg-white/[0.04] p-2"
              >
                <Poster item={item} className="h-16 w-11 shrink-0 rounded text-[8px]" />
                <div className="min-w-0">
                  <p className="line-clamp-2 text-sm font-bold text-white">{item.title}</p>
                  <p className="text-xs text-slate-300">
                    Here: <b>{tiers[tier].label}</b> · AniList would say:{' '}
                    <b>{tiers[worldTier].label}</b> ({average}%)
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
