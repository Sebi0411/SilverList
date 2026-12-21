import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Loader2, Plus, Search, Star, X } from 'lucide-react';
import { searchAniListAnime, type AniListSearchResult } from '../lib/storage';

const FORMAT_SHORT: Record<string, string> = {
  TV: 'TV',
  TV_SHORT: 'TV Short',
  MOVIE: 'Movie',
  OVA: 'OVA',
  ONA: 'ONA',
  SPECIAL: 'Special',
  MUSIC: 'Music',
};

interface AniListSearchInputProps {
  /** Controlled text value (optional — omit for uncontrolled search-only inputs). */
  value?: string;
  onChange?: (value: string) => void;
  /** Called when the user selects an AniList anime from the suggestion dropdown. */
  onSelectAnime: (anime: AniListSearchResult) => void | Promise<void>;
  /**
   * When provided, pressing Enter without an active dropdown highlight (or clicking the `+` button)
   * submits the raw text as a plain custom suggestion (used in The Wheel™).
   */
  onSubmitCustomText?: (text: string) => void;
  /** Optional predicate to show an "Added" badge on results already in the target list/pool. */
  isAlreadyAdded?: (anilistId: number) => boolean;
  addedBadgeLabel?: string;
  placeholder?: string;
  disabled?: boolean;
  /** Compact height variant for sidebars. */
  compact?: boolean;
  /** Clear the input after picking an AniList suggestion (defaults to true). */
  clearOnSelect?: boolean;
  /** Visual variant: 'add' highlights the input with an accent border and '+' icon. */
  variant?: 'default' | 'add';
  /** Optional DOM id attached to the underlying input element. */
  inputId?: string;
  className?: string;
}

export function AniListSearchInput({
  value: controlledValue,
  onChange,
  onSelectAnime,
  onSubmitCustomText,
  isAlreadyAdded,
  addedBadgeLabel = 'Added',
  placeholder = 'Search AniList to add anime...',
  disabled = false,
  compact = false,
  clearOnSelect = true,
  variant = 'default',
  inputId,
  className = '',
}: AniListSearchInputProps) {
  const [internalValue, setInternalValue] = useState('');
  const query = controlledValue !== undefined ? controlledValue : internalValue;

  const setQuery = (next: string) => {
    if (controlledValue === undefined) setInternalValue(next);
    onChange?.(next);
  };

  const [results, setResults] = useState<AniListSearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState<number>(-1);

  const containerRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const [dropdownRect, setDropdownRect] = useState<{
    top: number;
    left: number;
    width: number;
  } | null>(null);

  // Debounced live AniList search
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2 || disabled) {
      return;
    }

    const controller = new AbortController();

    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const list = await searchAniListAnime(trimmed, controller.signal, 7);
        if (controller.signal.aborted) return;
        setResults(list);
        setHighlightedIdx(onSubmitCustomText ? -1 : list.length > 0 ? 0 : -1);
      } catch (err) {
        if (controller.signal.aborted) return;
        setResults([]);
        setError(err instanceof Error ? err.message : 'AniList search failed.');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 260);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, disabled, onSubmitCustomText]);

  const trimmedQuery = query.trim();
  const showDropdown =
    open && !disabled && trimmedQuery.length >= 2 && (loading || Boolean(error) || results.length > 0 || !loading);

  const updateDropdownPosition = () => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const minWidth = Math.max(rect.width, 300);
    const clampedLeft = Math.min(rect.left, Math.max(8, window.innerWidth - minWidth - 8));
    setDropdownRect({
      top: rect.bottom + 6,
      left: clampedLeft,
      width: Math.min(minWidth, window.innerWidth - 16),
    });
  };

  useLayoutEffect(() => {
    if (!showDropdown) return;
    updateDropdownPosition();
    const onScrollOrResize = () => updateDropdownPosition();
    window.addEventListener('resize', onScrollOrResize);
    window.addEventListener('scroll', onScrollOrResize, true);
    return () => {
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('scroll', onScrollOrResize, true);
    };
  }, [showDropdown, results.length]);

  // Close when clicking outside both the input container and the portaled dropdown
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (containerRef.current?.contains(target) || dropdownRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [open]);

  const handlePickResult = (anime: AniListSearchResult) => {
    void onSelectAnime(anime);
    if (clearOnSelect) {
      setQuery('');
      setResults([]);
    }
    setHighlightedIdx(-1);
    setOpen(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (disabled) return;

    if (open && highlightedIdx >= 0 && results[highlightedIdx]) {
      handlePickResult(results[highlightedIdx]);
      return;
    }

    if (onSubmitCustomText && trimmedQuery) {
      onSubmitCustomText(trimmedQuery);
      setResults([]);
      setOpen(false);
      setHighlightedIdx(-1);
      return;
    }

    if (results.length > 0) {
      handlePickResult(results[0]);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp') && trimmedQuery.length >= 2) {
      setOpen(true);
      return;
    }

    if (e.key === 'Escape') {
      setOpen(false);
      setHighlightedIdx(-1);
      return;
    }

    if (!open || results.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIdx((prev) => (prev + 1) % results.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIdx((prev) => {
        if (prev <= 0) return onSubmitCustomText ? -1 : results.length - 1;
        return prev - 1;
      });
    }
  };

  const portalRoot =
    (typeof document !== 'undefined' &&
      (document.querySelector<HTMLElement>('[data-theme]') ?? document.body)) ||
    null;

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <form onSubmit={handleSubmit} className="flex items-center gap-1.5">
        <div className="relative min-w-0 flex-1">
          {loading ? (
            <Loader2
              className={`pointer-events-none absolute top-1/2 -translate-y-1/2 animate-spin ${
                compact ? 'left-2.5 h-3.5 w-3.5' : 'left-3 h-4 w-4'
              }`}
              style={{ color: 'var(--sl-accent-soft)' }}
            />
          ) : variant === 'add' ? (
            <Plus
              className={`pointer-events-none absolute top-1/2 -translate-y-1/2 ${
                compact ? 'left-2.5 h-3.5 w-3.5' : 'left-3 h-4 w-4'
              }`}
              style={{ color: 'var(--sl-accent-soft)' }}
            />
          ) : (
            <Search
              className={`pointer-events-none absolute top-1/2 -translate-y-1/2 text-slate-500 ${
                compact ? 'left-2.5 h-3.5 w-3.5' : 'left-3 h-4 w-4'
              }`}
            />
          )}

          <input
            id={inputId}
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded={showDropdown}
            aria-autocomplete="list"
            value={query}
            disabled={disabled}
            onFocus={() => setOpen(true)}
            onChange={(e) => {
              const next = e.target.value;
              setQuery(next);
              setOpen(true);
              if (next.trim().length < 2) {
                setResults([]);
                setLoading(false);
                setError(null);
                setHighlightedIdx(-1);
              }
            }}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            style={
              variant === 'add'
                ? {
                    borderColor: 'var(--sl-accent-border)',
                    backgroundColor: 'var(--sl-accent-bg)',
                  }
                : undefined
            }
            className={`w-full border bg-[#06080d] text-slate-100 placeholder:text-slate-400 outline-none transition disabled:opacity-50 ${
              variant === 'add'
                ? 'focus:brightness-110 focus:ring-1 focus:ring-white/25'
                : 'focus:border-white/35 placeholder:text-slate-500'
            } ${
              compact
                ? 'rounded-xl border-white/[0.1] py-1.5 pr-7 pl-8 text-xs'
                : 'rounded-lg border-2 border-white/[0.1] py-2 pr-8 pl-9 text-sm'
            }`}
          />

          {query && !disabled && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setResults([]);
                setOpen(false);
                inputRef.current?.focus();
              }}
              aria-label="Clear search"
              className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-slate-500 transition hover:bg-white/10 hover:text-slate-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {onSubmitCustomText && (
          <button
            type="submit"
            disabled={disabled || !trimmedQuery}
            className="btn-silver inline-flex shrink-0 items-center justify-center rounded-xl px-3 py-2 text-sm font-bold transition disabled:opacity-40"
            title="Add to The Wheel"
          >
            <Plus className="h-4 w-4" />
          </button>
        )}
      </form>

      {showDropdown &&
        dropdownRect &&
        portalRoot &&
        createPortal(
          <div
            ref={dropdownRef}
            role="listbox"
            style={{
              position: 'fixed',
              top: dropdownRect.top,
              left: dropdownRect.left,
              width: dropdownRect.width,
              zIndex: 70,
            }}
            className="manga-panel silver-top-hairline max-h-[340px] overflow-y-auto rounded-xl border border-white/15 bg-[#090d16]/98 p-1.5 shadow-2xl shadow-black/90"
          >
            <div className="mb-1 flex items-center justify-between px-2 py-0.5">
              <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                AniList Suggestions
              </span>
              {loading && (
                <span className="font-mono text-[10px] text-slate-500">Searching...</span>
              )}
            </div>

            {error ? (
              <p className="px-2.5 py-3 text-xs text-rose-300">{error}</p>
            ) : loading && results.length === 0 ? (
              <div className="flex items-center justify-center gap-2 py-5 text-xs text-slate-400">
                <Loader2 className="h-3.5 w-3.5 animate-spin" style={{ color: 'var(--sl-accent-soft)' }} />
                Searching AniList...
              </div>
            ) : results.length === 0 ? (
              <p className="px-2.5 py-3 text-xs text-slate-400">
                No AniList anime found for &ldquo;{trimmedQuery}&rdquo;.
              </p>
            ) : (
              <div className="space-y-1">
                {results.map((anime, idx) => {
                  const already = isAlreadyAdded?.(anime.anilist_id) ?? false;
                  const active = idx === highlightedIdx;
                  const metaParts = [
                    anime.format ? (FORMAT_SHORT[anime.format] ?? anime.format) : null,
                    anime.season_year ? String(anime.season_year) : null,
                    anime.episodes > 0 ? `${anime.episodes} ep` : null,
                  ].filter(Boolean);

                  return (
                    <button
                      key={anime.anilist_id}
                      type="button"
                      role="option"
                      aria-selected={active}
                      onMouseEnter={() => setHighlightedIdx(idx)}
                      onMouseDown={(e) => {
                        // Prevent input blur before click registers
                        e.preventDefault();
                      }}
                      onClick={() => handlePickResult(anime)}
                      className={`flex w-full items-center gap-2.5 rounded-lg border px-2 py-1.5 text-left transition ${
                        active
                          ? 'border-white/25 bg-white/[0.1]'
                          : 'border-transparent hover:border-white/15 hover:bg-white/[0.06]'
                      }`}
                    >
                      <div className="h-11 w-8 shrink-0 overflow-hidden rounded-md border border-white/12 bg-[#111520]">
                        {anime.cover_url ? (
                          <img
                            src={anime.cover_url}
                            alt=""
                            loading="lazy"
                            decoding="async"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-[9px] text-slate-500">
                            ?
                          </div>
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold text-slate-100">{anime.title}</p>
                        {anime.romaji_title && (
                          <p className="truncate text-[10px] text-slate-400">
                            {anime.romaji_title}
                          </p>
                        )}
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-slate-400">
                          {metaParts.length > 0 && <span>{metaParts.join(' · ')}</span>}
                          {anime.average_score !== null && (
                            <span className="inline-flex items-center gap-0.5 text-amber-300/90">
                              <Star className="h-2.5 w-2.5 fill-amber-300/80" />
                              {(anime.average_score / 10).toFixed(1)}
                            </span>
                          )}
                        </div>
                      </div>

                      {already ? (
                        <span
                          className="inline-flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-bold"
                          style={{
                            borderColor: 'var(--sl-accent-border)',
                            backgroundColor: 'var(--sl-accent-bg)',
                            color: 'var(--sl-accent-soft)',
                          }}
                        >
                          <Check className="h-2.5 w-2.5 stroke-[3]" />
                          {addedBadgeLabel}
                        </span>
                      ) : (
                        <span className="inline-flex shrink-0 items-center rounded-md border border-white/15 bg-white/[0.05] p-1 text-slate-300">
                          <Plus className="h-3 w-3" />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {onSubmitCustomText && trimmedQuery && (
              <div className="mt-1.5 border-t border-white/[0.08] pt-1.5">
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    onSubmitCustomText(trimmedQuery);
                    setResults([]);
                    setOpen(false);
                    setHighlightedIdx(-1);
                  }}
                  className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-[11px] text-slate-300 transition hover:bg-white/[0.07] hover:text-white"
                >
                  <span className="truncate">
                    Add <span className="font-semibold text-white">&ldquo;{trimmedQuery}&rdquo;</span> as plain text
                  </span>
                  <kbd className="shrink-0 rounded border border-white/15 bg-white/[0.05] px-1.5 py-0.5 font-mono text-[9px] text-slate-400">
                    Enter
                  </kbd>
                </button>
              </div>
            )}
          </div>,
          portalRoot,
        )}
    </div>
  );
}
