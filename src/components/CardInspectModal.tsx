import { useEffect, useState, type ReactNode } from 'react';
import { m } from 'framer-motion';
import {
  X,
  Star,
  ExternalLink,
  Trash2,
  Undo2,
  Tv,
  Calendar,
  Building2,
  Clock,
  Sparkles,
  Users,
} from 'lucide-react';
import type { TierItem, TierRow } from '../types';
import { fetchAniListMediaDetails, type AniListMediaDetails } from '../lib/storage';
import { HoloCard } from './HoloCard';
import { CoverImage } from './CoverImage';
import { isDarkHexColor } from '../lib/colorUtils';
import { dialogProps } from '../lib/dialogProps';

interface CardInspectModalProps {
  item: TierItem | null;
  tiers: TierRow[];
  onClose: () => void;
  onAssignTier: (itemId: string, tierId: string | null) => void;
  onDelete: (itemId: string) => void;
  readOnly?: boolean;
  hideTierBadge?: boolean;
  customFooter?: ReactNode;
}

const STATUS_LABELS: Record<string, string> = {
  completed: 'Completed',
  current: 'Watching',
  paused: 'Paused',
  dropped: 'Dropped',
  planning: 'Planning',
};

const STATUS_BADGE_STYLES: Record<string, string> = {
  completed: 'border-emerald-400/35 bg-emerald-500/14 text-emerald-300',
  current: 'border-cyan-400/35 bg-cyan-500/14 text-cyan-200',
  paused: 'border-orange-400/35 bg-orange-500/14 text-orange-200',
  dropped: 'border-rose-400/35 bg-rose-500/14 text-rose-300',
  planning: 'border-indigo-400/35 bg-indigo-500/14 text-indigo-200',
};

const FORMAT_LABELS: Record<string, string> = {
  TV: 'TV Series',
  TV_SHORT: 'TV Short',
  MOVIE: 'Movie',
  OVA: 'OVA',
  ONA: 'ONA',
  SPECIAL: 'Special',
  MUSIC: 'Music',
};

function formatSeason(season: string | null, year: number | null): string | null {
  if (!year && !season) return null;
  const cleanSeason = season
    ? season.charAt(0).toUpperCase() + season.slice(1).toLowerCase()
    : null;
  if (cleanSeason && year) return `${cleanSeason} ${year}`;
  return String(year ?? cleanSeason);
}

export function CardInspectModal({
  item,
  tiers,
  onClose,
  onAssignTier,
  onDelete,
  readOnly = false,
  hideTierBadge = false,
  customFooter,
}: CardInspectModalProps) {
  const [details, setDetails] = useState<AniListMediaDetails | null>(null);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [expandedDesc, setExpandedDesc] = useState(false);
  const [prevItemKey, setPrevItemKey] = useState<string | null>(item?.id ?? null);

  const itemKey = item?.id ?? null;
  if (prevItemKey !== itemKey) {
    setPrevItemKey(itemKey);
    setDetails(null);
    setExpandedDesc(false);
    setLoadingDetails(Boolean(item && item.anilist_id && item.anilist_id > 0));
  }

  useEffect(() => {
    if (!item) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [item, onClose]);

  useEffect(() => {
    if (!item || !item.anilist_id || item.anilist_id <= 0) {
      return;
    }

    const controller = new AbortController();
    fetchAniListMediaDetails(item.anilist_id, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) setDetails(res);
      })
      .catch(() => {
        // Ignore abort / network errors — base card info still displays cleanly
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingDetails(false);
      });

    return () => controller.abort();
  }, [item]);

  if (!item) return null;

  const currentTier = tiers.find((t) => t.id === item.tier_id) ?? null;
  const posterUrl = details?.extraLargeCover ?? item.cover_url;
  const seasonLabel = formatSeason(details?.season ?? null, details?.seasonYear ?? null);
  const episodesTotal = details?.episodes ?? (item.total_episodes > 0 ? item.total_episodes : null);
  const hasLongDescription = (details?.description?.length ?? 0) > 260;

  return (
    <m.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.16 }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/82 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <m.div
        initial={{ opacity: 0, scale: 0.9, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 420, damping: 28 }}
        className="manga-panel silver-top-hairline relative max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl"
        onClick={(e) => e.stopPropagation()}
        {...dialogProps(item.title)}
      >
        {/* Cinematic faded banner header (when available from AniList) */}
        <div className="relative h-28 w-full overflow-hidden bg-[#0e131e] sm:h-36">
          {details?.bannerImage ? (
            <img
              src={details.bannerImage}
              alt=""
              className="h-full w-full object-cover opacity-50"
            />
          ) : (
            <div
              className="h-full w-full opacity-55"
              style={{
                backgroundImage: currentTier
                  ? `radial-gradient(ellipse 80% 100% at 25% 20%, color-mix(in srgb, ${currentTier.color} 32%, transparent), transparent 70%)`
                  : 'radial-gradient(ellipse 80% 100% at 25% 20%, var(--sl-accent-bg), transparent 70%)',
              }}
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#0b0e16] via-[#0b0e16]/55 to-black/25" />

          <button
            onClick={onClose}
            className="absolute top-3.5 right-3.5 z-10 rounded-lg border border-white/10 bg-[#080a10]/80 p-1.5 text-slate-300 transition hover:bg-white/15 hover:text-white"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Main Content */}
        <div className="relative -mt-16 px-6 pb-6 sm:-mt-20">
          <div className="flex flex-col gap-5 sm:flex-row">
            {/* Larger 3D Holographic Framed Cover Art */}
            <HoloCard
              intensity={10}
              className="mx-auto h-[242px] w-[172px] shrink-0 rounded-xl sm:mx-0 sm:h-[274px] sm:w-[194px]"
            >
              <div
                className="h-full w-full overflow-hidden rounded-xl border-2 bg-[#111520] shadow-2xl"
                style={{
                  borderColor: currentTier ? currentTier.color : 'var(--sl-accent-border)',
                  boxShadow: currentTier
                    ? `0 20px 44px -10px rgba(0,0,0,0.95), 0 0 30px -6px ${currentTier.color}`
                    : '0 20px 44px -10px rgba(0,0,0,0.95)',
                }}
              >
                <CoverImage
                  src={posterUrl}
                  alt={item.title}
                  className="h-full w-full object-cover"
                  fallback={
                    <div className="flex h-full w-full items-center justify-center p-3 text-center text-xs text-slate-300">
                      {item.title}
                    </div>
                  }
                />
              </div>
            </HoloCard>

            {/* Info Column */}
            <div className="flex min-w-0 flex-1 flex-col pt-1 sm:pt-10">
              {/* Top status & score badges */}
              <div className="flex flex-wrap items-center gap-2">
                {!hideTierBadge &&
                  (currentTier ? (
                    <span
                      className={`rounded-md px-2.5 py-0.5 text-xs font-extrabold ${
                        isDarkHexColor(currentTier.color) ? 'text-white' : 'text-zinc-950'
                      }`}
                      style={{
                        backgroundColor: currentTier.color,
                        fontFamily: 'var(--font-display)',
                      }}
                    >
                      Tier {currentTier.label}
                    </span>
                  ) : (
                    <span className="rounded-md border border-dashed border-indigo-400/50 bg-indigo-500/15 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-indigo-200">
                      Unranked
                    </span>
                  ))}

                {item.user_score > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-amber-300/30 bg-amber-400/12 px-2 py-0.5 font-mono text-xs font-bold text-amber-300">
                    <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                    Your Score: {item.user_score}/10
                  </span>
                )}

                {details?.averageScore && (
                  <span
                    className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-xs font-semibold"
                    style={{
                      borderColor: 'var(--sl-accent-border)',
                      backgroundColor: 'var(--sl-accent-bg)',
                      color: 'var(--sl-accent-soft)',
                    }}
                    title="AniList community average score"
                  >
                    <Sparkles className="h-3 w-3" />
                    AniList {details.averageScore}%
                  </span>
                )}

                {details?.popularity !== null && details?.popularity !== undefined && details.popularity > 0 && (
                  <span
                    className="inline-flex items-center gap-1 rounded-md border border-teal-400/30 bg-teal-500/10 px-2 py-0.5 font-mono text-xs font-semibold text-teal-200 tabular-nums"
                    title="Users with this anime on their AniList"
                  >
                    <Users className="h-3 w-3 text-teal-300" />
                    Popularity {details.popularity.toLocaleString()}
                  </span>
                )}

                {item.watch_status && (
                  <span
                    className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold ${
                      STATUS_BADGE_STYLES[item.watch_status] ??
                      'border-white/[0.1] bg-white/[0.05] text-slate-300'
                    }`}
                  >
                    {STATUS_LABELS[item.watch_status] ?? item.watch_status}
                  </span>
                )}
              </div>

              {/* Titles */}
              <h3
                className="mt-2.5 text-2xl font-extrabold leading-tight text-white"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {item.title}
              </h3>
              {details?.nativeTitle && (
                <p
                  className="mt-0.5 truncate text-xs text-slate-400"
                  style={{ fontFamily: 'var(--font-serif-jp)' }}
                >
                  {details.nativeTitle}
                </p>
              )}

              {/* Live Metadata Strip */}
              {loadingDetails ? (
                <div className="mt-3 space-y-2">
                  <div className="h-4 w-3/4 animate-pulse rounded bg-white/[0.06]" />
                  <div className="h-3.5 w-full animate-pulse rounded bg-white/[0.05]" />
                  <div className="h-3.5 w-5/6 animate-pulse rounded bg-white/[0.05]" />
                </div>
              ) : (
                <>
                  <div className="mt-3 flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-xs text-slate-300">
                    {details?.format && (
                      <span className="inline-flex items-center gap-1">
                        <Tv className="h-3.5 w-3.5 text-slate-500" />
                        {FORMAT_LABELS[details.format] ?? details.format}
                      </span>
                    )}
                    {seasonLabel && (
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3.5 w-3.5 text-slate-500" />
                        {seasonLabel}
                      </span>
                    )}
                    {episodesTotal && (
                      <span className="inline-flex items-center gap-1 font-mono text-[11px]">
                        <Clock className="h-3.5 w-3.5 text-slate-500" />
                        {episodesTotal} {episodesTotal === 1 ? 'ep' : 'eps'}
                        {details?.duration ? ` · ${details.duration}m` : ''}
                      </span>
                    )}
                    {details?.studio && (
                      <span className="inline-flex items-center gap-1">
                        <Building2 className="h-3.5 w-3.5 text-slate-500" />
                        {details.studio}
                      </span>
                    )}
                  </div>

                  {/* Genre chips */}
                  {details && details.genres.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {details.genres.slice(0, 6).map((genre) => (
                        <span
                          key={genre}
                          className="rounded-full border border-white/[0.08] bg-white/[0.04] px-2.5 py-0.5 text-[11px] font-medium text-slate-300"
                        >
                          {genre}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Synopsis */}
                  {details?.description && (
                    <div className="mt-3">
                      <p
                        className={`text-xs leading-relaxed text-slate-300/90 whitespace-pre-line ${
                          expandedDesc ? '' : 'line-clamp-4'
                        }`}
                      >
                        {details.description}
                      </p>
                      {hasLongDescription && (
                        <button
                          type="button"
                          onClick={() => setExpandedDesc((e) => !e)}
                          className="mt-1 text-[11px] font-semibold transition hover:underline"
                          style={{ color: 'var(--sl-accent-soft)' }}
                        >
                          {expandedDesc ? 'Show less' : 'Read more'}
                        </button>
                      )}
                    </div>
                  )}
                </>
              )}

              {item.anilist_id > 0 && (
                <div className="mt-3">
                  <a
                    href={`https://anilist.co/anime/${item.anilist_id}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold transition hover:underline"
                    style={{ color: 'var(--sl-accent-soft)' }}
                  >
                    Open on AniList
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              )}
            </div>
          </div>

          {/* Quick Move & Footer Controls */}
          {customFooter ? (
            <div className="mt-5 border-t border-white/[0.08] pt-4">{customFooter}</div>
          ) : (
            !readOnly && (
              <div className="mt-5 space-y-3 border-t border-white/[0.08] pt-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                      Quick Move
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {tiers.map((tier) => {
                        const isCurrent = item.tier_id === tier.id;
                        return (
                          <button
                            key={tier.id}
                            onClick={() => {
                              onAssignTier(item.id, tier.id);
                              onClose();
                            }}
                            style={{
                              backgroundColor: tier.color,
                              fontFamily: 'var(--font-display)',
                            }}
                            className={`min-w-[40px] rounded-lg px-3 py-1.5 text-xs font-extrabold transition hover:-translate-y-0.5 hover:brightness-110 ${
                              isDarkHexColor(tier.color) ? 'text-white' : 'text-zinc-950'
                            } ${
                              isCurrent ? 'ring-2 ring-white ring-offset-2 ring-offset-[#0b0e16]' : ''
                            }`}
                          >
                            {tier.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {item.tier_id !== null && (
                      <button
                        onClick={() => {
                          onAssignTier(item.id, null);
                          onClose();
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-white/[0.09] hover:text-white"
                      >
                        <Undo2 className="h-3.5 w-3.5" />
                        Unrank
                      </button>
                    )}

                    <button
                      onClick={() => {
                        onDelete(item.id);
                        onClose();
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/25 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-300 transition hover:bg-rose-500/20 hover:text-rose-200"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Remove
                    </button>
                  </div>
                </div>
              </div>
            )
          )}
        </div>
      </m.div>
    </m.div>
  );
}
