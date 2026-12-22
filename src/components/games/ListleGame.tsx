import { useState } from 'react';
import { ArrowDown, ArrowUp, Loader2 } from 'lucide-react';
import type { TierItem } from '../../types';
import { listleClues, listleSearch, type ListleCard } from '../../lib/games';
import { fetchAniListStats } from '../../lib/storage';
import { playEliminateSound, playWheelEntryToggle, playWinnerChime } from '../../lib/wheelSound';
import { CoverImage } from '../CoverImage';
import { PlainButton, Poster, PrimaryButton, type GameProps } from './shared';

const MAX_GUESSES = 8;
const MIN_CARDS = 5;
const GENRES_AFTER = 3;
const COVER_AFTER = 5;

const CLUE_COLORS = {
  same: 'border-emerald-400/60 bg-emerald-500/25 text-emerald-100',
  close: 'border-amber-300/60 bg-amber-400/20 text-amber-100',
  far: 'border-white/[0.1] bg-white/[0.04] text-slate-300',
};

export function ListleGame({ tiers, items, onBusy }: GameProps) {
  const isRanked = (i: TierItem) => tiers.some((t) => t.id === i.tier_id);
  const known = items.filter((i) => i.anilist_id > 0);
  const ranked = known.filter(isRanked);
  const unrankedCount = known.length - ranked.length;

  const [withUnranked, setWithUnranked] = useState(ranked.length < MIN_CARDS);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cards, setCards] = useState<ListleCard[]>([]);
  const [answer, setAnswer] = useState<ListleCard | null>(null);
  const [guesses, setGuesses] = useState<ListleCard[]>([]);
  const [query, setQuery] = useState('');

  const pool = withUnranked ? known : ranked;

  const begin = (from: ListleCard[]) => {
    const fresh = from.filter((c) => c !== answer);
    setCards(from);
    setAnswer(fresh[Math.floor(Math.random() * fresh.length)]);
    setGuesses([]);
    setQuery('');
  };

  const start = async () => {
    setLoading(true);
    setError(null);
    try {
      const stats = await fetchAniListStats(pool.map((i) => i.anilist_id));
      const found = pool.flatMap((item) => {
        const s = stats.get(item.anilist_id);
        return s ? [{ item, stats: s }] : [];
      });
      if (found.length < MIN_CARDS) throw new Error('AniList knows too few of these anime.');
      begin(found);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reach AniList right now.');
    } finally {
      setLoading(false);
    }
  };

  if (!answer) {
    return (
      <div className="space-y-5 py-4 text-center">
        <p className="mx-auto max-w-md text-sm text-slate-300">
          One anime from this list is hidden. Find it in {MAX_GUESSES} guesses. Each guess shows how
          close its score, popularity, year, studio and episodes are.
        </p>
        {unrankedCount > 0 && (
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-semibold text-slate-200">
            <input
              type="checkbox"
              checked={withUnranked}
              disabled={loading}
              onChange={(e) => setWithUnranked(e.target.checked)}
              className="h-4 w-4 accent-sky-400"
            />
            Include unranked anime ({unrankedCount})
          </label>
        )}
        {error && (
          <p role="alert" className="text-sm text-rose-300">
            {error}
          </p>
        )}
        {pool.length < MIN_CARDS ? (
          <p className="text-sm text-slate-400">This needs at least {MIN_CARDS} anime.</p>
        ) : loading ? (
          <p className="flex items-center justify-center gap-2 text-sm text-slate-400">
            <Loader2 className="h-4 w-4 animate-spin" /> Collecting clues...
          </p>
        ) : (
          <div>
            <PrimaryButton onClick={() => void start()}>
              Start with {pool.length} anime
            </PrimaryButton>
          </div>
        )}
      </div>
    );
  }

  const won = guesses.includes(answer);
  const over = won || guesses.length === MAX_GUESSES;
  const options = listleSearch(cards, query, guesses);

  const guess = (card: ListleCard) => {
    const next = [...guesses, card];
    setGuesses(next);
    setQuery('');
    const finished = card === answer || next.length === MAX_GUESSES;
    onBusy(!finished);
    if (card === answer) playWinnerChime();
    else if (finished) playEliminateSound();
    else playWheelEntryToggle(false);
  };

  return (
    <div className="space-y-4">
      {over ? (
        <div className="flex flex-col items-center gap-3 text-center" aria-live="polite">
          <Poster item={answer.item} className="h-[200px] w-[138px] rounded-xl" />
          <div>
            <p className="text-lg font-extrabold text-white">{answer.item.title}</p>
            <p className="text-sm text-slate-300">
              {won
                ? `Got it in ${guesses.length} ${guesses.length === 1 ? 'guess' : 'guesses'}.`
                : 'It was in the list the whole time.'}
            </p>
          </div>
          <PrimaryButton onClick={() => begin(cards)}>Play again</PrimaryButton>
          <PlainButton onClick={() => setAnswer(null)}>Change the anime pool</PlainButton>
        </div>
      ) : (
        <>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (options.length > 0) guess(options[0]);
            }}
          >
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Type a title from the list..."
              aria-label="Your guess"
              autoComplete="off"
              className="w-full rounded-lg border-2 border-white/[0.1] bg-[#05070c] px-3 py-2.5 text-base text-slate-100 outline-none placeholder:text-slate-500 focus:border-white/35 sm:text-sm"
            />
            {query.trim() && (
              <ul className="mt-1 overflow-hidden rounded-lg border border-white/[0.12] bg-[#0a0e18]">
                {options.length === 0 && (
                  <li className="px-3 py-2 text-sm text-slate-400">Nothing left with that title.</li>
                )}
                {options.map((card) => (
                  <li key={card.item.id}>
                    <button
                      type="button"
                      onClick={() => guess(card)}
                      className="flex w-full items-center gap-2 px-2 py-1.5 text-left text-sm text-slate-200 transition first:bg-white/[0.03] hover:bg-white/[0.09] focus-visible:bg-white/[0.09]"
                    >
                      <Poster item={card.item} className="h-9 w-6 shrink-0 rounded-sm text-[0px]" />
                      <span className="min-w-0 truncate">{card.item.title}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </form>

          <p className="text-center font-mono text-xs text-slate-400">
            Guess {guesses.length + 1} of {MAX_GUESSES} · green is right, yellow is close, arrows
            point to the answer
          </p>

          {guesses.length >= GENRES_AFTER && (
            <div className="flex items-center justify-center gap-3 rounded-lg border border-sky-300/25 bg-sky-400/[0.07] p-2 text-sm text-slate-200">
              {guesses.length >= COVER_AFTER && (
                <div className="h-20 w-14 shrink-0 overflow-hidden rounded bg-[#111520]">
                  <CoverImage
                    src={answer.item.cover_url}
                    alt="Blurred cover of the answer"
                    draggable={false}
                    className="h-full w-full scale-110 object-cover blur-[7px]"
                    fallback={null}
                  />
                </div>
              )}
              <span>
                <b>Hint:</b> {answer.stats.genres.join(', ') || 'AniList has no genres for it'}
              </span>
            </div>
          )}
        </>
      )}

      <ol className="space-y-3" aria-label="Your guesses, newest first">
        {[...guesses].reverse().map((card) => (
          <li key={card.item.id}>
            <p className="mb-1 truncate text-sm font-bold text-white">{card.item.title}</p>
            <div className="grid grid-cols-[1fr_1fr_1fr_1.45fr_1fr] gap-1">
              {listleClues(card.stats, answer.stats).map((clue) => (
                <div
                  key={clue.label}
                  className={`flex min-w-0 flex-col items-center justify-center rounded-md border px-0.5 py-1.5 text-center ${CLUE_COLORS[clue.match]}`}
                >
                  <span className="max-w-full truncate text-[9px] font-semibold uppercase opacity-75 sm:text-[10px]">
                    {clue.label}
                  </span>
                  <span className="flex max-w-full items-center gap-0.5 text-xs font-bold break-words sm:text-sm">
                    <span className="line-clamp-2 min-w-0">{clue.value}</span>
                    {clue.arrow === 'up' && <ArrowUp className="h-3.5 w-3.5 shrink-0" aria-hidden />}
                    {clue.arrow === 'down' && (
                      <ArrowDown className="h-3.5 w-3.5 shrink-0" aria-hidden />
                    )}
                  </span>
                  <span className="sr-only">
                    {clue.match === 'same' ? 'right' : clue.match === 'close' ? 'close' : 'wrong'}
                    {clue.arrow === 'up' && ', the answer is higher'}
                    {clue.arrow === 'down' && ', the answer is lower'}
                  </span>
                </div>
              ))}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
