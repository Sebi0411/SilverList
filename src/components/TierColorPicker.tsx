import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Pipette, X } from 'lucide-react';
import { TIER_COLOR_PRESETS } from '../lib/sampleData';

const CURATED_SWATCHES = [
  ...TIER_COLOR_PRESETS,
  '#ef4444', // crimson
  '#f97316', // tangerine
  '#eab308', // gold
  '#10b981', // emerald
  '#14b8a6', // teal
  '#3b82f6', // cobalt
  '#a855f7', // violet
  '#ec4899', // magenta
  '#e2e8f0', // platinum
];

interface HsvColor {
  h: number; // 0..360
  s: number; // 0..100
  v: number; // 0..100
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

export function isDarkHexColor(hex: string): boolean {
  const clean = normalizeHex(hex);
  if (!clean) return false;
  const r = parseInt(clean.slice(1, 3), 16);
  const g = parseInt(clean.slice(3, 5), 16);
  const b = parseInt(clean.slice(5, 7), 16);
  const yiq = (r * 299 + g * 587 + b * 114) / 255000;
  return yiq < 0.42;
}

function normalizeHex(input: string): string | null {
  const trimmed = input.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(trimmed)) {
    return `#${trimmed.toLowerCase()}`;
  }
  if (/^[0-9a-fA-F]{3}$/.test(trimmed)) {
    const expanded = trimmed
      .split('')
      .map((c) => c + c)
      .join('');
    return `#${expanded.toLowerCase()}`;
  }
  return null;
}

function hexToHsv(hex: string): HsvColor {
  const clean = normalizeHex(hex) ?? '#38bdf8';
  const r = parseInt(clean.slice(1, 3), 16) / 255;
  const g = parseInt(clean.slice(3, 5), 16) / 255;
  const b = parseInt(clean.slice(5, 7), 16) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;

  let h = 0;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
    else if (max === g) h = ((b - r) / d + 2) * 60;
    else h = ((r - g) / d + 4) * 60;
  }

  const s = max === 0 ? 0 : (d / max) * 100;
  const v = max * 100;
  return { h, s, v };
}

function hsvToHex({ h, s, v }: HsvColor): string {
  const sn = clamp(s, 0, 100) / 100;
  const vn = clamp(v, 0, 100) / 100;
  const c = vn * sn;
  const hh = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((hh % 2) - 1));
  const m = vn - c;

  let r = 0;
  let g = 0;
  let b = 0;
  if (hh < 1) [r, g, b] = [c, x, 0];
  else if (hh < 2) [r, g, b] = [x, c, 0];
  else if (hh < 3) [r, g, b] = [0, c, x];
  else if (hh < 4) [r, g, b] = [0, x, c];
  else if (hh < 5) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];

  const toHex = (n: number) =>
    Math.round((n + m) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

interface TierColorPickerProps {
  tierLabel: string;
  color: string;
  anchorEl: HTMLElement | null;
  onPreview: (hex: string) => void;
  onCommit: (hex: string) => void;
  onClose: () => void;
}

export function TierColorPicker({
  tierLabel,
  color,
  anchorEl,
  onPreview,
  onCommit,
  onClose,
}: TierColorPickerProps) {
  const [hsv, setHsv] = useState<HsvColor>(() => hexToHsv(color));
  const [hexDraft, setHexDraft] = useState<string>(() => (normalizeHex(color) ?? color).toUpperCase());
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  const popoverRef = useRef<HTMLDivElement | null>(null);
  const svBoxRef = useRef<HTMLDivElement | null>(null);
  const hueBarRef = useRef<HTMLDivElement | null>(null);
  const latestHexRef = useRef<string>(normalizeHex(color) ?? color);
  const draggingRef = useRef<'sv' | 'hue' | null>(null);

  const currentHex = hsvToHex(hsv);
  latestHexRef.current = currentHex;

  // Sync if color prop changes externally (e.g. switching to another tier)
  useEffect(() => {
    const clean = normalizeHex(color);
    if (clean && clean !== latestHexRef.current) {
      setHsv(hexToHsv(clean));
      setHexDraft(clean.toUpperCase());
      latestHexRef.current = clean;
    }
  }, [color]);

  // Position popover neatly to the left of the anchor button, clamped inside viewport
  const updatePosition = useCallback(() => {
    if (!anchorEl) return;
    const rect = anchorEl.getBoundingClientRect();
    const popW = 264;
    const popH = popoverRef.current?.offsetHeight ?? 356;
    const margin = 12;

    let left = rect.left - popW - 10;
    if (left < margin) {
      left = Math.min(window.innerWidth - popW - margin, rect.right + 10);
    }
    left = clamp(left, margin, window.innerWidth - popW - margin);

    const idealTop = rect.top + rect.height / 2 - popH / 2;
    const top = clamp(idealTop, margin, window.innerHeight - popH - margin);
    setPos({ top, left });
  }, [anchorEl]);

  useLayoutEffect(() => {
    updatePosition();
  }, [updatePosition]);

  useEffect(() => {
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [updatePosition]);

  // Close on click outside or Escape
  useEffect(() => {
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        popoverRef.current?.contains(target) ||
        anchorEl?.contains(target)
      ) {
        return;
      }
      onClose();
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [anchorEl, onClose]);

  const applyHsv = useCallback(
    (next: HsvColor, commit = false) => {
      setHsv(next);
      const hex = hsvToHex(next);
      latestHexRef.current = hex;
      setHexDraft(hex.toUpperCase());
      onPreview(hex);
      if (commit) onCommit(hex);
    },
    [onPreview, onCommit],
  );

  const updateSvFromPointer = useCallback(
    (clientX: number, clientY: number) => {
      const box = svBoxRef.current;
      if (!box) return;
      const rect = box.getBoundingClientRect();
      const s = clamp(((clientX - rect.left) / rect.width) * 100, 0, 100);
      const v = clamp((1 - (clientY - rect.top) / rect.height) * 100, 0, 100);
      applyHsv({ h: hsv.h, s, v }, false);
    },
    [hsv.h, applyHsv],
  );

  const updateHueFromPointer = useCallback(
    (clientX: number) => {
      const bar = hueBarRef.current;
      if (!bar) return;
      const rect = bar.getBoundingClientRect();
      const h = clamp(((clientX - rect.left) / rect.width) * 360, 0, 359.9);
      applyHsv({ h, s: hsv.s, v: hsv.v }, false);
    },
    [hsv.s, hsv.v, applyHsv],
  );

  const handleSvPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    draggingRef.current = 'sv';
    e.currentTarget.setPointerCapture(e.pointerId);
    updateSvFromPointer(e.clientX, e.clientY);
  };

  const handleSvPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (draggingRef.current !== 'sv') return;
    updateSvFromPointer(e.clientX, e.clientY);
  };

  const handleHuePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    draggingRef.current = 'hue';
    e.currentTarget.setPointerCapture(e.pointerId);
    updateHueFromPointer(e.clientX);
  };

  const handleHuePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (draggingRef.current !== 'hue') return;
    updateHueFromPointer(e.clientX);
  };

  const handlePointerUp = () => {
    if (draggingRef.current) {
      draggingRef.current = null;
      onCommit(latestHexRef.current);
    }
  };

  const handleSelectSwatch = (swatchHex: string) => {
    const clean = normalizeHex(swatchHex) ?? swatchHex;
    setHsv(hexToHsv(clean));
    setHexDraft(clean.toUpperCase());
    latestHexRef.current = clean;
    onPreview(clean);
    onCommit(clean);
  };

  const handleHexChange = (value: string) => {
    setHexDraft(value);
    const valid = normalizeHex(value);
    if (valid) {
      setHsv(hexToHsv(valid));
      latestHexRef.current = valid;
      onPreview(valid);
    }
  };

  const commitHexDraft = () => {
    const valid = normalizeHex(hexDraft);
    if (valid) {
      setHexDraft(valid.toUpperCase());
      onCommit(valid);
    } else {
      setHexDraft(latestHexRef.current.toUpperCase());
    }
  };

  const supportsEyeDropper =
    typeof window !== 'undefined' && 'EyeDropper' in window;

  const handleEyeDropper = async () => {
    try {
      const EyeDropperCtor = (
        window as unknown as {
          EyeDropper?: new () => { open: () => Promise<{ sRGBHex: string }> };
        }
      ).EyeDropper;
      if (!EyeDropperCtor) return;
      const result = await new EyeDropperCtor().open();
      if (result?.sRGBHex) {
        handleSelectSwatch(result.sRGBHex);
      }
    } catch {
      // User cancelled eyedropper
    }
  };

  const pureHueHex = hsvToHex({ h: hsv.h, s: 100, v: 100 });
  const previewDark = isDarkHexColor(currentHex);

  return createPortal(
    <div
      ref={popoverRef}
      style={{
        position: 'fixed',
        top: pos?.top ?? -9999,
        left: pos?.left ?? -9999,
        width: 264,
        visibility: pos ? 'visible' : 'hidden',
      }}
      className="manga-panel silver-top-hairline z-[80] rounded-xl p-3 text-slate-100 select-none"
      role="dialog"
      aria-label={`Pick color for tier ${tierLabel}`}
    >
      {/* Header with live tier badge preview */}
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={`inline-flex h-6 min-w-[28px] max-w-[96px] items-center justify-center truncate rounded-md px-2 text-xs font-extrabold shadow-sm ${
              previewDark ? 'text-white' : 'text-zinc-950'
            }`}
            style={{
              backgroundColor: currentHex,
              fontFamily: 'var(--font-display)',
            }}
          >
            {tierLabel}
          </span>
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Tier Color
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-md p-1 text-slate-400 transition hover:bg-white/[0.08] hover:text-white"
          aria-label="Close color picker"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* 2D Saturation / Value Canvas */}
      <div
        ref={svBoxRef}
        onPointerDown={handleSvPointerDown}
        onPointerMove={handleSvPointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="relative h-36 w-full cursor-crosshair overflow-hidden rounded-lg border border-white/15"
        style={{ backgroundColor: pureHueHex }}
      >
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background: 'linear-gradient(to right, #ffffff, rgba(255,255,255,0))',
          }}
        />
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background: 'linear-gradient(to top, #000000, rgba(0,0,0,0))',
          }}
        />
        <div
          className="pointer-events-none absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1.5px_rgba(0,0,0,0.75),0_2px_6px_rgba(0,0,0,0.8)]"
          style={{
            left: `${hsv.s}%`,
            top: `${100 - hsv.v}%`,
            backgroundColor: currentHex,
          }}
        />
      </div>

      {/* Rainbow Hue Slider */}
      <div className="mt-3">
        <div
          ref={hueBarRef}
          onPointerDown={handleHuePointerDown}
          onPointerMove={handleHuePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="relative h-3.5 w-full cursor-ew-resize rounded-full border border-white/15"
          style={{
            background:
              'linear-gradient(to right, #ff0000 0%, #ffff00 17%, #00ff00 33%, #00ffff 50%, #0000ff 67%, #ff00ff 83%, #ff0000 100%)',
          }}
        >
          <div
            className="pointer-events-none absolute top-1/2 h-4.5 w-4.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1.5px_rgba(0,0,0,0.75)]"
            style={{
              left: `${(hsv.h / 360) * 100}%`,
              backgroundColor: pureHueHex,
            }}
          />
        </div>
      </div>

      {/* Hex Input + Optional Eyedropper */}
      <div className="mt-3 flex items-center gap-2">
        <div className="relative flex-1">
          <span
            className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 rounded-sm border border-white/25"
            style={{ backgroundColor: currentHex }}
          />
          <input
            type="text"
            value={hexDraft}
            onChange={(e) => handleHexChange(e.target.value)}
            onBlur={commitHexDraft}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                commitHexDraft();
                onClose();
              }
            }}
            spellCheck={false}
            maxLength={7}
            aria-label="Hex color code"
            className="w-full rounded-lg border border-white/[0.12] bg-[#05070c] py-1.5 pr-2.5 pl-8 font-mono text-xs font-semibold uppercase text-slate-100 outline-none transition focus:border-white/35"
          />
        </div>
        {supportsEyeDropper && (
          <button
            type="button"
            onClick={handleEyeDropper}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/[0.12] bg-white/[0.04] text-slate-300 transition hover:border-white/30 hover:bg-white/[0.1] hover:text-white"
            title="Pick color from screen"
            aria-label="Pick color from screen"
          >
            <Pipette className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Curated Quick Swatches (6x3 spacious grid — zero overlap) */}
      <div className="mt-3 border-t border-white/[0.08] pt-2.5">
        <p className="mb-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-500">
          Presets
        </p>
        <div className="grid grid-cols-6 gap-2">
          {CURATED_SWATCHES.map((swatch) => {
            const active = swatch.toLowerCase() === currentHex.toLowerCase();
            const darkSwatch = isDarkHexColor(swatch);
            return (
              <button
                key={swatch}
                type="button"
                onClick={() => handleSelectSwatch(swatch)}
                title={swatch.toUpperCase()}
                aria-label={`Select color ${swatch}`}
                className={`flex h-7 w-7 items-center justify-center rounded-lg border transition hover:scale-110 ${
                  active
                    ? 'scale-105 border-white ring-2 ring-white/40'
                    : 'border-white/15 hover:border-white/60'
                }`}
                style={{ backgroundColor: swatch }}
              >
                {active && (
                  <Check
                    className={`h-3.5 w-3.5 stroke-[3] ${
                      darkSwatch ? 'text-white' : 'text-zinc-950'
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>,
    document.body,
  );
}
