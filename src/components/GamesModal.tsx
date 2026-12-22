import { useEffect, useEffectEvent, useState } from 'react';
import { m } from 'framer-motion';
import { ArrowLeft, Flame, Image, ListOrdered, Search, Swords, Users, X } from 'lucide-react';
import type { TierItem, TierList, TierRow } from '../types';
import type { CardMove } from '../lib/games';
import { dialogProps } from '../lib/dialogProps';
import { DuelGame } from './games/DuelGame';
import { BlindRankGame } from './games/BlindRankGame';
import { HotTakeGame } from './games/HotTakeGame';
import { GuessTierGame } from './games/GuessTierGame';
import { GuessAnimeGame } from './games/GuessAnimeGame';
import { ListleGame } from './games/ListleGame';

const GAMES = [
  { id: 'duel', name: 'This or That', about: 'Pick between two. Your tiers build themselves.', icon: Swords },
  { id: 'blind', name: 'Blind Ranking', about: 'Place each anime before you see the next.', icon: ListOrdered },
  { id: 'hot', name: 'Hot Take Meter', about: 'How far is this list from what everyone thinks?', icon: Flame },
  { id: 'guess', name: 'Guess My Tiers', about: 'Dare a friend to guess your ranking.', icon: Users },
  { id: 'anime', name: 'Guess the Anime', about: 'A blurry cover slowly gets clearer.', icon: Image },
  { id: 'listle', name: 'Listle', about: 'Find the hidden anime from its clues.', icon: Search },
] as const;

interface GamesModalProps {
  list: TierList;
  isCloud: boolean;
  tiers: TierRow[];
  items: TierItem[];
  readOnly: boolean;
  /** Opened from a "guess my tiers" link: go straight to that game. */
  challenge: boolean;
  onPlace: (moves: CardMove[]) => void;
  onClose: () => void;
}

export default function GamesModal({
  list,
  isCloud,
  tiers,
  items,
  readOnly,
  challenge,
  onPlace,
  onClose,
}: GamesModalProps) {
  const [gameId, setGameId] = useState<(typeof GAMES)[number]['id'] | null>(
    challenge ? 'guess' : null,
  );
  const [busy, setBusy] = useState(false);
  /** What to do once the player agrees to lose their progress. */
  const [leaving, setLeaving] = useState<'menu' | 'close' | null>(null);
  const game = GAMES.find((g) => g.id === gameId);

  const leave = (to: 'menu' | 'close', confirmed = false) => {
    if (busy && !confirmed) {
      setLeaving(to);
      return;
    }
    setBusy(false);
    setLeaving(null);
    if (to === 'close') onClose();
    else setGameId(null);
  };

  const onEscape = useEffectEvent(() => {
    if (leaving) setLeaving(null);
    else leave('close');
  });
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onEscape();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const props = { tiers, items, readOnly, onPlace, onBusy: setBusy };

  return (
    <m.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.16 }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/82 p-3 backdrop-blur-sm sm:p-4"
      onClick={() => leave('close')}
    >
      <m.div
        initial={{ opacity: 0, scale: 0.94, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
        className="manga-panel silver-top-hairline relative max-h-[94vh] w-full max-w-2xl overflow-y-auto rounded-xl p-4 sm:p-6"
        onClick={(e) => e.stopPropagation()}
        {...dialogProps(game?.name ?? 'Games')}
      >
        <div className="mb-4 flex items-center gap-2">
          {game && !challenge && (
            <button
              type="button"
              onClick={() => leave('menu')}
              aria-label="Back to all games"
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/[0.08] hover:text-white"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
          )}
          <h2
            className="min-w-0 flex-1 truncate text-lg font-extrabold tracking-tight text-white"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {game?.name ?? 'Games'}
          </h2>
          <button
            type="button"
            onClick={() => leave('close')}
            aria-label="Close"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/[0.08] hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {leaving && (
          <div
            role="alert"
            className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-500/40 bg-rose-500/12 px-3 py-2 text-sm font-semibold text-rose-200"
          >
            Leave now? This game will be lost.
            <span className="flex gap-2">
              <button
                type="button"
                onClick={() => leave(leaving, true)}
                className="rounded-md bg-rose-600 px-3 py-1 text-xs font-bold text-white transition hover:bg-rose-500"
              >
                Leave
              </button>
              <button
                type="button"
                onClick={() => setLeaving(null)}
                className="rounded-md px-3 py-1 text-xs font-semibold text-slate-200 transition hover:bg-white/10"
              >
                Keep playing
              </button>
            </span>
          </div>
        )}

        {!gameId && (
          <div className="grid gap-2 sm:grid-cols-2">
            {GAMES.map(({ id, name, about, icon: Icon }) => {
              const locked = id === 'duel' && (readOnly || tiers.length === 0);
              return (
                <button
                  key={id}
                  type="button"
                  disabled={locked}
                  onClick={() => setGameId(id)}
                  className="flex items-start gap-3 rounded-xl border border-white/[0.1] bg-white/[0.04] p-3 text-left transition enabled:hover:border-white/30 enabled:hover:bg-white/[0.08] disabled:opacity-45"
                >
                  <Icon
                    className="mt-0.5 h-5 w-5 shrink-0"
                    style={{ color: 'var(--sl-accent-soft)' }}
                  />
                  <span>
                    <span className="block text-sm font-bold text-white">{name}</span>
                    <span className="block text-xs text-slate-400">
                      {!locked
                        ? about
                        : readOnly
                          ? 'Only for people who can edit this list.'
                          : 'Add a tier first.'}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
        {gameId === 'duel' && <DuelGame {...props} />}
        {gameId === 'blind' && <BlindRankGame {...props} />}
        {gameId === 'hot' && <HotTakeGame {...props} />}
        {gameId === 'guess' && (
          <GuessTierGame
            {...props}
            listTitle={list.title}
            challenge={challenge}
            challengeLink={
              isCloud && list.is_public
                ? `${window.location.origin}${window.location.pathname}#/list/${list.id}?play=guess`
                : null
            }
            onClose={onClose}
          />
        )}
        {gameId === 'anime' && <GuessAnimeGame {...props} />}
        {gameId === 'listle' && <ListleGame {...props} />}
      </m.div>
    </m.div>
  );
}
