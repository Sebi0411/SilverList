export interface ParsedHashRoute {
  isWheel: boolean;
  listId: string | null;
  shareCode: string | null;
}

export function parseHashRoute(
  hash: string = typeof window !== 'undefined' ? window.location.hash : '',
): ParsedHashRoute {
  if (/^#\/wheel(?:\?.*)?$/.test(hash)) {
    return { isWheel: true, listId: null, shareCode: null };
  }
  const match = hash.match(/^#\/list\/([^?]+)(?:\?(.*))?$/);
  if (!match) return { isWheel: false, listId: null, shareCode: null };
  const params = new URLSearchParams(match[2] ?? '');
  return { isWheel: false, listId: match[1], shareCode: params.get('share') };
}
