import type { CSSProperties } from 'react';

interface AmbientBackdropProps {
  yatoMode: boolean;
}

interface MoteConfig {
  id: number;
  left: string;
  top: string;
  size: number;
  duration: number;
  delay: number;
  dx: string;
  dy: string;
  opacity: number;
  elongated?: boolean;
}

const MOTES: MoteConfig[] = [
  { id: 1, left: '4%', top: '82%', size: 4, duration: 14, delay: 0, dx: '26px', dy: '-260px', opacity: 0.45 },
  { id: 2, left: '9%', top: '65%', size: 3, duration: 18, delay: 2.2, dx: '-18px', dy: '-300px', opacity: 0.35, elongated: true },
  { id: 3, left: '16%', top: '92%', size: 5, duration: 16, delay: 4.5, dx: '35px', dy: '-340px', opacity: 0.4 },
  { id: 4, left: '28%', top: '88%', size: 3, duration: 20, delay: 1.4, dx: '-24px', dy: '-280px', opacity: 0.25 },
  { id: 5, left: '42%', top: '95%', size: 4, duration: 17, delay: 6.1, dx: '22px', dy: '-310px', opacity: 0.28, elongated: true },
  { id: 6, left: '58%', top: '90%', size: 3, duration: 19, delay: 3.3, dx: '-30px', dy: '-290px', opacity: 0.25 },
  { id: 7, left: '71%', top: '85%', size: 4, duration: 15, delay: 5.0, dx: '28px', dy: '-320px', opacity: 0.32 },
  { id: 8, left: '84%', top: '92%', size: 5, duration: 14, delay: 0.8, dx: '-20px', dy: '-350px', opacity: 0.42, elongated: true },
  { id: 9, left: '91%', top: '72%', size: 4, duration: 16, delay: 3.7, dx: '-28px', dy: '-260px', opacity: 0.48 },
  { id: 10, left: '96%', top: '84%', size: 3, duration: 13, delay: 7.2, dx: '-16px', dy: '-280px', opacity: 0.45 },
  { id: 11, left: '2%', top: '42%', size: 3, duration: 19, delay: 5.6, dx: '34px', dy: '-220px', opacity: 0.38 },
  { id: 12, left: '95%', top: '38%', size: 4, duration: 17, delay: 2.8, dx: '-32px', dy: '-240px', opacity: 0.4, elongated: true },
];

/**
 * Stylized Edo cloud-swirl (kumomon) crest — echoes Gintoki's iconic swirling
 * sky-blue kimono wave pattern in Silver Mode, and smoothly shifts to crimson in Yato Mode.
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
        strokeWidth="3.5"
        strokeLinecap="round"
        style={{ transition: 'stroke 0.7s ease' }}
      />
      <path
        d="M-20 278 C 72 280, 118 238, 144 192 C 172 142, 224 106, 288 118 C 338 128, 366 172, 344 212 C 324 248, 276 248, 266 214 C 258 188, 282 166, 306 176"
        stroke="var(--sl-cloud-stroke)"
        strokeWidth="2.5"
        strokeLinecap="round"
        style={{ transition: 'stroke 0.7s ease' }}
      />
      <path
        d="M120 96 C 154 44, 226 26, 286 52 C 336 74, 356 126, 326 164"
        stroke="var(--sl-cloud-stroke)"
        strokeWidth="2.2"
        strokeLinecap="round"
        style={{ transition: 'stroke 0.7s ease' }}
      />
      <path
        d="M276 92 C 324 44, 408 38, 464 78 C 510 112, 514 174, 474 206 C 442 232, 396 222, 392 188 C 388 162, 414 146, 434 160"
        stroke="var(--sl-cloud-stroke)"
        strokeWidth="3"
        strokeLinecap="round"
        style={{ transition: 'stroke 0.7s ease' }}
      />
      <path
        d="M38 308 C 138 304, 212 268, 294 268 C 372 268, 444 294, 540 248"
        stroke="var(--sl-cloud-stroke)"
        strokeWidth="2"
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

export function AmbientBackdrop({ yatoMode }: AmbientBackdropProps) {
  return (
    <div
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      aria-hidden="true"
    >
      {/* Silver Soul radial aura (crossfades smoothly with Yato aura) */}
      <div
        className="absolute inset-0 transition-opacity duration-700 ease-out"
        style={{
          opacity: yatoMode ? 0 : 1,
          backgroundImage:
            'radial-gradient(ellipse 75% 50% at 10% -8%, rgba(56, 189, 248, 0.15), transparent 62%), radial-gradient(ellipse 65% 50% at 92% 102%, rgba(125, 211, 252, 0.11), transparent 60%), radial-gradient(ellipse 45% 35% at 50% 108%, rgba(217, 56, 46, 0.05), transparent 55%)',
        }}
      />

      {/* Yato Mode radial aura */}
      <div
        className="absolute inset-0 transition-opacity duration-700 ease-out"
        style={{
          opacity: yatoMode ? 1 : 0,
          backgroundImage:
            'radial-gradient(ellipse 75% 50% at 10% -8%, rgba(239, 68, 68, 0.2), transparent 62%), radial-gradient(ellipse 65% 50% at 92% 102%, rgba(220, 38, 38, 0.16), transparent 60%), radial-gradient(ellipse 50% 35% at 52% -10%, rgba(251, 146, 60, 0.08), transparent 55%)',
        }}
      />

      {/* Swirling Edo cloud-wave crests anchored cleanly in outer viewport corners */}
      <div
        className="absolute -top-8 -left-12 w-[520px] opacity-90 sm:w-[640px]"
        style={{
          transform: 'scaleY(-1)',
          animation: 'cloud-breathe 16s ease-in-out infinite',
        }}
      >
        <EdoCloudSwirl className="h-auto w-full" />
      </div>
      <div
        className="absolute -right-12 -bottom-10 w-[520px] opacity-90 sm:w-[680px]"
        style={{
          transform: 'scaleX(-1)',
          animation: 'cloud-breathe 20s ease-in-out 3s infinite',
        }}
      >
        <EdoCloudSwirl className="h-auto w-full" />
      </div>

      {/* Floating silver-ice motes / rising Yato crimson embers */}
      {MOTES.map((m) => {
        const style: CSSProperties = {
          left: m.left,
          top: m.top,
          width: m.elongated ? `${m.size * 2.2}px` : `${m.size}px`,
          height: `${m.size}px`,
          borderRadius: '9999px',
          backgroundColor: yatoMode ? '#f87171' : '#bae6fd',
          boxShadow: yatoMode
            ? '0 0 10px rgba(239, 68, 68, 0.9)'
            : '0 0 8px rgba(125, 211, 252, 0.75)',
          transition: 'background-color 0.7s ease, box-shadow 0.7s ease',
          animation: `drift-mote ${yatoMode ? m.duration * 0.72 : m.duration}s linear ${m.delay}s infinite`,
          ['--mote-dx' as string]: m.dx,
          ['--mote-dy' as string]: m.dy,
          ['--mote-opacity' as string]: String(yatoMode ? Math.min(0.75, m.opacity * 1.4) : m.opacity),
        };
        return <span key={m.id} className="absolute opacity-0" style={style} />;
      })}

      {/* Smoothly fading blood-moon edge vignette while Yato Mode is active */}
      <div
        className="absolute inset-0 transition-opacity duration-700 ease-out"
        style={{ opacity: yatoMode ? 1 : 0 }}
      >
        <div className="yato-vignette h-full w-full" />
      </div>

      {/* Subtle bottom horizon glow line */}
      <div
        className="absolute inset-x-0 bottom-0 h-px transition-all duration-700"
        style={{
          background:
            'linear-gradient(90deg, transparent, var(--sl-hairline-mid) 50%, transparent)',
        }}
      />
    </div>
  );
}
