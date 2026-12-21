import { useEffect, useRef } from 'react';
import { subscribeCanvasBurst, type CanvasBurstPayload } from '../lib/canvasFx';

interface EdoCanvasProps {
  yatoMode: boolean;
}

interface AmbientParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  angle: number;
  vAngle: number;
  alpha: number;
  isPetal: boolean;
  phase: number;
}

interface BurstParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  decay: number;
  gravity: number;
  angle: number;
  vAngle: number;
  shape: 'spark' | 'petal' | 'ash';
}

interface InkPoint {
  x: number;
  y: number;
  width: number;
  life: number;
}

/**
 * Draw a single continuous variable-width calligraphic brush ribbon polygon
 * (no overlapping round-cap beads/dots!).
 */
function drawSmoothInkRibbon(
  ctx: CanvasRenderingContext2D,
  pts: InkPoint[],
  widthScale: number,
  fillStyle: string,
) {
  if (pts.length < 3) return;

  const left: { x: number; y: number }[] = [];
  const right: { x: number; y: number }[] = [];

  for (let i = 0; i < pts.length; i++) {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;

    // Smooth taper to fine points at tail & tip of the stroke
    const t = i / (pts.length - 1);
    const taper = Math.sin(t * Math.PI);
    const halfW = pts[i].width * widthScale * taper * pts[i].life * 0.5;

    left.push({ x: pts[i].x + nx * halfW, y: pts[i].y + ny * halfW });
    right.push({ x: pts[i].x - nx * halfW, y: pts[i].y - ny * halfW });
  }

  ctx.beginPath();
  ctx.moveTo(left[0].x, left[0].y);
  for (let i = 1; i < left.length - 1; i++) {
    const mx = (left[i].x + left[i + 1].x) * 0.5;
    const my = (left[i].y + left[i + 1].y) * 0.5;
    ctx.quadraticCurveTo(left[i].x, left[i].y, mx, my);
  }
  ctx.lineTo(left[left.length - 1].x, left[left.length - 1].y);

  for (let i = right.length - 1; i > 0; i--) {
    const mx = (right[i].x + right[i - 1].x) * 0.5;
    const my = (right[i].y + right[i - 1].y) * 0.5;
    ctx.quadraticCurveTo(right[i].x, right[i].y, mx, my);
  }
  ctx.lineTo(right[0].x, right[0].y);
  ctx.closePath();

  ctx.fillStyle = fillStyle;
  ctx.fill();
}

/**
 * Dual-layer 60fps Canvas engine:
 * - Background layer (z-[1]): Moon/Blood-Moon, drifting sakura petals / Yoshiwara embers,
 *   and seamless tapered sumi-ink calligraphy cursor wake.
 * - Foreground layer (z-[60]): S-tier sparks, Wheel victory fireworks, and fire-up / cool-down
 *   ember & frost sweeps rendered cleanly in front of panels and modals.
 */
export function EdoCanvas({ yatoMode }: EdoCanvasProps) {
  const bgCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fgCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const yatoRef = useRef(yatoMode);
  useEffect(() => {
    yatoRef.current = yatoMode;
  }, [yatoMode]);

  useEffect(() => {
    const bgCanvas = bgCanvasRef.current;
    const fgCanvas = fgCanvasRef.current;
    if (!bgCanvas || !fgCanvas) return;
    const bgCtx = bgCanvas.getContext('2d');
    const fgCtx = fgCanvas.getContext('2d');
    if (!bgCtx || !fgCtx) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 1.25);

    const resizeCanvas = (c: HTMLCanvasElement, context: CanvasRenderingContext2D) => {
      c.width = Math.floor(width * dpr);
      c.height = Math.floor(height * dpr);
      c.style.width = `${width}px`;
      c.style.height = `${height}px`;
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 1.25);
      resizeCanvas(bgCanvas, bgCtx);
      resizeCanvas(fgCanvas, fgCtx);
    };
    resize();
    window.addEventListener('resize', resize);

    const AMBIENT_COUNT = reducedMotion ? 8 : 26;
    const ambient: AmbientParticle[] = Array.from({ length: AMBIENT_COUNT }, (_, i) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.45,
      vy: 0.25 + Math.random() * 0.55,
      size: 2.2 + Math.random() * 4.2,
      angle: Math.random() * Math.PI * 2,
      vAngle: (Math.random() - 0.5) * 0.028,
      alpha: 0.16 + Math.random() * 0.42,
      isPetal: i % 3 !== 0,
      phase: Math.random() * Math.PI * 2,
    }));

    const bursts: BurstParticle[] = [];
    const inkStrokes: InkPoint[][] = [];
    let currentStroke: InkPoint[] = [];

    let yatoBlend = yatoRef.current ? 1 : 0;

    let mouseX = -9999;
    let mouseY = -9999;
    let prevMouseX = -9999;
    let prevMouseY = -9999;
    let lastMoveTime = 0;

    const onPointerMove = (e: PointerEvent) => {
      const now = performance.now();
      const dx = e.clientX - prevMouseX;
      const dy = e.clientY - prevMouseY;
      const dist = Math.hypot(dx, dy);
      mouseX = e.clientX;
      mouseY = e.clientY;
      prevMouseX = e.clientX;
      prevMouseY = e.clientY;

      if (reducedMotion || dist < 4 || e.buttons !== 0) return;

      if (now - lastMoveTime > 110 || dist > 150 || currentStroke.length === 0) {
        currentStroke = [];
        inkStrokes.push(currentStroke);
        if (inkStrokes.length > 8) inkStrokes.shift();
      }
      lastMoveTime = now;

      // Sleek, slightly thinner tapered sumi-ink brush width (3.2–7.2px)
      const brushWidth = Math.max(3.2, Math.min(7.2, 7.2 - dist * 0.045));
      currentStroke.push({
        x: e.clientX,
        y: e.clientY,
        width: brushWidth,
        life: 1,
      });
      if (currentStroke.length > 38) currentStroke.shift();
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    const spawnBurst = (payload: CanvasBurstPayload) => {
      if (reducedMotion) return;
      const isYato = yatoRef.current;
      const { x, y, variant } = payload;

      if (variant === 'mode-shift') {
        // Directional fire-up (rising warm embers from bottom) or cool-down (frost/petals drifting from top)
        const heating = y > height * 0.5;
        const count = 16;
        for (let i = 0; i < count; i++) {
          const px = Math.random() * width;
          if (heating) {
            bursts.push({
              x: px,
              y: height + 6 + Math.random() * 24,
              vx: (Math.random() - 0.5) * 0.85,
              vy: -(1.7 + Math.random() * 2.1),
              size: 2.2 + Math.random() * 3.6,
              color: i % 3 === 0 ? '#fb923c' : i % 2 === 0 ? '#ef4444' : '#fca5a5',
              alpha: 0.9,
              decay: 0.011 + Math.random() * 0.006,
              gravity: -0.01,
              angle: Math.random() * Math.PI * 2,
              vAngle: (Math.random() - 0.5) * 0.07,
              shape: 'spark',
            });
          } else {
            bursts.push({
              x: px,
              y: -8 - Math.random() * 20,
              vx: (Math.random() - 0.5) * 0.85 + 0.3,
              vy: 0.95 + Math.random() * 1.15,
              size: 2.8 + Math.random() * 3.6,
              color: i % 2 === 0 ? '#bae6fd' : '#e2e8f0',
              alpha: 0.85,
              decay: 0.011 + Math.random() * 0.006,
              gravity: 0.004,
              angle: Math.random() * Math.PI * 2,
              vAngle: (Math.random() - 0.5) * 0.055,
              shape: 'petal',
            });
          }
        }
        return;
      }

      if (variant === 's-tier' || variant === 'wheel-win') {
        const primary = isYato ? '#ef4444' : '#7dd3fc';
        const secondary = isYato ? '#fbbf24' : '#f8fafc';
        const accent = payload.color ?? primary;
        const count = variant === 'wheel-win' ? 64 : 32;

        for (let i = 0; i < count; i++) {
          const theta = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
          const speed = (variant === 'wheel-win' ? 3.8 : 2.2) + Math.random() * (variant === 'wheel-win' ? 7 : 4.4);
          const palette = [primary, secondary, accent];
          bursts.push({
            x,
            y,
            vx: Math.cos(theta) * speed,
            vy: Math.sin(theta) * speed - (variant === 'wheel-win' ? 3.2 : 1.5),
            size: (variant === 'wheel-win' ? 3 : 2.4) + Math.random() * 4.2,
            color: palette[i % palette.length],
            alpha: 1,
            decay: (variant === 'wheel-win' ? 0.011 : 0.014) + Math.random() * 0.01,
            gravity: variant === 'wheel-win' ? 0.1 : 0.075,
            angle: Math.random() * Math.PI * 2,
            vAngle: (Math.random() - 0.5) * 0.18,
            shape: i % 3 === 0 ? 'petal' : 'spark',
          });
        }
        return;
      }

      if (variant === 'f-tier') {
        for (let i = 0; i < 14; i++) {
          const theta = Math.random() * Math.PI * 2;
          const speed = 1 + Math.random() * 2.4;
          bursts.push({
            x,
            y,
            vx: Math.cos(theta) * speed,
            vy: Math.sin(theta) * speed - 0.4,
            size: 2.6 + Math.random() * 3.8,
            color: '#94a3b8',
            alpha: 0.6,
            decay: 0.02 + Math.random() * 0.014,
            gravity: 0.045,
            angle: Math.random() * Math.PI * 2,
            vAngle: (Math.random() - 0.5) * 0.08,
            shape: 'ash',
          });
        }
      }
    };

    const unsubscribe = subscribeCanvasBurst(spawnBurst);

    let rafId = 0;
    let time = 0;
    let lastFrameTime = performance.now();
    let fgWasActive = false;

    const drawPetal = (
      context: CanvasRenderingContext2D,
      x: number,
      y: number,
      r: number,
      angle: number,
      color: string,
      alpha: number,
    ) => {
      context.save();
      context.translate(x, y);
      context.rotate(angle);
      context.globalAlpha = Math.max(0, alpha);
      context.fillStyle = color;
      context.beginPath();
      context.moveTo(0, -r);
      context.quadraticCurveTo(r * 0.85, -r * 0.2, 0, r);
      context.quadraticCurveTo(-r * 0.85, -r * 0.2, 0, -r);
      context.fill();
      context.restore();
    };

    const render = (now: number) => {
      rafId = requestAnimationFrame(render);
      const dt = Math.min(2.2, Math.max(0.15, (now - lastFrameTime) / 16.667));
      lastFrameTime = now;
      if (document.hidden) return;

      time += 0.012 * dt;
      const targetBlend = yatoRef.current ? 1 : 0;
      yatoBlend += (targetBlend - yatoBlend) * Math.min(1, 0.045 * dt);

      // ================= BACKGROUND LAYER (z-[1]) =================
      bgCtx.clearRect(0, 0, width, height);

      // 1. Giant Moon / Yoshiwara Blood-Moon Eclipse
      const moonX = width * 0.86;
      const moonY = height * 0.16;
      const moonR = Math.min(width, height) * 0.11;

      const corona = bgCtx.createRadialGradient(moonX, moonY, moonR * 0.4, moonX, moonY, moonR * 3.6);
      const rCol = Math.round(56 + (239 - 56) * yatoBlend);
      const gCol = Math.round(189 + (68 - 189) * yatoBlend);
      const bCol = Math.round(248 + (68 - 248) * yatoBlend);
      corona.addColorStop(0, `rgba(${rCol}, ${gCol}, ${bCol}, ${0.15 + yatoBlend * 0.08})`);
      corona.addColorStop(0.45, `rgba(${rCol}, ${gCol}, ${bCol}, ${0.055 + yatoBlend * 0.03})`);
      corona.addColorStop(1, 'rgba(0, 0, 0, 0)');
      bgCtx.fillStyle = corona;
      bgCtx.beginPath();
      bgCtx.arc(moonX, moonY, moonR * 3.6, 0, Math.PI * 2);
      bgCtx.fill();

      bgCtx.save();
      bgCtx.globalAlpha = 0.14 + yatoBlend * 0.08;
      bgCtx.fillStyle = yatoBlend > 0.5 ? '#ef4444' : '#e0f2fe';
      bgCtx.beginPath();
      bgCtx.arc(moonX, moonY, moonR, 0, Math.PI * 2);
      bgCtx.fill();

      bgCtx.globalAlpha = 0.88;
      bgCtx.fillStyle = '#05070c';
      bgCtx.beginPath();
      bgCtx.arc(moonX - moonR * 0.24, moonY - moonR * 0.08, moonR * 0.9, 0, Math.PI * 2);
      bgCtx.fill();
      bgCtx.restore();

      // 2. Ambient drifting petals / rising Yoshiwara embers (frame-rate independent via dt)
      for (const p of ambient) {
        if (!reducedMotion) {
          const sway = Math.sin(time * 1.4 + p.phase) * 0.35;
          if (yatoBlend > 0.5) {
            p.x += (p.vx + sway * 1.1) * dt;
            p.y -= p.vy * 1.3 * dt;
          } else {
            p.x += (p.vx + 0.28 + sway) * dt;
            p.y += p.vy * 1.05 * dt;
          }
          p.angle += p.vAngle * dt;

          const mdx = p.x - mouseX;
          const mdy = p.y - mouseY;
          const mDist = Math.hypot(mdx, mdy);
          if (mDist > 1 && mDist < 120) {
            const push = ((120 - mDist) / 120) * 1.25 * dt;
            p.x += (mdx / mDist) * push;
            p.y += (mdy / mDist) * push;
          }

          if (p.y > height + 20) {
            p.y = -15;
            p.x = Math.random() * width;
          } else if (p.y < -20) {
            p.y = height + 15;
            p.x = Math.random() * width;
          }
          if (p.x > width + 20) p.x = -15;
          if (p.x < -20) p.x = width + 15;
        }

        if (yatoBlend > 0.5) {
          // Soft dual-circle glow (15x faster than Canvas2D shadowBlur on Windows Chrome)
          bgCtx.globalAlpha = p.alpha * 0.28;
          bgCtx.fillStyle = '#ef4444';
          bgCtx.beginPath();
          bgCtx.arc(p.x, p.y, p.size * 1.5, 0, Math.PI * 2);
          bgCtx.fill();

          bgCtx.globalAlpha = p.alpha * 1.05;
          bgCtx.fillStyle = p.isPetal ? '#f87171' : '#fb923c';
          bgCtx.beginPath();
          bgCtx.arc(p.x, p.y, p.size * 0.58, 0, Math.PI * 2);
          bgCtx.fill();
          bgCtx.globalAlpha = 1;
        } else if (p.isPetal) {
          drawPetal(bgCtx, p.x, p.y, p.size * 1.25, p.angle, '#bae6fd', p.alpha * 0.72);
        } else {
          bgCtx.globalAlpha = p.alpha * 0.8;
          bgCtx.fillStyle = '#e2e8f0';
          bgCtx.beginPath();
          bgCtx.arc(p.x, p.y, p.size * 0.45, 0, Math.PI * 2);
          bgCtx.fill();
          bgCtx.globalAlpha = 1;
        }
      }

      // 3. Seamless Calligraphic Sumi-Ink Ribbon Wake (filled polygon — zero cap beads!)
      if (inkStrokes.length > 0) {
        const inkGlowRgb = yatoBlend > 0.5 ? '239, 68, 68' : '125, 211, 252';
        const inkCoreRgb = yatoBlend > 0.5 ? '127, 29, 29' : '15, 23, 42';

        bgCtx.save();
        for (let s = inkStrokes.length - 1; s >= 0; s--) {
          const stroke = inkStrokes[s];
          const avgLife = stroke.reduce((sum, pt) => sum + pt.life, 0) / (stroke.length || 1);

          if (stroke.length >= 3 && avgLife > 0.02) {
            drawSmoothInkRibbon(bgCtx, stroke, 1.35, `rgba(${inkGlowRgb}, ${avgLife * 0.28})`);
            drawSmoothInkRibbon(bgCtx, stroke, 0.78, `rgba(${inkCoreRgb}, ${avgLife * 0.78})`);
          }

          for (let i = stroke.length - 1; i >= 0; i--) {
            stroke[i].life -= 0.017 * dt;
            if (stroke[i].life <= 0) stroke.splice(i, 1);
          }
          if (stroke.length === 0) {
            inkStrokes.splice(s, 1);
          }
        }
        bgCtx.restore();
      }

      // ================= FOREGROUND FX LAYER (z-[60]) =================
      // Skip touching the foreground canvas completely when no bursts are active!
      if (bursts.length === 0) {
        if (fgWasActive) {
          fgCtx.clearRect(0, 0, width, height);
          fgWasActive = false;
        }
        return;
      }

      fgWasActive = true;
      fgCtx.clearRect(0, 0, width, height);

      for (let i = bursts.length - 1; i >= 0; i--) {
        const b = bursts[i];
        const drag = Math.pow(b.shape === 'petal' ? 0.992 : 0.965, dt);
        b.x += (b.vx + (b.shape === 'petal' ? Math.sin(time * 2.2 + b.angle) * 0.42 : 0)) * dt;
        b.y += b.vy * dt;
        b.vx *= drag;
        b.vy = b.vy * drag + b.gravity * dt;
        b.angle += b.vAngle * dt;
        b.alpha -= b.decay * dt;

        if (b.alpha <= 0.01) {
          bursts.splice(i, 1);
          continue;
        }

        if (b.shape === 'petal') {
          drawPetal(fgCtx, b.x, b.y, b.size * 1.45, b.angle, b.color, b.alpha);
        } else if (b.shape === 'ash') {
          fgCtx.globalAlpha = b.alpha;
          fgCtx.fillStyle = b.color;
          fgCtx.beginPath();
          fgCtx.arc(b.x, b.y, b.size * 0.65, 0, Math.PI * 2);
          fgCtx.fill();
          fgCtx.globalAlpha = 1;
        } else {
          // Crisp diamond spark with cheap soft glow halo (no slow shadowBlur)
          fgCtx.save();
          fgCtx.translate(b.x, b.y);
          fgCtx.rotate(b.angle);
          fgCtx.globalAlpha = b.alpha * 0.3;
          fgCtx.fillStyle = b.color;
          fgCtx.beginPath();
          fgCtx.arc(0, 0, b.size * 1.35, 0, Math.PI * 2);
          fgCtx.fill();
          fgCtx.globalAlpha = b.alpha;
          fgCtx.beginPath();
          fgCtx.moveTo(0, -b.size);
          fgCtx.lineTo(b.size * 0.45, 0);
          fgCtx.lineTo(0, b.size);
          fgCtx.lineTo(-b.size * 0.45, 0);
          fgCtx.closePath();
          fgCtx.fill();
          fgCtx.restore();
        }
      }
    };

    rafId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointerMove);
      unsubscribe();
    };
  }, []);

  return (
    <>
      <canvas
        ref={bgCanvasRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[1]"
      />
      <canvas
        ref={fgCanvasRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[60]"
      />
    </>
  );
}
