import { useEffect, useRef, type ReactNode } from 'react';

interface HoloCardProps {
  children: ReactNode;
  className?: string;
  intensity?: number;
  disabled?: boolean;
}

/**
 * Silky 60/120fps 3D cursor-tracked perspective tilt wrapper.
 * Uses direct DOM ref + rAF LERP interpolation against the stationary outer hitbox
 * (zero React re-renders, zero hover-rect feedback jitter, no glare overlay).
 */
export function HoloCard({
  children,
  className = '',
  intensity = 11,
  disabled = false,
}: HoloCardProps) {
  const outerRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const targetRef = useRef({ rx: 0, ry: 0, scale: 1 });
  const currentRef = useRef({ rx: 0, ry: 0, scale: 1 });
  const rafRef = useRef<number | null>(null);

  const startLoop = () => {
    if (rafRef.current !== null) return;
    const step = () => {
      const cur = currentRef.current;
      const tgt = targetRef.current;
      cur.rx += (tgt.rx - cur.rx) * 0.22;
      cur.ry += (tgt.ry - cur.ry) * 0.22;
      cur.scale += (tgt.scale - cur.scale) * 0.22;

      if (innerRef.current) {
        innerRef.current.style.transform = `perspective(850px) rotateX(${cur.rx.toFixed(2)}deg) rotateY(${cur.ry.toFixed(2)}deg) scale3d(${cur.scale.toFixed(4)}, ${cur.scale.toFixed(4)}, 1)`;
      }

      const settled =
        Math.abs(tgt.rx - cur.rx) < 0.04 &&
        Math.abs(tgt.ry - cur.ry) < 0.04 &&
        Math.abs(tgt.scale - cur.scale) < 0.001;

      if (settled) {
        if (innerRef.current && tgt.rx === 0 && tgt.ry === 0 && tgt.scale === 1) {
          innerRef.current.style.transform = '';
        }
        rafRef.current = null;
      } else {
        rafRef.current = requestAnimationFrame(step);
      }
    };
    rafRef.current = requestAnimationFrame(step);
  };

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || !outerRef.current) return;
    const rect = outerRef.current.getBoundingClientRect();
    const px = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const py = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
    targetRef.current = {
      rx: -(py - 0.5) * intensity * 2,
      ry: (px - 0.5) * intensity * 2,
      scale: 1.045,
    };
    startLoop();
  };

  const handlePointerLeave = () => {
    targetRef.current = { rx: 0, ry: 0, scale: 1 };
    startLoop();
  };

  return (
    <div
      ref={outerRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={`holo-tilt-host relative ${className}`}
    >
      <div ref={innerRef} className="relative h-full w-full will-change-transform">
        {children}
      </div>
    </div>
  );
}
