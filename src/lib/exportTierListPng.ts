import type { TierItem, TierList, TierRow } from '../types';
import { isDarkHexColor } from './colorUtils';
import { WATCH_STATUS_BADGES, type CardSize } from './cardDisplay';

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

function getTierKanji(label: string, index: number): string {
  const key = label.trim().toUpperCase();
  return KANJI_BY_LETTER[key] ?? KANJI_FALLBACK[index % KANJI_FALLBACK.length];
}

const PNG_CARD_SIZES: Record<CardSize, { w: number; h: number; gap: number }> = {
  compact: { w: 94, h: 130, gap: 10 },
  normal: { w: 120, h: 166, gap: 12 },
  large: { w: 152, h: 210, gap: 14 },
};

/**
 * Append a cache-busting query param so browsers never reuse the non-CORS <img>
 * cache entry from the TierBoard when Canvas requests CORS-enabled cover images.
 */
function withCorsCacheBuster(url: string): string {
  try {
    const parsed = new URL(url);
    parsed.searchParams.set('sl_cors', '1');
    return parsed.toString();
  } catch {
    return url.includes('?') ? `${url}&sl_cors=1` : `${url}?sl_cors=1`;
  }
}

function loadCorsImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => {
      img.src = '';
      resolve(null);
    }, 9000);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = withCorsCacheBuster(url);
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length === maxLines - 1) {
        const rest = [current, ...words.slice(i + 1)].join(' ');
        let clipped = rest;
        while (clipped.length > 1 && ctx.measureText(`${clipped}…`).width > maxWidth) {
          clipped = clipped.slice(0, -1);
        }
        lines.push(clipped.length < rest.length ? `${clipped}…` : clipped);
        return lines;
      }
    }
  }

  let finalLine = current;
  if (ctx.measureText(finalLine).width > maxWidth) {
    while (finalLine.length > 1 && ctx.measureText(`${finalLine}…`).width > maxWidth) {
      finalLine = finalLine.slice(0, -1);
    }
    finalLine = `${finalLine}…`;
  }
  lines.push(finalLine);
  return lines;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.trim().replace(/^#/, '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) {
    return `rgba(56, 189, 248, ${alpha})`;
  }
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export interface ExportTierListPngOptions {
  list: TierList;
  tiers: TierRow[];
  items: TierItem[];
  cardSize: CardSize;
  showScore: boolean;
  showStatus: boolean;
  yatoMode: boolean;
}

export async function exportTierListPng(
  options: ExportTierListPngOptions,
): Promise<{ filename: string; skippedImages: number }> {
  const { list, tiers, items, cardSize, showScore, showStatus, yatoMode } = options;

  const canvasW = 1600;
  const outerPadX = 48;
  const outerPadTop = 44;
  const headerH = 86;
  const boardX = outerPadX;
  const boardW = canvasW - outerPadX * 2;
  const plaqueW = 152;
  const rowPadX = 16;
  const rowPadY = 14;
  const footerH = 54;
  const emptyRowH = 92;

  const { w: cardW, h: cardH, gap: cardGap } = PNG_CARD_SIZES[cardSize];
  const cardsAreaW = boardW - plaqueW - rowPadX * 2;
  const cols = Math.max(1, Math.floor((cardsAreaW + cardGap) / (cardW + cardGap)));

  const orderedTiers = [...tiers].sort((a, b) => a.position - b.position);
  const grouped = new Map<string, TierItem[]>();
  for (const t of orderedTiers) grouped.set(t.id, []);
  for (const item of [...items].sort((a, b) => a.position - b.position)) {
    if (item.tier_id && grouped.has(item.tier_id)) {
      grouped.get(item.tier_id)!.push(item);
    }
  }

  const rowLayouts = orderedTiers.map((tier) => {
    const tierItems = grouped.get(tier.id) ?? [];
    const rows = tierItems.length === 0 ? 0 : Math.ceil(tierItems.length / cols);
    const height =
      rows === 0 ? emptyRowH : rowPadY * 2 + rows * cardH + Math.max(0, rows - 1) * cardGap;
    return { tier, tierItems, height };
  });

  const boardH = rowLayouts.reduce((sum, r) => sum + r.height, 0);
  const canvasH = outerPadTop + headerH + boardH + footerH;

  // Load ranked cover images in parallel (CORS-safe; missing/blocked images fall back cleanly)
  const rankedItems = rowLayouts.flatMap((r) => r.tierItems);
  const uniqueUrls = Array.from(
    new Set(rankedItems.map((i) => i.cover_url).filter((u): u is string => Boolean(u))),
  );
  const loadedEntries = await Promise.all(
    uniqueUrls.map(async (url) => [url, await loadCorsImage(url)] as const),
  );
  const imageMap = new Map<string, HTMLImageElement | null>(loadedEntries);
  let skippedImages = 0;

  const canvas = document.createElement('canvas');
  canvas.width = canvasW;
  canvas.height = canvasH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not initialize canvas for PNG export.');

  const accentHex = yatoMode ? '#ef4444' : '#38bdf8';
  const accentSoft = yatoMode ? '#fca5a5' : '#bae6fd';

  // Background
  ctx.fillStyle = '#06080d';
  ctx.fillRect(0, 0, canvasW, canvasH);

  // Subtle ambient glow at top
  const topGlow = ctx.createRadialGradient(canvasW * 0.25, 0, 40, canvasW * 0.25, 0, 720);
  topGlow.addColorStop(0, hexToRgba(accentHex, 0.14));
  topGlow.addColorStop(1, 'rgba(6, 8, 13, 0)');
  ctx.fillStyle = topGlow;
  ctx.fillRect(0, 0, canvasW, 420);

  // Header
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 42px system-ui, -apple-system, "Segoe UI", sans-serif';
  ctx.fillText(list.title.toUpperCase(), outerPadX, outerPadTop + 38);

  const rankedCount = rankedItems.length;
  ctx.textAlign = 'right';
  ctx.fillStyle = accentSoft;
  ctx.font = '700 18px ui-monospace, SFMono-Regular, Menlo, monospace';
  const modeLabel = list.mode === 'anilist_score' ? 'AUTO-SCORE TIERS' : 'MANUAL TIER LIST';
  ctx.fillText(
    `${modeLabel}  •  ${rankedCount} ${rankedCount === 1 ? 'SHOW' : 'SHOWS'}`,
    canvasW - outerPadX,
    outerPadTop + 34,
  );
  ctx.textAlign = 'left';

  // Accent hairline under header
  const lineGrad = ctx.createLinearGradient(outerPadX, 0, canvasW - outerPadX, 0);
  lineGrad.addColorStop(0, hexToRgba(accentHex, 0.85));
  lineGrad.addColorStop(0.55, hexToRgba(accentHex, 0.28));
  lineGrad.addColorStop(1, 'rgba(255, 255, 255, 0.05)');
  ctx.fillStyle = lineGrad;
  ctx.fillRect(outerPadX, outerPadTop + 56, boardW, 2);

  // Board container shadow + rounded clip
  const boardY = outerPadTop + headerH;
  ctx.save();
  drawRoundedRect(ctx, boardX, boardY, boardW, boardH, 16);
  ctx.fillStyle = '#090c14';
  ctx.fill();
  ctx.clip();

  let cursorY = boardY;
  rowLayouts.forEach(({ tier, tierItems, height }, idx) => {
    const rowY = cursorY;
    const darkPlaque = isDarkHexColor(tier.color);

    // Subtle tier color wash across row
    const wash = ctx.createLinearGradient(boardX + plaqueW, 0, boardX + boardW, 0);
    wash.addColorStop(0, hexToRgba(tier.color, 0.16));
    wash.addColorStop(0.45, hexToRgba(tier.color, 0.05));
    wash.addColorStop(1, 'rgba(9, 12, 20, 0)');
    ctx.fillStyle = wash;
    ctx.fillRect(boardX + plaqueW, rowY, boardW - plaqueW, height);

    // Plaque background + subtle clip for kanji stamp
    ctx.save();
    ctx.beginPath();
    ctx.rect(boardX, rowY, plaqueW, height);
    ctx.clip();
    ctx.fillStyle = tier.color;
    ctx.fillRect(boardX, rowY, plaqueW, height);

    // Kanji watermark
    const kanji = getTierKanji(tier.label, idx);
    ctx.fillStyle = darkPlaque ? 'rgba(255, 255, 255, 0.11)' : 'rgba(0, 0, 0, 0.09)';
    ctx.font = `700 ${Math.min(108, Math.max(72, height * 0.72))}px "Noto Serif JP", serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(kanji, boardX + plaqueW / 2, rowY + height / 2 + 2);
    ctx.restore();

    // Plaque divider
    ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
    ctx.fillRect(boardX + plaqueW - 2, rowY, 2, height);

    // Plaque label & show count
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = darkPlaque ? '#ffffff' : '#09090b';
    const isShortLabel = tier.label.trim().length <= 3;
    ctx.font = `900 ${isShortLabel ? 44 : 22}px system-ui, -apple-system, "Segoe UI", sans-serif`;
    const labelLines = isShortLabel
      ? [tier.label]
      : wrapLines(ctx, tier.label, plaqueW - 22, 2);
    const labelBlockOffset = labelLines.length > 1 ? -14 : -10;
    labelLines.forEach((ln, li) => {
      ctx.fillText(ln, boardX + plaqueW / 2, rowY + height / 2 + labelBlockOffset + li * 24);
    });

    ctx.fillStyle = darkPlaque ? 'rgba(255, 255, 255, 0.85)' : 'rgba(9, 9, 11, 0.82)';
    ctx.font = '700 14px system-ui, -apple-system, "Segoe UI", sans-serif';
    ctx.fillText(
      `${tierItems.length} ${tierItems.length === 1 ? 'show' : 'shows'}`,
      boardX + plaqueW / 2,
      rowY + height / 2 + (labelLines.length > 1 ? 30 : 22),
    );

    // Cards
    ctx.textAlign = 'left';
    tierItems.forEach((item, itemIdx) => {
      const col = itemIdx % cols;
      const row = Math.floor(itemIdx / cols);
      const cx = boardX + plaqueW + rowPadX + col * (cardW + cardGap);
      const cy = rowY + rowPadY + row * (cardH + cardGap);

      ctx.save();
      drawRoundedRect(ctx, cx, cy, cardW, cardH, 10);
      ctx.fillStyle = '#0d111b';
      ctx.fill();
      ctx.clip();

      const img = item.cover_url ? imageMap.get(item.cover_url) ?? null : null;
      if (item.cover_url && !img) skippedImages += 1;

      if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
        const imgRatio = img.naturalWidth / img.naturalHeight;
        const boxRatio = cardW / cardH;
        let dw: number;
        let dh: number;
        let ox = 0;
        let oy = 0;
        if (imgRatio > boxRatio) {
          dh = cardH;
          dw = cardH * imgRatio;
          ox = (cardW - dw) * 0.5;
        } else {
          dw = cardW;
          dh = cardW / imgRatio;
          oy = (cardH - dh) * 0.5;
        }
        ctx.drawImage(img, cx + ox, cy + oy, dw, dh);
      } else {
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(cx, cy, cardW, cardH);
      }

      // Bottom title scrim
      const scrim = ctx.createLinearGradient(0, cy + cardH * 0.52, 0, cy + cardH);
      scrim.addColorStop(0, 'rgba(4, 6, 11, 0)');
      scrim.addColorStop(0.55, 'rgba(4, 6, 11, 0.72)');
      scrim.addColorStop(1, 'rgba(4, 6, 11, 0.96)');
      ctx.fillStyle = scrim;
      ctx.fillRect(cx, cy + cardH * 0.52, cardW, cardH * 0.48);

      // Card title (up to 2 lines)
      ctx.fillStyle = '#f1f5f9';
      const fontSize = cardSize === 'compact' ? 10 : cardSize === 'large' ? 13 : 11.5;
      ctx.font = `600 ${fontSize}px system-ui, -apple-system, "Segoe UI", sans-serif`;
      ctx.textBaseline = 'bottom';
      const titleLines = wrapLines(ctx, item.title, cardW - 14, 2);
      const lineH = fontSize + 3;
      titleLines.forEach((ln, li) => {
        const yPos = cy + cardH - 8 - (titleLines.length - 1 - li) * lineH;
        ctx.fillText(ln, cx + 7, yPos);
      });

      // Optional Score badge
      if (showScore && item.user_score > 0) {
        const badgeText = `★ ${item.user_score}`;
        ctx.font = '700 11px ui-monospace, SFMono-Regular, Menlo, monospace';
        const bw = ctx.measureText(badgeText).width + 12;
        const bh = 20;
        drawRoundedRect(ctx, cx + 6, cy + 6, bw, bh, 6);
        ctx.fillStyle = 'rgba(5, 7, 12, 0.9)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(252, 211, 77, 0.5)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = '#fcd34d';
        ctx.textBaseline = 'middle';
        ctx.fillText(badgeText, cx + 12, cy + 6 + bh / 2 + 0.5);
      }

      // Optional Watch Status badge
      const statusBadge =
        showStatus && item.watch_status
          ? WATCH_STATUS_BADGES[item.watch_status.toLowerCase()]
          : undefined;
      if (statusBadge) {
        ctx.font = '800 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
        const sw = ctx.measureText(statusBadge.label).width + 10;
        const sh = 18;
        const sx = cx + cardW - sw - 6;
        const sy = cy + 6;
        drawRoundedRect(ctx, sx, sy, sw, sh, 5);
        ctx.fillStyle = statusBadge.bgHex;
        ctx.fill();
        ctx.strokeStyle = statusBadge.borderHex;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = statusBadge.textHex;
        ctx.textBaseline = 'middle';
        ctx.fillText(statusBadge.label, sx + 5, sy + sh / 2 + 0.5);
      }

      ctx.restore();

      // Card border
      drawRoundedRect(ctx, cx, cy, cardW, cardH, 10);
      ctx.strokeStyle =
        idx === 0 ? hexToRgba(tier.color, 0.65) : 'rgba(255, 255, 255, 0.16)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    });

    // Empty row placeholder
    if (tierItems.length === 0) {
      ctx.fillStyle = 'rgba(148, 163, 184, 0.5)';
      ctx.font = '500 14px system-ui, -apple-system, "Segoe UI", sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText('—', boardX + plaqueW + 24, rowY + height / 2);
    }

    // Row separator
    if (idx < rowLayouts.length - 1) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.fillRect(boardX, rowY + height - 2, boardW, 2);
    }

    cursorY += height;
  });

  ctx.restore();

  // Outer board border
  drawRoundedRect(ctx, boardX, boardY, boardW, boardH, 16);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Subtle footer watermark
  ctx.fillStyle = 'rgba(148, 163, 184, 0.65)';
  ctx.font = '700 14px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText('SILVERLIST', outerPadX, boardY + boardH + footerH / 2);

  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(100, 116, 139, 0.85)';
  ctx.font = '500 13px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(new Date().toISOString().slice(0, 10), canvasW - outerPadX, boardY + boardH + footerH / 2);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Browser could not encode PNG image.'))),
      'image/png',
    );
  });

  const slug =
    list.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'silverlist';
  const filename = `${slug}.png`;

  const downloadUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = downloadUrl;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(downloadUrl);

  return { filename, skippedImages };
}
