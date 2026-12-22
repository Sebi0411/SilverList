import { useState, type ComponentProps, type ReactNode } from 'react';
import { cardCoverUrl } from '../lib/cardDisplay';

interface CoverImageProps extends Omit<ComponentProps<'img'>, 'src'> {
  src: string | null | undefined;
  /** Shown when there is no cover, or when it no longer loads (AniList replaces cover files). */
  fallback: ReactNode;
  /** Load the smaller file, sharp enough for board and pool cards. */
  small?: boolean;
}

export function CoverImage({ src, fallback, small = false, ...imgProps }: CoverImageProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  if (!src || src === failedSrc) return fallback;
  return (
    <img {...imgProps} src={small ? cardCoverUrl(src) : src} onError={() => setFailedSrc(src)} />
  );
}
