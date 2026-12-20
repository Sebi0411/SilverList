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

      {/* Bold Swirling Edo Cloud-Wave Crests in outer corners */}
      <div
        className="absolute -top-6 -left-10 w-[560px] opacity-95 sm:w-[700px]"
        style={{
          transform: 'scaleY(-1)',
          animation: 'cloud-breathe 16s ease-in-out infinite',
        }}
      >
        <EdoCloudSwirl className="h-auto w-full" />
      </div>
      <div
        className="absolute -right-10 -bottom-10 w-[560px] opacity-95 sm:w-[720px]"
        style={{
          transform: 'scaleX(-1)',
          animation: 'cloud-breathe 20s ease-in-out 3s infinite',
        }}
      >
        <EdoCloudSwirl className="h-auto w-full" />
      </div>

      {/* Soft bottom-left counterweight Edo cloud-scroll (visible on shorter views like The Wheel™) */}
      <div
        className="absolute -bottom-12 -left-16 w-[380px] opacity-55 sm:w-[440px]"
        style={{
          animation: 'cloud-breathe 22s ease-in-out 5s infinite',
        }}
      >
        <EdoCloudSwirl className="h-auto w-full" />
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
