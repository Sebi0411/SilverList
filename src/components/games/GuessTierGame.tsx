import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import type { TierItem } from '../../types';
import { guessPoints } from '../../lib/games';
import { isDarkHexColor } from '../../lib/colorUtils';
import { shuffleArray } from '../../lib/wheelUtils';
import { playEliminateSound, playWheelEntryToggle, playWinnerChime } from '../../lib/wheelSound';
import { PlainButton, Poster, PrimaryButton, type GameProps } from './shared';

const ROUNDS = 10;

interface GuessTierGameProps extends GameProps {
  listTitle: string;
  /** The visitor came through a challenge link. */
  challenge: boolean;
  /** Link that dares a friend, or null when friends couldn't open this list. */
  challengeLink: string | null;
  onClose: () => void;
}

function verdict(percent: number): string {
  if (percent >= 90) return 'You are the same person. Suspicious.';
  if (percent >= 70) return 'You really know them.';
  if (percent >= 45) return 'You have met. Once or twice.';
  return 'Do you even know this person?';
}

export function GuessTierGame({
  tiers,
  items,
  onBusy,
  listTitle,
  challenge,
  challengeLink,
  onClose,
}: GuessTierGameProps) {
  const [rounds, setRounds] = useState<{ item: TierItem; tier: number }[] | null>(null);
  const [index, setIndex] = useState(0);
  const [guess, setGuess] = useState<number | null>(null);
  const [points, setPoints] = useState(0);
  const [copied, setCopied] = useState(false);

  const ranked = items
    .map((item) => ({ item, tier: tiers.findIndex((t) => t.id === item.tier_id) }))
    .filter((c) => c.tier >= 0);

  const start = () => {
    setRounds(shuffleArray(ranked).slice(0, ROUNDS));
    setIndex(0);
    setGuess(null);
    setPoints(0);
  };

  if (!rounds) {
    return (
      <div className="space-y-5 py-4 text-center">
        <p className="mx-auto max-w-md text-sm text-slate-300">
          {challenge
            ? `You have been dared: guess which tier each anime is in on “${listTitle}”. The list stays hidden until you finish.`
            : 'Dare a friend to guess where you put each anime. Two points for the right tier, one for the tier next to it.'}
        </p>
        {ranked.length < 3 || tiers.length < 2 ? (
          <p className="text-sm text-slate-400">This needs at least three ranked anime.</p>
        ) : (
          <>
            {!challenge &&
              (challengeLink ? (
                <div className="mx-auto flex max-w-lg gap-2">
                  <input
                    readOnly
                    value={challengeLink}
                    aria-label="Challenge link"
                    onFocus={(e) => e.target.select()}
                    className="min-w-0 flex-1 rounded-lg border-2 border-white/[0.1] bg-[#05070c] px-3 py-2 font-mono text-xs text-slate-200 outline-none focus:border-white/35"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      void navigator.clipboard.writeText(challengeLink).then(() => setCopied(true))
                    }
                    className="btn-silver inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-extrabold"
                  >
                    {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied ? 'Copied' : 'Copy link'}
                  </button>
                </div>
              ) : (
                <p className="mx-auto max-w-md rounded-lg border border-amber-300/30 bg-amber-400/10 p-3 text-xs text-amber-200">
                  To get a link for friends, this list must be saved to your account and set to
                  public. You can do both under Share.
                </p>
              ))}
            <PrimaryButton onClick={start}>{challenge ? 'Start guessing' : 'Play it here'}</PrimaryButton>
          </>
        )}
      </div>
    );
  }

  if (index === rounds.length) {
    const max = rounds.length * 2;
    const percent = Math.round((100 * points) / max);
    return (
      <div className="space-y-5 py-6 text-center" aria-live="polite">
        <p className="text-4xl font-black text-white" style={{ fontFamily: 'var(--font-display)' }}>
          {percent}%
        </p>
        <p className="font-mono text-xs text-slate-400">
          {points} of {max} points
        </p>
        <p className="text-lg font-bold text-slate-100">{verdict(percent)}</p>
        <div className="flex flex-wrap justify-center gap-2">
          {challenge && <PrimaryButton onClick={onClose}>Show me the list</PrimaryButton>}
          <PlainButton onClick={start}>Play again</PlainButton>
        </div>
      </div>
    );
  }

  const { item, tier } = rounds[index];
  const earned = guess === null ? 0 : guessPoints(guess, tier);

  const answer = (choice: number) => {
    const gained = guessPoints(choice, tier);
    setGuess(choice);
    setPoints((p) => p + gained);
    onBusy(true);
    if (gained > 0) playWheelEntryToggle(true);
    else playEliminateSound();
  };

  const next = () => {
    setGuess(null);
    setIndex(index + 1);
    if (index + 1 === rounds.length) {
      onBusy(false);
      playWinnerChime();
    }
  };

  return (
    <div className="flex flex-col items-center gap-4 text-center">
      <p className="font-mono text-xs text-slate-400">
        {index + 1} of {rounds.length} · {points} points
      </p>
      <Poster item={item} className="h-[240px] w-[165px] rounded-xl" />
      <p className="line-clamp-2 text-base font-bold text-white">{item.title}</p>
      <div className="flex flex-wrap justify-center gap-2">
        {tiers.map((t, i) => (
          <button
            key={t.id}
            type="button"
            disabled={guess !== null}
            onClick={() => answer(i)}
            style={{ backgroundColor: t.color, fontFamily: 'var(--font-display)' }}
            className={`max-w-[160px] min-w-[44px] truncate rounded-lg px-3 py-2 text-sm font-extrabold shadow-md transition enabled:hover:brightness-110 ${
              isDarkHexColor(t.color) ? 'text-white' : 'text-zinc-950'
            } ${guess === null ? '' : i === tier ? 'ring-4 ring-emerald-400' : i === guess ? 'ring-4 ring-rose-500' : 'opacity-30'}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="flex min-h-[76px] flex-col items-center gap-2" aria-live="polite">
        {guess !== null && (
          <>
            <p className="text-sm font-semibold text-slate-200">
              {earned === 2
                ? 'Exactly right! +2'
                : `${earned === 1 ? 'Close! +1.' : 'Nope.'} It is in ${tiers[tier].label}.`}
            </p>
            <PrimaryButton onClick={next}>
              {index + 1 === rounds.length ? 'See my score' : 'Next'}
            </PrimaryButton>
          </>
        )}
      </div>
    </div>
  );
}
