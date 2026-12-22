import { useEffect, useState } from 'react';
import { buildQuiz, type QuizRound } from '../../lib/games';
import { playEliminateSound, playWheelEntryToggle, playWinnerChime } from '../../lib/wheelSound';
import { CoverImage } from '../CoverImage';
import { PlainButton, PrimaryButton, type GameProps } from './shared';

const ROUNDS = 10;
/** Blur in pixels, one step every two seconds. An early right answer is worth more. */
const BLUR_STEPS = [26, 19, 13, 8, 4, 0];

function Round({
  round: { answer, options },
  onAnswer,
  onNext,
}: {
  round: QuizRound;
  onAnswer: (points: number) => void;
  onNext: () => void;
}) {
  const [loaded, setLoaded] = useState(false);
  const [step, setStep] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const running = loaded && picked === null;
  const worth = BLUR_STEPS.length - step;

  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(
      () => setStep((s) => Math.min(s + 1, BLUR_STEPS.length - 1)),
      2000,
    );
    return () => window.clearInterval(timer);
  }, [running]);

  const choose = (id: string) => {
    setPicked(id);
    if (id === answer.id) playWheelEntryToggle(true);
    else playEliminateSound();
    onAnswer(id === answer.id ? worth : 0);
  };

  return (
    <>
      <div className="h-[270px] w-[190px] overflow-hidden rounded-xl border-2 border-white/15 bg-[#111520]">
        <CoverImage
          src={answer.cover_url}
          alt="Blurred anime cover"
          draggable={false}
          onLoad={() => setLoaded(true)}
          className="h-full w-full scale-110 object-cover transition-[filter] duration-700"
          style={{ filter: `blur(${picked ? 0 : BLUR_STEPS[step]}px)` }}
          fallback={
            <div className="flex h-full items-center justify-center p-4 text-sm text-slate-400">
              This cover didn&rsquo;t load. Trust your instincts.
            </div>
          }
        />
      </div>
      <p className="font-mono text-xs text-amber-300">
        {picked === null
          ? `Worth ${worth} ${worth === 1 ? 'point' : 'points'} right now`
          : picked === answer.id
            ? `Right! +${worth}`
            : 'Wrong!'}
      </p>
      <div className="grid w-full max-w-lg gap-2 sm:grid-cols-2">
        {options.map((option) => (
          <button
            key={option.id}
            type="button"
            disabled={picked !== null}
            onClick={() => choose(option.id)}
            className={`min-h-11 rounded-lg border-2 px-3 py-2 text-sm font-semibold transition ${
              picked === null
                ? 'border-white/[0.12] bg-white/[0.04] text-slate-100 hover:border-[var(--sl-accent)] hover:bg-white/[0.09]'
                : option.id === answer.id
                  ? 'border-emerald-400 bg-emerald-500/20 text-white'
                  : option.id === picked
                    ? 'border-rose-500 bg-rose-500/20 text-white'
                    : 'border-white/[0.06] text-slate-500'
            }`}
          >
            {option.title}
          </button>
        ))}
      </div>
      <div className="min-h-10">
        {picked !== null && <PrimaryButton onClick={onNext}>Next</PrimaryButton>}
      </div>
    </>
  );
}

export function GuessAnimeGame({ items, onBusy }: GameProps) {
  const [rounds, setRounds] = useState(() => buildQuiz(items, ROUNDS));
  const [index, setIndex] = useState(0);
  const [points, setPoints] = useState(0);

  if (rounds.length === 0) {
    return (
      <p className="py-10 text-center text-sm text-slate-400">
        This needs at least four anime with covers in your list.
      </p>
    );
  }

  if (index === rounds.length) {
    const max = rounds.length * BLUR_STEPS.length;
    return (
      <div className="space-y-4 py-6 text-center" aria-live="polite">
        <p className="text-4xl font-black text-white" style={{ fontFamily: 'var(--font-display)' }}>
          {points} / {max}
        </p>
        <p className="text-lg font-bold text-slate-100">
          {points >= max * 0.75
            ? 'Your eyesight is a national treasure.'
            : points >= max * 0.4
              ? 'Not bad. You have clearly seen a poster before.'
              : 'Even Shinpachi sees more without his glasses.'}
        </p>
        <PlainButton
          onClick={() => {
            setRounds(buildQuiz(items, ROUNDS));
            setIndex(0);
            setPoints(0);
          }}
        >
          Play again
        </PlainButton>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-3 text-center">
      <p className="font-mono text-xs text-slate-400">
        {index + 1} of {rounds.length} · {points} points
      </p>
      <Round
        key={index}
        round={rounds[index]}
        onAnswer={(gained) => {
          setPoints((p) => p + gained);
          onBusy(true);
        }}
        onNext={() => {
          setIndex(index + 1);
          if (index + 1 === rounds.length) {
            onBusy(false);
            playWinnerChime();
          }
        }}
      />
    </div>
  );
}
