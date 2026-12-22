import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { m } from 'framer-motion';
import { X, Dices, Star, ExternalLink } from 'lucide-react';
import type { TierItem, TierRow } from '../types';
import { HoloCard } from './HoloCard';
import { CoverImage } from './CoverImage';
import { isDarkHexColor } from '../lib/colorUtils';
import { dialogProps } from '../lib/dialogProps';
import { emitCanvasBurst } from '../lib/canvasFx';
import {
  getSelectedWheelSoundStyle,
  playWheelTick,
  playWinnerChime,
} from '../lib/wheelSound';

interface RouletteModalProps {
  isOpen: boolean;
  onClose: () => void;
  unrankedItems: TierItem[];
  tiers: TierRow[];
  onAssignTier: (itemId: string, tierId: string) => void;
  readOnly?: boolean;
}

export function RouletteModal({
  isOpen,
  onClose,
  unrankedItems,
  tiers,
  onAssignTier,
  readOnly = false,
}: RouletteModalProps) {
  const [current, setCurrent] = useState<TierItem | null>(null);
  const [spinning, setSpinning] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const timerRef = useRef<number | null>(null);

  const clearTimers = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const spin = () => {
    if (unrankedItems.length === 0) return;
    clearTimers();
    setSpinning(true);
    setRevealed(false);

    if (unrankedItems.length === 1) {
      setCurrent(unrankedItems[0]);
      setSpinning(false);
      setRevealed(true);
      playWinnerChime();
      return;
    }

    const totalSteps = 16;
    const soundStyle = getSelectedWheelSoundStyle();
    let step = 0;
    let lastIdx = -1;

    const tick = () => {
      let nextIdx = Math.floor(Math.random() * unrankedItems.length);
      if (nextIdx === lastIdx) {
        nextIdx = (nextIdx + 1) % unrankedItems.length;
      }
      lastIdx = nextIdx;
      setCurrent(unrankedItems[nextIdx]);
      step += 1;

      if (step < totalSteps) {
        const progress = step / totalSteps;
        playWheelTick(soundStyle, 1 - progress);
        const delay = Math.round(45 + progress * progress * 190);
        timerRef.current = window.setTimeout(tick, delay);
      } else {
        setSpinning(false);
        setRevealed(true);
        playWinnerChime();
        emitCanvasBurst({
          x: window.innerWidth / 2,
          y: window.innerHeight / 2,
          variant: 's-tier',
        });
      }
    };

    tick();
  };

  // Spins on open only: a friend's edit changes `unrankedItems` and must not start a new spin.
  const spinOnOpen = useEffectEvent(spin);

  useEffect(() => {
    if (!isOpen) {
      clearTimers();
      return;
    }
    const startTimer = window.setTimeout(() => spinOnOpen(), 0);
    return () => {
      window.clearTimeout(startTimer);
      clearTimers();
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <m.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.16 }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/82 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <m.div
        initial={{ opacity: 0, scale: 0.88, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 420, damping: 28 }}
        className="manga-panel silver-top-hairline relative w-full max-w-md rounded-xl p-6"
        onClick={(e) => e.stopPropagation()}
        {...dialogProps('Odd Jobs Roulette')}
      >
        <button
          onClick={onClose}
          className="absolute top-4 right-4 rounded-lg p-1.5 text-slate-400 transition hover:bg-white/[0.08] hover:text-white"
          aria-label="Close"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="mb-5 flex items-center gap-2.5">
          <div
            className="flex h-9 w-9 items-center justify-center rounded-xl border"
            style={{
              borderColor: 'var(--sl-accent-border)',
              backgroundColor: 'var(--sl-accent-bg)',
              color: 'var(--sl-accent-soft)',
            }}
          >
            <Dices className="h-5 w-5" />
          </div>
          <div>
            <h2
              className="text-lg font-extrabold tracking-tight text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Odd Jobs Roulette
            </h2>
            <p className="font-mono text-[11px] text-slate-400">
              {unrankedItems.length} unranked {unrankedItems.length === 1 ? 'show' : 'shows'} in pool
            </p>
          </div>
        </div>

        {current ? (
          <div className="flex flex-col items-center">
            {/* 3D Holographic Spotlight Poster */}
            <HoloCard
              intensity={12}
              disabled={spinning}
              className="h-[250px] w-[180px] rounded-xl"
            >
              <div
                key={current.id}
                className={`relative h-full w-full overflow-hidden rounded-xl border-2 bg-[#111520] shadow-2xl ${
                  revealed ? 'card-drop-settle' : ''
                }`}
                style={{
                  borderColor: revealed ? 'var(--sl-accent)' : 'rgba(255,255,255,0.16)',
                  boxShadow: revealed
                    ? '0 20px 50px -10px rgba(0,0,0,0.95), 0 0 32px -6px var(--sl-accent-glow)'
                    : '0 16px 40px -12px rgba(0,0,0,0.9)',
                  animation: spinning ? 'roulette-pop 0.09s ease-out' : undefined,
                  ['--drop-color' as string]: 'var(--sl-accent-soft)',
                }}
              >
                <CoverImage
                  src={current.cover_url}
                  alt={current.title}
                  className="h-full w-full object-cover"
                  fallback={
                    <div className="flex h-full w-full items-center justify-center p-4 text-center text-sm font-semibold text-slate-300">
                      {current.title}
                    </div>
                  }
                />

                {current.user_score > 0 && (
                  <div className="absolute top-2 left-2 flex items-center gap-1 rounded-md border border-amber-300/30 bg-[#080a10]/90 px-2 py-0.5 font-mono text-xs font-bold text-amber-300">
                    <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                    {current.user_score}
                  </div>
                )}
              </div>
            </HoloCard>

            <h3
              className="mt-4 line-clamp-2 text-center text-lg font-bold text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {current.title}
            </h3>

            {current.anilist_id > 0 && !spinning && (
              <a
                href={`https://anilist.co/anime/${current.anilist_id}`}
                target="_blank"
                rel="noreferrer"
                className="mt-1 inline-flex items-center gap-1 text-xs text-slate-400 transition hover:text-sky-300"
              >
                View on AniList
                <ExternalLink className="h-3 w-3" />
              </a>
            )}

            {/* Quick-Assign Tier Buttons */}
            {!readOnly && (
              <div className="mt-5 w-full">
                <p className="mb-2 text-center font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                  Slam into a tier
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  {tiers.map((tier) => (
                    <button
                      key={tier.id}
                      disabled={spinning}
                      onClick={() => {
                        onAssignTier(current.id, tier.id);
                        onClose();
                      }}
                      style={{
                        backgroundColor: tier.color,
                        fontFamily: 'var(--font-display)',
                      }}
                      className={`min-w-[44px] rounded-lg px-3 py-2 text-sm font-extrabold shadow-md transition hover:-translate-y-0.5 hover:brightness-110 active:translate-y-0 disabled:opacity-40 ${
                        isDarkHexColor(tier.color) ? 'text-white' : 'text-zinc-950'
                      }`}
                    >
                      {tier.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <button
              onClick={spin}
              disabled={spinning || unrankedItems.length <= 1}
              className="btn-silver mt-5 inline-flex items-center gap-2 rounded-xl px-5 py-2 text-sm font-semibold transition disabled:opacity-50"
            >
              <Dices className={`h-4 w-4 ${spinning ? 'animate-spin' : ''}`} />
              {spinning ? 'Rolling...' : 'Spin Again'}
            </button>
          </div>
        ) : (
          <p className="py-10 text-center text-sm text-slate-400">
            Your Unranked Pool is empty — import anime from AniList first!
          </p>
        )}
      </m.div>
    </m.div>
  );
}
