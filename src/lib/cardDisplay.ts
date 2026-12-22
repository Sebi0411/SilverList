import type { ListMode } from '../types';

export type CardSize = 'compact' | 'normal' | 'large';
export type CardTitleMode = 'always' | 'hover';

export const CARD_SIZE_ORDER: CardSize[] = ['compact', 'normal', 'large'];

export const CARD_SIZE_LABELS: Record<CardSize, string> = {
  compact: 'Compact',
  normal: 'Normal',
  large: 'Large',
};

export const CARD_SIZE_CLASSES: Record<
  CardSize,
  { fixed: string; title: string; emptyRowMinH: string; fullRowMinH: string; poolGrid: string }
> = {
  compact: {
    fixed: 'h-[86px] w-[62px] sm:h-[116px] sm:w-[84px]',
    title: 'text-[8.5px] leading-[10.5px] sm:text-[10.5px] sm:leading-[13px]',
    emptyRowMinH: 'min-h-[68px] sm:min-h-[76px]',
    fullRowMinH: 'min-h-[98px] sm:min-h-[136px]',
    poolGrid:
      'grid-cols-[repeat(auto-fill,minmax(72px,1fr))] sm:grid-cols-[repeat(auto-fill,minmax(86px,1fr))]',
  },
  normal: {
    fixed: 'h-[104px] w-[74px] sm:h-[154px] sm:w-[112px]',
    title: 'text-[9.5px] leading-[12px] sm:text-[11.5px] sm:leading-[14px]',
    emptyRowMinH: 'min-h-[76px] sm:min-h-[84px]',
    fullRowMinH: 'min-h-[118px] sm:min-h-[174px]',
    poolGrid:
      'grid-cols-[repeat(auto-fill,minmax(84px,1fr))] sm:grid-cols-[repeat(auto-fill,minmax(108px,1fr))]',
  },
  large: {
    fixed: 'h-[126px] w-[90px] sm:h-[196px] sm:w-[142px]',
    title: 'text-[11px] leading-[14px] sm:text-[14px] sm:leading-[17px]',
    emptyRowMinH: 'min-h-[84px] sm:min-h-[94px]',
    fullRowMinH: 'min-h-[140px] sm:min-h-[216px]',
    poolGrid:
      'grid-cols-[repeat(auto-fill,minmax(98px,1fr))] sm:grid-cols-[repeat(auto-fill,minmax(132px,1fr))]',
  },
};

export interface StatusBadgeStyle {
  label: string;
  className: string;
  bgHex: string;
  borderHex: string;
  textHex: string;
}

export const WATCH_STATUS_BADGES: Record<string, StatusBadgeStyle> = {
  completed: {
    label: 'DONE',
    className: 'border-emerald-400/45 bg-[#05070c]/92 text-emerald-300',
    bgHex: 'rgba(5, 7, 12, 0.9)',
    borderHex: 'rgba(52, 211, 153, 0.55)',
    textHex: '#6ee7b7',
  },
  current: {
    label: 'WATCH',
    className: 'border-sky-400/45 bg-[#05070c]/92 text-sky-300',
    bgHex: 'rgba(5, 7, 12, 0.9)',
    borderHex: 'rgba(56, 189, 248, 0.55)',
    textHex: '#7dd3fc',
  },
  paused: {
    label: 'PAUSE',
    className: 'border-amber-400/45 bg-[#05070c]/92 text-amber-300',
    bgHex: 'rgba(5, 7, 12, 0.9)',
    borderHex: 'rgba(251, 191, 36, 0.55)',
    textHex: '#fcd34d',
  },
  dropped: {
    label: 'DROP',
    className: 'border-rose-400/45 bg-[#05070c]/92 text-rose-300',
    bgHex: 'rgba(5, 7, 12, 0.9)',
    borderHex: 'rgba(251, 113, 133, 0.55)',
    textHex: '#fda4af',
  },
  planning: {
    label: 'PLAN',
    className: 'border-indigo-400/45 bg-[#05070c]/92 text-indigo-300',
    bgHex: 'rgba(5, 7, 12, 0.9)',
    borderHex: 'rgba(129, 140, 248, 0.55)',
    textHex: '#a5b4fc',
  },
};

const CARD_SIZE_KEY = 'silverlist_card_size_v1';
const CARD_TITLE_MODE_KEY = 'silverlist_card_title_mode_v1';
const SHOW_SCORE_KEY = 'silverlist_show_score_badge_v1';
const SHOW_STATUS_KEY = 'silverlist_show_status_badge_v1';

export function readStoredCardTitleMode(): CardTitleMode {
  try {
    const raw = localStorage.getItem(CARD_TITLE_MODE_KEY);
    if (raw === 'always' || raw === 'hover') return raw;
  } catch {
    // ignore storage errors
  }
  return 'always';
}

export function saveStoredCardTitleMode(mode: CardTitleMode): void {
  try {
    localStorage.setItem(CARD_TITLE_MODE_KEY, mode);
  } catch {
    // ignore storage errors
  }
}

export function readStoredCardSize(): CardSize {
  try {
    const raw = localStorage.getItem(CARD_SIZE_KEY);
    if (raw === 'compact' || raw === 'normal' || raw === 'large') return raw;
  } catch {
    // ignore storage errors
  }
  return 'normal';
}

export function saveStoredCardSize(size: CardSize): void {
  try {
    localStorage.setItem(CARD_SIZE_KEY, size);
  } catch {
    // ignore storage errors
  }
}

export function readStoredScoreBadgePrefs(): Record<ListMode, boolean> {
  try {
    const raw = localStorage.getItem(SHOW_SCORE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Record<ListMode, boolean>>;
      return {
        manual: typeof parsed.manual === 'boolean' ? parsed.manual : false,
        anilist_score: typeof parsed.anilist_score === 'boolean' ? parsed.anilist_score : true,
      };
    }
  } catch {
    // ignore storage errors
  }
  return { manual: false, anilist_score: true };
}

export function saveStoredScoreBadgePrefs(prefs: Record<ListMode, boolean>): void {
  try {
    localStorage.setItem(SHOW_SCORE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

export function readStoredStatusBadge(): boolean {
  try {
    return localStorage.getItem(SHOW_STATUS_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveStoredStatusBadge(enabled: boolean): void {
  try {
    localStorage.setItem(SHOW_STATUS_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

/** AniList's 230px cover instead of the 460px one: about a third of the download. */
export function cardCoverUrl(url: string): string {
  return url.replace('/anilistcdn/media/anime/cover/large/', '/anilistcdn/media/anime/cover/medium/');
}

const KANJI_BY_LETTER: Record<string, string> = {
  S: '極',
  'S+': '神',
  SS: '神',
  A: '優',
  B: '良',
  C: '可',
  D: '凡',
  E: '劣',
  F: '外',
};
const KANJI_FALLBACK = ['極', '優', '良', '可', '凡', '劣', '外', '魂'];

/** Brush-calligraphy character shown behind a tier label. */
export function getTierKanji(label: string, index: number): string {
  const key = label.trim().toUpperCase();
  return KANJI_BY_LETTER[key] ?? KANJI_FALLBACK[index % KANJI_FALLBACK.length];
}
