interface AmbientBackdropProps {
  yatoMode: boolean;
  thermalPulse: { key: number; kind: 'heat' | 'cool' } | null;
}

/**
 * Stylized Edo cloud-swirl (kumomon) crests echoing Gintoki's iconic kimono wave motif.
 * Layered cleanly behind the interactive HTML5 EdoCanvas engine.
 */
function EdoCloudSwirl({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 560 320"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M-30 250 C 40 250, 72 212, 92 178 C 114 140, 152 124, 198 134 C 232 141, 250 172, 232 198 C 216 221, 184 218, 178 196 C 173 178, 188 164, 204 170"
        stroke="var(--sl-cloud-stroke)"
        strokeWidth="3.8"
        strokeLinecap="round"
        style={{ transition: 'stroke 0.7s ease' }}
      />
      <path
        d="M-20 278 C 72 280, 118 238, 144 192 C 172 142, 224 106, 288 118 C 338 128, 366 172, 344 212 C 324 248, 276 248, 266 214 C 258 188, 282 166, 306 176"
        stroke="var(--sl-cloud-stroke)"
        strokeWidth="2.8"
        strokeLinecap="round"
        style={{ transition: 'stroke 0.7s ease' }}
      />
      <path
        d="M120 96 C 154 44, 226 26, 286 52 C 336 74, 356 126, 326 164"
        stroke="var(--sl-cloud-stroke)"
        strokeWidth="2.4"
        strokeLinecap="round"
        style={{ transition: 'stroke 0.7s ease' }}
      />
      <path
        d="M276 92 C 324 44, 408 38, 464 78 C 510 112, 514 174, 474 206 C 442 232, 396 222, 392 188 C 388 162, 414 146, 434 160"
        stroke="var(--sl-cloud-stroke)"
        strokeWidth="3.2"
        strokeLinecap="round"
        style={{ transition: 'stroke 0.7s ease' }}
      />
      <path
        d="M38 308 C 138 304, 212 268, 294 268 C 372 268, 444 294, 540 248"
        stroke="var(--sl-cloud-stroke)"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeDasharray="18 10 4 10"
        style={{ transition: 'stroke 0.7s ease' }}
      />
      <path
        d="M-30 250 C 40 250, 72 212, 92 178 C 114 140, 152 124, 198 134 C 232 141, 250 172, 232 198 C 216 221, 184 218, 178 196 L 144 192 C 172 142, 224 106, 288 118 C 338 128, 366 172, 344 212 L 540 248 L 540 320 L -30 320 Z"
        fill="var(--sl-cloud-fill)"
        style={{ transition: 'fill 0.7s ease' }}
      />
    </svg>
  );
}

/**
 * Builds a C1-smooth Edo kumomon (cloud-wave) spiral nested cleanly inside a wave dome.
 */
function buildKumomonSpiral(
  cx: number,
  cy: number,
  r: number,
  leadInX: number,
  leadInY: number,
): string {
  const n = (v: number) => v.toFixed(1);
  const cp1x = leadInX + (cx - leadInX) * 0.52;
  const cp2x = cx - 0.78 * r;
  const topY = cy - 0.95 * r;

  return [
    `M ${n(leadInX)} ${n(leadInY)}`,
    `C ${n(cp1x)} ${n(leadInY)}, ${n(cp2x)} ${n(topY)}, ${n(cx + 0.08 * r)} ${n(topY)}`,
    `C ${n(cx + 0.84 * r)} ${n(topY)}, ${n(cx + 1.02 * r)} ${n(cy - 0.24 * r)}, ${n(cx + 0.82 * r)} ${n(cy + 0.34 * r)}`,
    `C ${n(cx + 0.62 * r)} ${n(cy + 0.86 * r)}, ${n(cx - 0.06 * r)} ${n(cy + 0.9 * r)}, ${n(cx - 0.34 * r)} ${n(cy + 0.46 * r)}`,
    `C ${n(cx - 0.56 * r)} ${n(cy + 0.12 * r)}, ${n(cx - 0.32 * r)} ${n(cy - 0.36 * r)}, ${n(cx + 0.06 * r)} ${n(cy - 0.32 * r)}`,
    `C ${n(cx + 0.32 * r)} ${n(cy - 0.28 * r)}, ${n(cx + 0.38 * r)} ${n(cy - 0.02 * r)}, ${n(cx + 0.2 * r)} ${n(cy + 0.12 * r)}`,
  ].join(' ');
}

/**
 * Single unbroken C1-smooth wave contour spanning left-to-right across all 4 kumomon domes.
 * Shared by both the continuous silhouette fill and the outer ribbon stroke so layers never clash.
 */
const BOTTOM_OUTER_WAVE =
  'M -40 262 C 45 262, 95 146, 195 146 C 295 146, 335 266, 430 266 C 525 266, 585 194, 690 194 C 795 194, 845 272, 945 272 C 1045 272, 1095 190, 1195 190 C 1295 190, 1340 260, 1435 260 C 1535 260, 1590 114, 1715 114 C 1835 114, 1885 206, 1960 206';

const BOTTOM_SWIRLS: Array<{
  cx: number;
  cy: number;
  r: number;
  leadInX: number;
  leadInY: number;
  strokeWidth: number;
  opacity?: number;
}> = [
  // Dome 1 — Left framing crest
  { cx: 205, cy: 221, r: 47, leadInX: 18, leadInY: 262, strokeWidth: 3.1, opacity: 0.92 },
  // Dome 2 — Center-left calm curl
  { cx: 695, cy: 247, r: 31, leadInX: 515, leadInY: 266, strokeWidth: 2.6, opacity: 0.84 },
  // Dome 3 — Center-right calm curl
  { cx: 1200, cy: 245, r: 32, leadInX: 1025, leadInY: 268, strokeWidth: 2.6, opacity: 0.86 },
  // Dome 4 — Grand bottom-right kumomon crest
  { cx: 1725, cy: 206, r: 61, leadInX: 1500, leadInY: 258, strokeWidth: 3.3, opacity: 1 },
];

/**
 * Full-width continuous Edo cloud-wave frieze spanning seamlessly across the entire bottom edge.
 * Strictly nested parallel ribbons (no crossing strokes) echoing Gintoki's kimono wave motif.
 */
function EdoBottomCloudFrieze({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 1920 320"
      preserveAspectRatio="xMidYMax slice"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Single unified cloud-wave silhouette bounded cleanly by the outer contour */}
      <path
        d={`${BOTTOM_OUTER_WAVE} L 1960 340 L -40 340 Z`}
        fill="var(--sl-cloud-fill)"
        style={{ transition: 'fill 0.7s ease' }}
      />

      {/* Continuous outer wave contour tying all four crests together */}
      <path
        d={BOTTOM_OUTER_WAVE}
        stroke="var(--sl-cloud-stroke)"
        strokeWidth="2.6"
        strokeLinecap="round"
        style={{ transition: 'stroke 0.7s ease' }}
      />

      {/* Nested kumomon spirals tucked cleanly inside each dome with parallel spacing */}
      {BOTTOM_SWIRLS.map((swirl, i) => (
        <path
          key={i}
          d={buildKumomonSpiral(swirl.cx, swirl.cy, swirl.r, swirl.leadInX, swirl.leadInY)}
          stroke="var(--sl-cloud-stroke)"
          strokeWidth={swirl.strokeWidth}
          strokeLinecap="round"
          opacity={swirl.opacity ?? 1}
          style={{ transition: 'stroke 0.7s ease' }}
        />
      ))}

      {/* Subtle parallel outer halo arc framing the left crest */}
      <path
        d="M -40 198 C 45 144, 118 112, 205 112 C 272 112, 322 142, 368 182"
        stroke="var(--sl-cloud-stroke)"
        strokeWidth="2.0"
        strokeLinecap="round"
        opacity="0.55"
        style={{ transition: 'stroke 0.7s ease' }}
      />

      {/* Parallel outer halo arc framing the grand right crest */}
      <path
        d="M 1570 154 C 1625 96, 1665 76, 1735 76 C 1815 76, 1885 112, 1960 156"
        stroke="var(--sl-cloud-stroke)"
        strokeWidth="2.2"
        strokeLinecap="round"
        opacity="0.68"
        style={{ transition: 'stroke 0.7s ease' }}
      />

      {/* Calm dashed sea-foam line running strictly beneath all four spirals */}
      <path
        d="M -40 296 C 75 296, 125 284, 205 284 C 295 284, 345 302, 435 302 C 535 302, 605 292, 695 292 C 790 292, 855 304, 945 304 C 1040 304, 1110 290, 1200 290 C 1295 290, 1355 300, 1440 300 C 1545 300, 1625 280, 1725 280 C 1825 280, 1885 292, 1960 292"
        stroke="var(--sl-cloud-stroke)"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeDasharray="18 10 4 10"
        opacity="0.65"
        style={{ transition: 'stroke 0.7s ease' }}
      />
    </svg>
  );
}

export function AmbientBackdrop({ yatoMode, thermalPulse }: AmbientBackdropProps) {
  return (
    <>
      <div
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
        aria-hidden="true"
      >
      {/* Silver Soul radial aura */}
      <div
        className="absolute inset-0 transition-opacity duration-700 ease-out"
        style={{
          opacity: yatoMode ? 0 : 1,
          backgroundImage:
            'radial-gradient(ellipse 80% 55% at 8% -10%, rgba(56, 189, 248, 0.18), transparent 62%), radial-gradient(ellipse 68% 52% at 92% 104%, rgba(125, 211, 252, 0.13), transparent 60%), radial-gradient(ellipse 45% 35% at 50% 108%, rgba(217, 56, 46, 0.06), transparent 55%)',
        }}
      />

      {/* Yoshiwara Yato Mode radial aura */}
      <div
        className="absolute inset-0 transition-opacity duration-700 ease-out"
        style={{
          opacity: yatoMode ? 1 : 0,
          backgroundImage:
            'radial-gradient(ellipse 80% 55% at 8% -10%, rgba(239, 68, 68, 0.25), transparent 62%), radial-gradient(ellipse 68% 52% at 92% 104%, rgba(220, 38, 38, 0.2), transparent 60%), radial-gradient(ellipse 52% 38% at 52% -10%, rgba(251, 146, 60, 0.11), transparent 55%)',
        }}
      />

      {/* Bold Swirling Edo Cloud-Wave Crest in top-left corner */}
      <div
        className="absolute -top-6 -left-10 w-[560px] opacity-95 sm:w-[700px]"
        style={{
          transform: 'scaleY(-1)',
          animation: 'cloud-breathe 16s ease-in-out infinite',
        }}
      >
        <EdoCloudSwirl className="h-auto w-full" />
      </div>

      {/* Continuous Full-Width Edo Cloud-Wave Frieze across the entire bottom edge */}
      <div
        className="absolute -inset-x-8 -bottom-6 h-[clamp(210px,16.7vw,380px)] opacity-95"
        style={{
          animation: 'cloud-breathe 20s ease-in-out 3s infinite',
        }}
      >
        <EdoBottomCloudFrieze className="h-full w-full" />
      </div>

      {/* Smoothly fading Yoshiwara blood-moon vignette while Yato Mode is active */}
      <div
        className="absolute inset-0 transition-opacity duration-700 ease-out"
        style={{ opacity: yatoMode ? 1 : 0 }}
      >
        <div className="yato-vignette h-full w-full" />
      </div>

      {/* Bottom neon horizon hairline */}
      <div
        className="absolute inset-x-0 bottom-0 h-[2px] transition-all duration-700"
        style={{
          background:
            'linear-gradient(90deg, transparent, var(--sl-hairline-mid) 50%, transparent)',
        }}
      />
    </div>

    {/* Foreground thermal edge pulse when heating up (Yato) or cooling down (Silver) */}
    {thermalPulse && (
      <div
        key={thermalPulse.key}
        aria-hidden="true"
        className={`pointer-events-none fixed inset-0 z-[55] ${
          thermalPulse.kind === 'heat' ? 'thermal-pulse-heat' : 'thermal-pulse-cool'
        }`}
      />
    )}
    </>
  );
}
