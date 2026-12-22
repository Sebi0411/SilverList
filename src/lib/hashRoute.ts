export interface ParsedHashRoute {
  isWheel: boolean;
  listId: string | null;
  shareCode: string | null;
  /** The link dares the visitor to guess the tiers, so the board stays hidden until they have. */
  playGuess: boolean;
}

export function parseHashRoute(
  hash: string = typeof window !== 'undefined' ? window.location.hash : '',
): ParsedHashRoute {
  if (/^#\/wheel(?:\?.*)?$/.test(hash)) {
    return { isWheel: true, listId: null, shareCode: null, playGuess: false };
  }
  const match = hash.match(/^#\/list\/([^?]+)(?:\?(.*))?$/);
  if (!match) return { isWheel: false, listId: null, shareCode: null, playGuess: false };
  const params = new URLSearchParams(match[2] ?? '');
  return {
    isWheel: false,
    listId: match[1],
    shareCode: params.get('share'),
    playGuess: params.get('play') === 'guess',
  };
}
