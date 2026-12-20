import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X,
  Play,
  Pause,
  Camera,
  Volume2,
  VolumeX,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  ExternalLink,
  Star,
  Sparkles,
  Building2,
  Calendar,
} from 'lucide-react';
import type { TierItem, TierRow } from '../types';
import { fetchAniListMediaDetails, type AniListMediaDetails } from '../lib/storage';
import { CurtainAmbientScore, playKabukiCurtainClack } from '../lib/curtainAudio';

export interface CurtainCallModalProps {
  isOpen: boolean;
  onClose: () => void;
  listTitle: string;
  tiers: TierRow[];
  items: TierItem[];
  yatoMode: boolean;
  onToggleYatoMode: () => void;
}

type GalleryFilter = 'top' | 'top2' | 'all';
type CurtainPhase = 'opening' | 'open' | 'closing';

interface ShowcaseEntry {
  item: TierItem;
  tierLabel: string;
  tierColor: string;
}

/**
 * Append a cache-busting query param so Chrome never reuses the non-CORS <img>
 * cache entry from the main TierBoard when WebGL requests CORS-enabled textures.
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

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/**
 * Draw full-bleed cover art + crisp top-left tier badge (no anime title text!)
 * onto a 512x720 poster canvas used as a live 3D CanvasTexture.
 */
function renderPosterCanvas(
  canvas: HTMLCanvasElement,
  tierLabel: string,
  tierColor: string,
  coverImage?: HTMLImageElement | null,
) {
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.clearRect(0, 0, w, h);

  // Base obsidian backdrop
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#131a2a');
  bg.addColorStop(1, '#070a12');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  if (coverImage && coverImage.naturalWidth > 0 && coverImage.naturalHeight > 0) {
    // Aspect-preserving full-bleed cover crop ("object-fit: cover")
    const imgRatio = coverImage.naturalWidth / coverImage.naturalHeight;
    const canvasRatio = w / h;
    let drawW = w;
    let drawH = h;
    let offsetX = 0;
    let offsetY = 0;

    if (imgRatio > canvasRatio) {
      drawH = h;
      drawW = h * imgRatio;
      offsetX = (w - drawW) * 0.5;
    } else {
      drawW = w;
      drawH = w / imgRatio;
      offsetY = (h - drawH) * 0.5;
    }

    ctx.drawImage(coverImage, offsetX, offsetY, drawW, drawH);

    // Subtle top-left readability vignette behind the tier badge
    const cornerGlow = ctx.createRadialGradient(0, 0, 10, 0, 0, 210);
    cornerGlow.addColorStop(0, 'rgba(4, 6, 12, 0.58)');
    cornerGlow.addColorStop(1, 'rgba(4, 6, 12, 0)');
    ctx.fillStyle = cornerGlow;
    ctx.fillRect(0, 0, 240, 240);
  } else {
    // Clean minimal placeholder shimmer while image loads (no title clutter)
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.lineWidth = 2;
    ctx.strokeRect(24, 24, w - 48, h - 48);
    ctx.fillStyle = tierColor;
    ctx.globalAlpha = 0.25;
    ctx.font = '900 160px Outfit, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(tierLabel.slice(0, 3), w / 2, h / 2);
    ctx.restore();
  }

  // Crisp tier-colored inner border frame
  ctx.save();
  ctx.strokeStyle = tierColor;
  ctx.globalAlpha = 0.85;
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, w - 8, h - 8);
  ctx.restore();

  // Sharp Tier Badge in top-left corner (only badge, no title text)
  const labelText = tierLabel.trim().slice(0, 4) || '★';
  ctx.save();
  ctx.font = '900 44px Outfit, Inter, sans-serif';
  const textWidth = ctx.measureText(labelText).width;
  const badgeW = Math.max(76, textWidth + 36);
  const badgeH = 66;
  const badgeX = 22;
  const badgeY = 22;

  ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 5;
  drawRoundedRectPath(ctx, badgeX, badgeY, badgeW, badgeH, 14);
  ctx.fillStyle = tierColor;
  ctx.fill();

  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = '#090b10';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(labelText, badgeX + badgeW / 2, badgeY + badgeH / 2 + 2);
  ctx.restore();
}

/** Soft circular glowing particle sprite texture for 3D volumetric particles. */
function createParticleSpriteTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.65)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

/** Procedural neutral ribbed Japanese washi paper texture tinted dynamically by Silver / Yato mode. */
function createPaperLanternTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  // Luminance-only candlelit core so Three.js material color tints cleanly to ice-silver or crimson
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#3a4252');
  grad.addColorStop(0.16, '#8c99ad');
  grad.addColorStop(0.45, '#eef4ff');
  grad.addColorStop(0.55, '#ffffff');
  grad.addColorStop(0.84, '#8c99ad');
  grad.addColorStop(1, '#3a4252');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle horizontal bamboo ribs
  for (let y = 20; y < 240; y += 22) {
    ctx.fillStyle = 'rgba(8, 12, 20, 0.34)';
    ctx.fillRect(0, y, 256, 3);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.fillRect(0, y + 3, 256, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Shortest signed angular delta (-PI to PI) so 360° camera glides smoothly without spinning backward. */
function shortestAngleDelta(from: number, to: number): number {
  let diff = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

const WATER_VERTEX_SHADER = `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const WATER_FRAGMENT_SHADER = `
  uniform float uTime;
  uniform float uRingRadius;
  uniform vec3 uMoonColor;
  uniform vec3 uAccentColor;
  varying vec2 vUv;
  varying vec3 vWorldPos;

  void main() {
    float dist = length(vWorldPos.xz);
    // Multi-wave subtle ripples across dark obsidian water (strictly clamped to [0, 1] so pow() never hits NaN)
    float w1 = sin(vWorldPos.x * 0.95 + uTime * 1.05) * cos(vWorldPos.z * 0.85 - uTime * 0.8);
    float w2 = sin(dist * 1.2 - uTime * 1.45) * 0.55;
    float w3 = sin((vWorldPos.x - vWorldPos.z) * 1.8 + uTime * 0.85) * 0.35;
    float ripple = clamp((w1 + w2 + w3) * 0.26 + 0.5, 0.0, 1.0);

    // Shimmering moonpath reflection across the dark water
    float moonBand = exp(-pow(vWorldPos.x * 0.16, 2.0)) * smoothstep(24.0, -45.0, vWorldPos.z);
    float moonGlint = moonBand * pow(ripple, 2.6) * 0.52;

    // Subtle sacred ring glow tracking the actual monolith ring radius
    float ringGlow = exp(-pow((dist - uRingRadius) * 0.36, 2.0)) * (0.22 + 0.14 * ripple);

    vec3 baseWater = vec3(0.012, 0.018, 0.032);
    vec3 col = baseWater + uMoonColor * moonGlint + uAccentColor * ringGlow;

    // Smooth radial fade into obsidian abyss well beyond the outer ring
    float maxFade = max(36.0, uRingRadius + 28.0);
    float fade = 1.0 - smoothstep(maxFade * 0.45, maxFade, dist);
    gl_FragColor = vec4(col, fade * 0.92);
  }
`;

const MOON_HALO_VERTEX = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const MOON_HALO_FRAGMENT = `
  uniform vec3 uColor;
  uniform float uTime;
  varying vec2 vUv;
  void main() {
    float d = length(vUv - vec2(0.5)) * 2.0;
    float pulse = 0.94 + 0.06 * sin(uTime * 0.9);
    float core = smoothstep(0.42, 0.36, d);
    float halo = exp(-d * 3.1) * 0.72 * pulse;
    vec3 col = mix(uColor, vec3(1.0), core * 0.55);
    float alpha = clamp(core + halo, 0.0, 1.0) * smoothstep(1.0, 0.75, d);
    gl_FragColor = vec4(col, alpha);
  }
`;

const SILVER_CURTAIN_LEFT_BG =
  'repeating-linear-gradient(90deg, #060910 0px, #060910 56px, #0f213a 56px, #0f213a 112px, #1e4b70 112px, #1e4b70 168px), linear-gradient(180deg, rgba(186,230,253,0.14), transparent 28%, rgba(0,0,0,0.55))';
const SILVER_CURTAIN_RIGHT_BG =
  'repeating-linear-gradient(90deg, #1e4b70 0px, #1e4b70 56px, #0f213a 56px, #0f213a 112px, #060910 112px, #060910 168px), linear-gradient(180deg, rgba(186,230,253,0.14), transparent 28%, rgba(0,0,0,0.55))';

const YATO_CURTAIN_LEFT_BG =
  'repeating-linear-gradient(90deg, #070508 0px, #070508 56px, #3f0a12 56px, #3f0a12 112px, #8b151d 112px, #8b151d 168px), linear-gradient(180deg, rgba(252,165,165,0.14), transparent 28%, rgba(0,0,0,0.58))';
const YATO_CURTAIN_RIGHT_BG =
  'repeating-linear-gradient(90deg, #8b151d 0px, #8b151d 56px, #3f0a12 56px, #3f0a12 112px, #070508 112px, #070508 168px), linear-gradient(180deg, rgba(252,165,165,0.14), transparent 28%, rgba(0,0,0,0.58))';

export default function CurtainCallModal({
  isOpen,
  onClose,
  listTitle,
  tiers,
  items,
  yatoMode,
  onToggleYatoMode,
}: CurtainCallModalProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const scoreRef = useRef<CurtainAmbientScore | null>(null);
  const closeTimerRef = useRef<number | null>(null);

  const [curtainPhase, setCurtainPhase] = useState<CurtainPhase>('opening');
  const [filter, setFilter] = useState<GalleryFilter>('top');
  const [focusedIndex, setFocusedIndex] = useState<number | null>(null);
  const [autoTour, setAutoTour] = useState(false);
  const [muted, setMuted] = useState(false);
  const [liveDetails, setLiveDetails] = useState<AniListMediaDetails | null>(null);

  // Refs synced into the Three.js rAF loop so the WebGL scene never restarts on UI changes
  const focusedIdxRef = useRef<number | null>(null);
  focusedIdxRef.current = focusedIndex;
  const autoTourRef = useRef(false);
  autoTourRef.current = autoTour;
  const yatoRef = useRef(yatoMode);
  yatoRef.current = yatoMode;
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const curtainPhaseRef = useRef<CurtainPhase>(curtainPhase);
  curtainPhaseRef.current = curtainPhase;

  // Build ordered showcase list based on selected filter
  const entries = useMemo<ShowcaseEntry[]>(() => {
    const tierMap = new Map(tiers.map((t) => [t.id, t]));
    const orderedTiers = [...tiers].sort((a, b) => a.position - b.position);
    const topTierIds = new Set(
      filter === 'top'
        ? orderedTiers.slice(0, 1).map((t) => t.id)
        : filter === 'top2'
          ? orderedTiers.slice(0, 2).map((t) => t.id)
          : orderedTiers.map((t) => t.id),
    );

    const ranked: ShowcaseEntry[] = [];
    for (const tier of orderedTiers) {
      if (!topTierIds.has(tier.id)) continue;
      const inTier = items
        .filter((i) => i.tier_id === tier.id)
        .sort((a, b) => a.position - b.position);
      for (const item of inTier) {
        ranked.push({ item, tierLabel: tier.label, tierColor: tier.color });
      }
    }

    // Fallback: if S-tier (or ranked) is empty, show any ranked shows or first 12 items so the shrine never opens empty
    if (ranked.length === 0) {
      const anyRanked = items
        .filter((i) => i.tier_id && tierMap.has(i.tier_id))
        .slice(0, 16)
        .map((item) => {
          const t = tierMap.get(item.tier_id!)!;
          return { item, tierLabel: t.label, tierColor: t.color };
        });
      if (anyRanked.length > 0) return anyRanked;
      return items.slice(0, 12).map((item) => ({
        item,
        tierLabel: '★',
        tierColor: '#7dd3fc',
      }));
    }

    return ranked.slice(0, 48);
  }, [tiers, items, filter]);

  const focusedEntry = focusedIndex !== null ? entries[focusedIndex] ?? null : null;

  // Smooth Yato-crimson closing curtain transition before unmounting
  const handleRequestClose = useCallback(() => {
    if (curtainPhaseRef.current === 'closing') return;
    setAutoTour(false);
    setCurtainPhase('closing');
    if (!mutedRef.current) {
      playKabukiCurtainClack();
    }
    scoreRef.current?.stop();
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
    }
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      onClose();
    }, 760);
  }, [onClose]);

  // Reset focus cleanly when filter changes
  useEffect(() => {
    setFocusedIndex(null);
  }, [filter]);

  // Silver-mode opening curtain choreography + Kabuki clack + ambient koto score
  useEffect(() => {
    if (!isOpen) return;
    setCurtainPhase('opening');
    setFocusedIndex(null);
    setAutoTour(false);

    if (!mutedRef.current) {
      playKabukiCurtainClack();
    }

    const openTimer = window.setTimeout(() => setCurtainPhase('open'), 220);

    const score = new CurtainAmbientScore();
    scoreRef.current = score;
    if (!mutedRef.current) {
      score.start(yatoMode);
    }

    return () => {
      window.clearTimeout(openTimer);
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
      score.stop();
      scoreRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // Sync mute & Yato mode with ambient score
  useEffect(() => {
    const score = scoreRef.current;
    if (!score || !isOpen || curtainPhase === 'closing') return;
    score.setYatoMode(yatoMode);
    if (muted) {
      score.stop();
    } else {
      score.start(yatoMode);
    }
  }, [muted, yatoMode, isOpen, curtainPhase]);

  // Auto-Cinema Shrine tour timer
  useEffect(() => {
    if (!isOpen || !autoTour || entries.length === 0) return;
    setFocusedIndex((prev) => (prev === null ? 0 : prev));
    const interval = window.setInterval(() => {
      setFocusedIndex((prev) => {
        if (prev === null) return 0;
        const next = prev + 1;
        if (next >= entries.length) {
          setAutoTour(false);
          return null;
        }
        return next;
      });
    }, 4200);
    return () => window.clearInterval(interval);
  }, [isOpen, autoTour, entries.length]);

  // Fetch live AniList details when focusing a 3D anime monolith
  useEffect(() => {
    setLiveDetails(null);
    if (!focusedEntry || !focusedEntry.item.anilist_id || focusedEntry.item.anilist_id <= 0) {
      return;
    }
    const ctrl = new AbortController();
    fetchAniListMediaDetails(focusedEntry.item.anilist_id, ctrl.signal)
      .then((d) => {
        if (!ctrl.signal.aborted) setLiveDetails(d);
      })
      .catch(() => {});
    return () => ctrl.abort();
  }, [focusedEntry]);

  // Keyboard navigation (Escape triggers Yato closing curtain, Left/Right arrows, Space for overview)
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleRequestClose();
      } else if (e.key === 'ArrowRight' && entries.length > 0) {
        setAutoTour(false);
        setFocusedIndex((prev) => (prev === null ? 0 : (prev + 1) % entries.length));
      } else if (e.key === 'ArrowLeft' && entries.length > 0) {
        setAutoTour(false);
        setFocusedIndex((prev) =>
          prev === null ? entries.length - 1 : (prev - 1 + entries.length) % entries.length,
        );
      } else if (e.code === 'Space') {
        e.preventDefault();
        setAutoTour(false);
        setFocusedIndex(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, entries.length, handleRequestClose]);

  // ================= THREE.JS 3D WEBGL SCENE =================
  useEffect(() => {
    if (!isOpen) return;
    const container = mountRef.current;
    if (!container) return;

    const count = entries.length;
    // Small groups (<= 9): sweeping concave arc framing the Torii & Moon behind.
    // Large groups (> 9): full 360° outward-facing sanctuary circle around the central Torii gate.
    const isFullCircle = count > 9;

    const cardWidth = 1.85;
    const cardHeight = 2.6;
    const cardDepth = 0.16;
    const cardSpacing = 2.85; // Generous open gap (~1.0 unit) between every pair of cards!

    const ringRadius = isFullCircle
      ? Math.max(7.6, (count * cardSpacing) / (Math.PI * 2))
      : Math.max(9.0, (Math.max(count - 1, 1) * cardSpacing) / (Math.PI * 0.72));

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#04060b');
    // Keep fog gentle and scaled to ringRadius so far cards remain crisp
    scene.fog = new THREE.FogExp2('#04060b', isFullCircle ? 0.0085 : 0.015);

    const camera = new THREE.PerspectiveCamera(46, width / height, 0.1, 220);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true, // Enables instant 1-click PNG snapshot!
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const disposables: { dispose: () => void }[] = [];
    let isDisposed = false;

    // Balanced lighting so full-bleed cover art pops vividly from every 360° angle
    const ambientLight = new THREE.AmbientLight('#cbd5e1', 0.95);
    scene.add(ambientLight);

    const keyLight = new THREE.DirectionalLight('#bae6fd', 1.45);
    keyLight.position.set(12, 16, 14);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight('#94a3b8', 0.75);
    fillLight.position.set(-14, 10, -14);
    scene.add(fillLight);

    const rimLight = new THREE.PointLight('#38bdf8', 4.2, ringRadius * 3.5);
    rimLight.position.set(0, 4.5, isFullCircle ? 0 : -ringRadius - 6);
    scene.add(rimLight);

    // 1. Giant 3D Moon / Yoshiwara Blood-Moon Halo Shader (billboards gently toward camera in 360° mode)
    const moonUniforms = {
      uColor: { value: new THREE.Color(yatoRef.current ? '#ef4444' : '#7dd3fc') },
      uTime: { value: 0 },
    };
    const moonSize = isFullCircle ? 26 : 19;
    const moonGeo = new THREE.PlaneGeometry(moonSize, moonSize);
    const moonMat = new THREE.ShaderMaterial({
      uniforms: moonUniforms,
      vertexShader: MOON_HALO_VERTEX,
      fragmentShader: MOON_HALO_FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const moonMesh = new THREE.Mesh(moonGeo, moonMat);
    moonMesh.position.set(0, isFullCircle ? 15 : 6.2, isFullCircle ? -ringRadius - 32 : -30);
    scene.add(moonMesh);
    disposables.push(moonGeo, moonMat);

    const pSprite = createParticleSpriteTexture();
    const lanternTex = createPaperLanternTexture();
    disposables.push(pSprite, lanternTex);

    // 2. Sculptural 3D Edo Torii Shrine Gate — mysterious moonlit silhouette with subtle rim presence
    // In 360° Grand Pantheon mode it rises dramatically in the sanctuary center; in Arc mode behind the arc
    const toriiGroup = new THREE.Group();
    const toriiMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(yatoRef.current ? '#4a1216' : '#14253d'),
      roughness: 0.48,
      metalness: 0.38,
      emissive: new THREE.Color(yatoRef.current ? '#3b0a0e' : '#0c2745'),
      emissiveIntensity: 0.52,
    });
    const toriiCapMat = new THREE.MeshStandardMaterial({
      color: '#0c1018',
      roughness: 0.5,
      metalness: 0.45,
      emissive: new THREE.Color(yatoRef.current ? '#240608' : '#081829'),
      emissiveIntensity: 0.32,
    });
    const toriiPlaqueMat = new THREE.MeshStandardMaterial({
      color: '#121620',
      roughness: 0.38,
      metalness: 0.6,
      emissive: new THREE.Color(yatoRef.current ? '#7f1d1d' : '#1d4f73'),
      emissiveIntensity: 0.42,
    });

    const toriiScale = isFullCircle ? Math.min(1.35, Math.max(0.95, ringRadius / 10.5)) : 1.04;
    const pillarGeo = new THREE.CylinderGeometry(0.25, 0.32, 9.2, 16);
    const leftPillar = new THREE.Mesh(pillarGeo, toriiMat);
    leftPillar.position.set(-4.2, 2.4, 0);
    const rightPillar = new THREE.Mesh(pillarGeo, toriiMat);
    rightPillar.position.set(4.2, 2.4, 0);

    // Stone base plinths (kamebara) resting on the mirror lake
    const plinthGeo = new THREE.CylinderGeometry(0.42, 0.54, 1.05, 16);
    const leftPlinth = new THREE.Mesh(plinthGeo, toriiCapMat);
    leftPlinth.position.set(-4.2, 0.48, 0);
    const rightPlinth = new THREE.Mesh(plinthGeo, toriiCapMat);
    rightPlinth.position.set(4.2, 0.48, 0);

    const topBeamGeo = new THREE.BoxGeometry(11.8, 0.55, 0.74);
    const topBeam = new THREE.Mesh(topBeamGeo, toriiMat);
    topBeam.position.set(0, 7.1, 0);

    // Dark kasagi top roof ridge along the upper lintel
    const roofCapGeo = new THREE.BoxGeometry(12.2, 0.24, 0.88);
    const roofCap = new THREE.Mesh(roofCapGeo, toriiCapMat);
    roofCap.position.set(0, 7.46, 0);

    const capLeftGeo = new THREE.BoxGeometry(1.9, 0.48, 0.72);
    const capLeft = new THREE.Mesh(capLeftGeo, toriiMat);
    capLeft.position.set(-6.2, 7.36, 0);
    capLeft.rotation.z = -0.22;
    const capRight = new THREE.Mesh(capLeftGeo, toriiMat);
    capRight.position.set(6.2, 7.36, 0);
    capRight.rotation.z = 0.22;

    const subBeamGeo = new THREE.BoxGeometry(10.6, 0.38, 0.52);
    const subBeam = new THREE.Mesh(subBeamGeo, toriiMat);
    subBeam.position.set(0, 5.75, 0);

    const plaqueGeo = new THREE.BoxGeometry(0.84, 1.22, 0.52);
    const plaque = new THREE.Mesh(plaqueGeo, toriiPlaqueMat);
    plaque.position.set(0, 6.42, 0);

    // Restrained shrine uplight so Torii edges catch soft moonlit sheen without feeling loud
    const toriiLight = new THREE.PointLight(
      yatoRef.current ? '#ef4444' : '#7dd3fc',
      2.2,
      22,
    );
    toriiLight.position.set(0, 3.8, 2.2);

    toriiGroup.add(
      leftPillar,
      rightPillar,
      leftPlinth,
      rightPlinth,
      topBeam,
      roofCap,
      capLeft,
      capRight,
      subBeam,
      plaque,
      toriiLight,
    );
    toriiGroup.scale.setScalar(toriiScale);
    toriiGroup.position.set(0, -2.2, isFullCircle ? 0 : -15.5);
    scene.add(toriiGroup);
    disposables.push(
      pillarGeo,
      plinthGeo,
      topBeamGeo,
      roofCapGeo,
      capLeftGeo,
      subBeamGeo,
      plaqueGeo,
      toriiMat,
      toriiCapMat,
      toriiPlaqueMat,
    );

    // 2b. Traditional Japanese Paper Lanterns (Chōchin): 2 hanging from Torii + 8 distant background lanterns
    const lanternBodyGeo = new THREE.SphereGeometry(0.32, 16, 12);
    lanternBodyGeo.scale(0.84, 1.28, 0.84);
    const lanternCapGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.08, 12);
    const lanternCordGeo = new THREE.CylinderGeometry(0.015, 0.015, 0.85, 6);
    const lanternCapMat = new THREE.MeshStandardMaterial({
      color: '#0e1118',
      roughness: 0.5,
      metalness: 0.4,
    });
    const hangingLanternBodyMat = new THREE.MeshBasicMaterial({
      map: lanternTex,
      color: new THREE.Color(yatoRef.current ? '#ef4444' : '#bae6fd'),
      toneMapped: false,
      fog: false,
    });
    const bgLanternBodyMat = new THREE.MeshBasicMaterial({
      map: lanternTex,
      color: new THREE.Color(yatoRef.current ? '#dc2626' : '#93c5fd'),
      transparent: true,
      opacity: 0.78,
      toneMapped: false,
      fog: true,
    });
    disposables.push(
      lanternBodyGeo,
      lanternCapGeo,
      lanternCordGeo,
      lanternCapMat,
      hangingLanternBodyMat,
      bgLanternBodyMat,
    );

    interface HangingLanternHandle {
      pivot: THREE.Group;
      glowMat: THREE.SpriteMaterial;
      phase: number;
    }
    interface FloatingLanternHandle {
      group: THREE.Group;
      glowMat: THREE.SpriteMaterial;
      basePos: THREE.Vector3;
      orbitAngle: number;
      orbitR: number;
      speed: number;
      phase: number;
    }

    const hangingLanterns: HangingLanternHandle[] = [];
    const floatingLanterns: FloatingLanternHandle[] = [];

    const createLanternAssembly = (
      scale: number,
      includeCord: boolean,
      isBackground: boolean,
    ) => {
      const assembly = new THREE.Group();
      if (includeCord) {
        const cord = new THREE.Mesh(lanternCordGeo, lanternCapMat);
        cord.position.y = -0.42;
        assembly.add(cord);
      }

      const bodyY = includeCord ? -1.05 : 0;
      const body = new THREE.Mesh(
        lanternBodyGeo,
        isBackground ? bgLanternBodyMat : hangingLanternBodyMat,
      );
      body.position.y = bodyY;
      body.scale.setScalar(scale);

      const topCap = new THREE.Mesh(lanternCapGeo, lanternCapMat);
      topCap.position.y = bodyY + 0.41 * scale;
      topCap.scale.setScalar(scale);

      const bottomCap = new THREE.Mesh(lanternCapGeo, lanternCapMat);
      bottomCap.position.y = bodyY - 0.41 * scale;
      bottomCap.scale.setScalar(scale);

      const glowMat = new THREE.SpriteMaterial({
        map: pSprite,
        color: new THREE.Color(yatoRef.current ? '#dc2626' : '#38bdf8'),
        transparent: true,
        opacity: isBackground ? 0.28 : 0.38,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        fog: isBackground,
      });
      disposables.push(glowMat);
      const glow = new THREE.Sprite(glowMat);
      glow.position.y = bodyY;
      const glowSize = isBackground ? 1.85 * scale : 1.75 * scale;
      glow.scale.set(glowSize, glowSize, 1);
      glow.renderOrder = 3;

      assembly.add(body, topCap, bottomCap, glow);
      return { assembly, glowMat };
    };

    // 2 Hanging Torii Chōchin Lanterns swaying gently from the outer ends of the lower beam
    [-4.95, 4.95].forEach((lx, idx) => {
      const pivot = new THREE.Group();
      pivot.position.set(lx, 5.56, 0);
      const { assembly, glowMat } = createLanternAssembly(1.12, true, false);
      pivot.add(assembly);
      toriiGroup.add(pivot);
      hangingLanterns.push({ pivot, glowMat, phase: idx * 2.1 });
    });

    // Subtle theme-tinted illumination from the hanging Torii lanterns
    const toriiLanternLight = new THREE.PointLight(
      yatoRef.current ? '#ef4444' : '#38bdf8',
      1.9,
      18,
    );
    toriiLanternLight.position.set(0, 4.3, 1.1);
    toriiGroup.add(toriiLanternLight);

    // 8 Distant Background Paper Lanterns placed far out on the horizon — zero center clutter!
    const FLOATING_LANTERN_COUNT = 8;
    for (let i = 0; i < FLOATING_LANTERN_COUNT; i++) {
      const frac = i / FLOATING_LANTERN_COUNT;
      let orbitAngle = frac * Math.PI * 2 + 0.35;
      let orbitR = 0;
      let y = 0;
      let x = 0;
      let z = 0;

      if (isFullCircle) {
        // Strictly far outside the ring in the distant night sky (never inside near the Torii or cards)
        orbitR = ringRadius + 15 + (i % 3) * 4.5;
        y = 4.6 + (i % 4) * 2.1;
        x = Math.sin(orbitAngle) * orbitR;
        z = Math.cos(orbitAngle) * orbitR;
      } else {
        // Distant horizon framing far behind the Torii gate
        const spreadX = (frac - 0.5) * 46;
        // Keep the direct moon center open so lanterns frame the left/right edges gracefully
        x = Math.abs(spreadX) < 7 ? (spreadX < 0 ? -9 : 9) : spreadX;
        z = -24 - (i % 3) * 5.5;
        y = 3.8 + (i % 4) * 2.0;
      }

      const scale = 0.62 + (i % 3) * 0.14;
      const { assembly, glowMat } = createLanternAssembly(scale, false, true);
      assembly.position.set(x, y, z);
      scene.add(assembly);

      floatingLanterns.push({
        group: assembly,
        glowMat,
        basePos: new THREE.Vector3(x, y, z),
        orbitAngle,
        orbitR,
        speed: 0.018 + (i % 3) * 0.008,
        phase: i * 1.61,
      });
    }

    // 3. Rippling Obsidian Mirror Water Floor (Custom GLSL Shader)
    const waterSize = Math.max(120, ringRadius * 7);
    const waterUniforms = {
      uTime: { value: 0 },
      uRingRadius: { value: isFullCircle ? ringRadius : 8.5 },
      uMoonColor: { value: new THREE.Color(yatoRef.current ? '#ef4444' : '#7dd3fc') },
      uAccentColor: { value: new THREE.Color(yatoRef.current ? '#dc2626' : '#38bdf8') },
    };
    const waterGeo = new THREE.PlaneGeometry(waterSize, waterSize, 1, 1);
    const waterMat = new THREE.ShaderMaterial({
      uniforms: waterUniforms,
      vertexShader: WATER_VERTEX_SHADER,
      fragmentShader: WATER_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
    });
    const waterMesh = new THREE.Mesh(waterGeo, waterMat);
    waterMesh.rotation.x = -Math.PI / 2;
    waterMesh.position.y = -2.2;
    waterMesh.renderOrder = 1;
    scene.add(waterMesh);
    disposables.push(waterGeo, waterMat);

    // 4. Floating 3D Anime Monoliths (Crisp Full-Bleed Cover Art + Tier Badge + Solid Obsidian Back)
    const monolithGroup = new THREE.Group();
    scene.add(monolithGroup);

    const cardGeo = new THREE.BoxGeometry(cardWidth, cardHeight, cardDepth);
    const reflGeo = new THREE.PlaneGeometry(cardWidth, cardHeight);
    const edgeThickness = 0.045;
    const topBottomEdgeGeo = new THREE.BoxGeometry(
      cardWidth + edgeThickness * 2,
      edgeThickness,
      cardDepth + 0.02,
    );
    const sideEdgeGeo = new THREE.BoxGeometry(
      edgeThickness,
      cardHeight,
      cardDepth + 0.02,
    );

    const sideMat = new THREE.MeshStandardMaterial({
      color: '#0b101b',
      metalness: 0.72,
      roughness: 0.28,
    });
    const backMat = new THREE.MeshStandardMaterial({
      color: '#080c15',
      metalness: 0.55,
      roughness: 0.42,
    });
    disposables.push(cardGeo, reflGeo, topBottomEdgeGeo, sideEdgeGeo, sideMat, backMat);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    interface MonolithHandle {
      index: number;
      group: THREE.Group;
      mesh: THREE.Mesh;
      rimMat: THREE.MeshBasicMaterial;
      basePos: THREE.Vector3;
      baseYaw: number;
      ringAngle: number;
      phase: number;
    }

    const monoliths: MonolithHandle[] = [];
    const clickableMeshes: THREE.Object3D[] = [];

    const arcSpan =
      count <= 1 ? 0 : Math.min(Math.PI * 0.72, (count - 1) * (cardSpacing / ringRadius));

    entries.forEach((entry, idx) => {
      let x = 0;
      let z = 0;
      let y = 0.6;
      let yaw = 0;
      let ringAngle = 0;

      if (isFullCircle) {
        // Full 360° circular sanctuary facing OUTWARD from center (0, 0, 0)
        // Guarantees 100% unobstructed viewing & clicking from outside the ring!
        ringAngle = (idx / count) * Math.PI * 2;
        x = Math.sin(ringAngle) * ringRadius;
        z = Math.cos(ringAngle) * ringRadius;
        y = 0.65;
        yaw = ringAngle;
      } else {
        // Concave cinema arc wrapping gently around the front viewer (+Z), framing Torii & Moon behind
        const t = count <= 1 ? 0.5 : idx / (count - 1);
        ringAngle = (t - 0.5) * arcSpan;
        x = Math.sin(ringAngle) * ringRadius;
        z = -Math.cos(ringAngle) * ringRadius + ringRadius - 2.6;
        y = 0.62 + (1 - Math.cos(ringAngle)) * 0.2;
        yaw = -ringAngle;
      }

      const holder = new THREE.Group();
      holder.position.set(x, y, z);
      holder.rotation.y = yaw;

      // Single crisp CanvasTexture per card (cover art + tier badge, zero title text)
      const posterCanvas = document.createElement('canvas');
      posterCanvas.width = 512;
      posterCanvas.height = 720;
      renderPosterCanvas(posterCanvas, entry.tierLabel, entry.tierColor, null);

      const posterTex = new THREE.CanvasTexture(posterCanvas);
      posterTex.colorSpace = THREE.SRGBColorSpace;
      posterTex.anisotropy = Math.min(8, maxAniso);
      disposables.push(posterTex);

      if (entry.item.cover_url) {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.decoding = 'async';
        img.onload = () => {
          if (isDisposed) return;
          renderPosterCanvas(posterCanvas, entry.tierLabel, entry.tierColor, img);
          posterTex.needsUpdate = true;
        };
        img.src = withCorsCacheBuster(entry.item.cover_url);
      }

      // True 1:1 vivid cover brightness matching the 2D TierBoard cards from every 360° angle
      const frontMat = new THREE.MeshBasicMaterial({
        map: posterTex,
        toneMapped: false,
        fog: false,
      });
      disposables.push(frontMat);

      // BoxGeometry faces: +x, -x, +y, -y, +z (front), -z (back)
      const boxMesh = new THREE.Mesh(cardGeo, [
        sideMat,
        sideMat,
        sideMat,
        sideMat,
        frontMat,
        backMat,
      ]);
      boxMesh.userData = { entryIndex: idx };
      holder.add(boxMesh);
      clickableMeshes.push(boxMesh);

      // Sleek 4-bar glowing outer edge frame (NO solid translucent backing slab!)
      const rimMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(entry.tierColor),
        transparent: true,
        opacity: 0.58,
        toneMapped: false,
        fog: false,
      });
      disposables.push(rimMat);

      const topBar = new THREE.Mesh(topBottomEdgeGeo, rimMat);
      topBar.position.y = cardHeight / 2 + edgeThickness / 2;
      const bottomBar = new THREE.Mesh(topBottomEdgeGeo, rimMat);
      bottomBar.position.y = -cardHeight / 2 - edgeThickness / 2;
      const leftBar = new THREE.Mesh(sideEdgeGeo, rimMat);
      leftBar.position.x = -cardWidth / 2 - edgeThickness / 2;
      const rightBar = new THREE.Mesh(sideEdgeGeo, rimMat);
      rightBar.position.x = cardWidth / 2 + edgeThickness / 2;
      holder.add(topBar, bottomBar, leftBar, rightBar);

      // Inverted shimmering reflection on the obsidian mirror lake (always drawn over water via renderOrder)
      const reflMat = new THREE.MeshBasicMaterial({
        map: posterTex,
        transparent: true,
        opacity: 0.18,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      disposables.push(reflMat);
      const reflMesh = new THREE.Mesh(reflGeo, reflMat);
      reflMesh.position.y = -cardHeight - 1.5;
      reflMesh.scale.y = -1;
      reflMesh.renderOrder = 2;
      holder.add(reflMesh);

      monolithGroup.add(holder);
      monoliths.push({
        index: idx,
        group: holder,
        mesh: boxMesh,
        rimMat,
        basePos: new THREE.Vector3(x, y, z),
        baseYaw: yaw,
        ringAngle,
        phase: idx * 0.72,
      });
    });

    // 5. 600 Real 3D Volumetric Depth-Sorted Particles (Silver Motes ↔ Yoshiwara Embers)
    const PARTICLE_COUNT = 600;
    const pSpread = Math.max(42, ringRadius * 3.4);
    const pPositions = new Float32Array(PARTICLE_COUNT * 3);
    const pSpeeds = new Float32Array(PARTICLE_COUNT);
    const pPhases = new Float32Array(PARTICLE_COUNT);
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      pPositions[i * 3] = (Math.random() - 0.5) * pSpread;
      pPositions[i * 3 + 1] = -2 + Math.random() * 18;
      pPositions[i * 3 + 2] = (Math.random() - 0.5) * pSpread;
      pSpeeds[i] = 0.35 + Math.random() * 0.75;
      pPhases[i] = Math.random() * Math.PI * 2;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
    const pMat = new THREE.PointsMaterial({
      size: 0.24,
      map: pSprite,
      color: new THREE.Color(yatoRef.current ? '#f87171' : '#bae6fd'),
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const particlePoints = new THREE.Points(pGeo, pMat);
    particlePoints.renderOrder = 3;
    scene.add(particlePoints);
    disposables.push(pGeo, pMat);

    // ================= CAMERA ORBIT + PERIMETER FOCUS + FRONT-FACE RAYCAST =================
    const minOrbitDist = isFullCircle ? ringRadius + 3.8 : 6.2;
    const maxOrbitDist = isFullCircle ? ringRadius + 24 : 20;
    const defaultOrbitDist = isFullCircle
      ? ringRadius + Math.max(7.2, Math.min(11.5, ringRadius * 0.62))
      : Math.max(9.8, Math.min(14.5, count * 0.55 + 8.5));

    let orbitYaw = 0;
    let orbitPitch = isFullCircle ? 0.14 : 0.08;
    let orbitDist = defaultOrbitDist;
    let targetOrbitYaw = orbitYaw;
    let targetOrbitPitch = orbitPitch;
    let targetOrbitDist = orbitDist;

    // Initial camera placement outside the ring / in front of the arc
    camera.position.set(
      Math.sin(orbitYaw) * Math.cos(orbitPitch) * orbitDist,
      1.6 + Math.sin(orbitPitch) * orbitDist,
      Math.cos(orbitYaw) * Math.cos(orbitPitch) * orbitDist,
    );

    let pointerParallaxX = 0;
    let pointerParallaxY = 0;
    let isDraggingOrbit = false;
    let dragMoved = false;
    let lastX = 0;
    let lastY = 0;

    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const dom = renderer.domElement;

    const onPointerDown = (e: PointerEvent) => {
      isDraggingOrbit = true;
      dragMoved = false;
      lastX = e.clientX;
      lastY = e.clientY;
    };

    const onPointerMove = (e: PointerEvent) => {
      const rect = dom.getBoundingClientRect();
      pointerParallaxX = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      pointerParallaxY = ((e.clientY - rect.top) / rect.height - 0.5) * 2;

      if (!isDraggingOrbit) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      if (Math.hypot(dx, dy) > 4) {
        dragMoved = true;
        if (focusedIdxRef.current !== null) {
          setAutoTour(false);
          setFocusedIndex(null);
        }
      }
      lastX = e.clientX;
      lastY = e.clientY;
      // Full unrestricted 360° horizontal rotation in circle mode, generous arc drag in arc mode
      targetOrbitYaw -= dx * 0.0052;
      if (!isFullCircle) {
        targetOrbitYaw = Math.max(-1.05, Math.min(1.05, targetOrbitYaw));
      }
      targetOrbitPitch = Math.max(-0.08, Math.min(0.48, targetOrbitPitch + dy * 0.0032));
    };

    const hitForward = new THREE.Vector3();
    const hitToCam = new THREE.Vector3();
    const yAxis = new THREE.Vector3(0, 1, 0);

    const onPointerUp = (e: PointerEvent) => {
      if (!isDraggingOrbit) return;
      isDraggingOrbit = false;
      if (dragMoved) return;

      const rect = dom.getBoundingClientRect();
      pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(clickableMeshes, false);

      // Only pick the closest front-facing card so you never click through the back of a far card
      let chosenIdx: number | null = null;
      for (const hit of hits) {
        const hitIdx = Number(hit.object.userData.entryIndex);
        if (Number.isNaN(hitIdx)) continue;
        const m = monoliths[hitIdx];
        if (!m) continue;
        hitForward.set(0, 0, 1).applyAxisAngle(yAxis, m.baseYaw);
        hitToCam.subVectors(camera.position, m.group.position).normalize();
        if (hitForward.dot(hitToCam) > 0.08) {
          chosenIdx = hitIdx;
          break;
        }
      }

      if (chosenIdx !== null) {
        setAutoTour(false);
        setFocusedIndex((cur) => (cur === chosenIdx ? null : chosenIdx));
      } else if (focusedIdxRef.current !== null) {
        setAutoTour(false);
        setFocusedIndex(null);
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (focusedIdxRef.current !== null) {
        setAutoTour(false);
        setFocusedIndex(null);
      }
      targetOrbitDist = Math.max(
        minOrbitDist,
        Math.min(maxOrbitDist, targetOrbitDist + e.deltaY * 0.008),
      );
    };

    dom.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerup', onPointerUp);
    dom.addEventListener('wheel', onWheel, { passive: false });

    const onResize = () => {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    // ================= 60/144FPS ZERO-ALLOCATION RENDER LOOP =================
    const lookTarget = new THREE.Vector3(0, 0.55, 0);
    const desiredCamPos = new THREE.Vector3();
    const desiredLookAt = new THREE.Vector3();
    const tempForward = new THREE.Vector3();
    const tempRight = new THREE.Vector3();
    const silverColor = new THREE.Color('#7dd3fc');
    const silverAccent = new THREE.Color('#38bdf8');
    const silverToriiBase = new THREE.Color('#14253d');
    const silverToriiEmissive = new THREE.Color('#0c2745');
    const silverToriiCapEmissive = new THREE.Color('#081829');
    const silverPlaqueEmissive = new THREE.Color('#1d4f73');
    const silverLanternBody = new THREE.Color('#bae6fd');
    const silverBgLanternBody = new THREE.Color('#93c5fd');
    const silverLanternGlow = new THREE.Color('#38bdf8');
    const silverKeyColor = new THREE.Color('#bae6fd');
    const silverParticleColor = new THREE.Color('#bae6fd');

    const yatoColor = new THREE.Color('#ef4444');
    const yatoAccent = new THREE.Color('#dc2626');
    const yatoToriiBase = new THREE.Color('#4a1216');
    const yatoToriiEmissive = new THREE.Color('#3b0a0e');
    const yatoToriiCapEmissive = new THREE.Color('#240608');
    const yatoPlaqueEmissive = new THREE.Color('#7f1d1d');
    const yatoLanternBody = new THREE.Color('#ef4444');
    const yatoBgLanternBody = new THREE.Color('#dc2626');
    const yatoLanternGlow = new THREE.Color('#dc2626');
    const yatoKeyColor = new THREE.Color('#fecaca');
    const yatoParticleColor = new THREE.Color('#f87171');

    let rafId = 0;
    let lastNow = performance.now();
    let elapsed = 0;

    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, (now - lastNow) / 1000);
      lastNow = now;
      elapsed += dt;

      // Smoothly morph 3D shrine colors between Silver Soul and Yoshiwara Yato Mode
      const isYato = yatoRef.current;
      const colorLerp = 1 - Math.exp(-3.5 * dt);
      moonUniforms.uColor.value.lerp(isYato ? yatoColor : silverColor, colorLerp);
      moonUniforms.uTime.value = elapsed;
      waterUniforms.uMoonColor.value.lerp(isYato ? yatoColor : silverColor, colorLerp);
      waterUniforms.uAccentColor.value.lerp(isYato ? yatoAccent : silverAccent, colorLerp);
      waterUniforms.uTime.value = elapsed;
      rimLight.color.lerp(isYato ? yatoColor : silverAccent, colorLerp);
      keyLight.color.lerp(isYato ? yatoKeyColor : silverKeyColor, colorLerp);
      toriiMat.color.lerp(isYato ? yatoToriiBase : silverToriiBase, colorLerp);
      toriiMat.emissive.lerp(isYato ? yatoToriiEmissive : silverToriiEmissive, colorLerp);
      toriiCapMat.emissive.lerp(isYato ? yatoToriiCapEmissive : silverToriiCapEmissive, colorLerp);
      toriiPlaqueMat.emissive.lerp(isYato ? yatoPlaqueEmissive : silverPlaqueEmissive, colorLerp);
      toriiLight.color.lerp(isYato ? yatoColor : silverColor, colorLerp);
      toriiLanternLight.color.lerp(isYato ? yatoLanternGlow : silverLanternGlow, colorLerp);
      hangingLanternBodyMat.color.lerp(isYato ? yatoLanternBody : silverLanternBody, colorLerp);
      bgLanternBodyMat.color.lerp(isYato ? yatoBgLanternBody : silverBgLanternBody, colorLerp);
      pMat.color.lerp(isYato ? yatoParticleColor : silverParticleColor, colorLerp);

      // Animate hanging Torii paper lanterns (gentle breeze sway + subtle lantern pulse)
      const targetLanternGlow = isYato ? yatoLanternGlow : silverLanternGlow;
      for (const hl of hangingLanterns) {
        hl.pivot.rotation.z = Math.sin(elapsed * 1.15 + hl.phase) * 0.06;
        hl.pivot.rotation.x = Math.cos(elapsed * 0.85 + hl.phase) * 0.03;
        hl.glowMat.color.lerp(targetLanternGlow, colorLerp);
        hl.glowMat.opacity = 0.36 + Math.sin(elapsed * 3.1 + hl.phase) * 0.06;
      }

      // Animate distant background paper lanterns (slow serene horizon drift)
      for (const fl of floatingLanterns) {
        if (isFullCircle) {
          const a = fl.orbitAngle + elapsed * fl.speed;
          fl.group.position.x = Math.sin(a) * fl.orbitR;
          fl.group.position.z = Math.cos(a) * fl.orbitR;
        } else {
          fl.group.position.x = fl.basePos.x + Math.sin(elapsed * 0.35 + fl.phase) * 0.85;
          fl.group.position.z = fl.basePos.z + Math.cos(elapsed * 0.28 + fl.phase) * 0.6;
        }
        fl.group.position.y = fl.basePos.y + Math.sin(elapsed * 0.75 + fl.phase) * 0.3;
        fl.group.rotation.z = Math.sin(elapsed * 0.95 + fl.phase) * 0.04;
        fl.glowMat.color.lerp(targetLanternGlow, colorLerp);
        fl.glowMat.opacity = 0.26 + Math.sin(elapsed * 2.4 + fl.phase) * 0.06;
      }

      const curFocused = focusedIdxRef.current;
      const camSmooth = 1 - Math.exp(-5.0 * dt);

      // Animate floating monoliths
      for (const m of monoliths) {
        const isHero = curFocused === m.index;
        const bob = Math.sin(elapsed * 1.15 + m.phase) * 0.09;
        const targetY = m.basePos.y + bob + (isHero ? 0.25 : 0);
        m.group.position.y += (targetY - m.group.position.y) * (1 - Math.exp(-6 * dt));

        const targetRimOpacity = isHero ? 0.96 : 0.42;
        m.rimMat.opacity += (targetRimOpacity - m.rimMat.opacity) * (1 - Math.exp(-6 * dt));

        const targetYaw = m.baseYaw + (isHero ? Math.sin(elapsed * 1.35) * 0.05 : 0);
        m.group.rotation.y += (targetYaw - m.group.rotation.y) * (1 - Math.exp(-5 * dt));
      }

      if (curFocused !== null && monoliths[curFocused]) {
        const hero = monoliths[curFocused];
        if (isFullCircle) {
          // Orbit smoothly AROUND the outer perimeter to face the hero slab — never clips through neighbors!
          const angleDiff = shortestAngleDelta(orbitYaw, hero.ringAngle);
          targetOrbitYaw = orbitYaw + angleDiff;
          orbitYaw += angleDiff * camSmooth;
          orbitPitch += (0.02 - orbitPitch) * camSmooth;
          const focusDist = ringRadius + 4.35;
          orbitDist += (focusDist - orbitDist) * camSmooth;

          tempForward.set(Math.sin(orbitYaw), 0, Math.cos(orbitYaw));
          tempRight.set(Math.cos(orbitYaw), 0, -Math.sin(orbitYaw));

          desiredCamPos
            .copy(tempForward)
            .multiplyScalar(orbitDist)
            .addScaledVector(tempRight, pointerParallaxX * 0.22);
          desiredCamPos.y = hero.group.position.y + 0.08 - pointerParallaxY * 0.16;

          desiredLookAt.copy(hero.group.position);
          desiredLookAt.y -= 0.12;
          camera.position.lerp(desiredCamPos, Math.min(1, camSmooth * 1.35));
        } else {
          // Concave arc mode: fly cleanly in front of the hero slab's inward normal (100% open air)
          tempForward.set(0, 0, 1).applyAxisAngle(yAxis, hero.baseYaw);
          tempRight.set(1, 0, 0).applyAxisAngle(yAxis, hero.baseYaw);

          desiredCamPos
            .copy(hero.group.position)
            .addScaledVector(tempForward, 4.35)
            .addScaledVector(tempRight, pointerParallaxX * 0.22);
          desiredCamPos.y = hero.group.position.y + 0.08 - pointerParallaxY * 0.16;

          desiredLookAt.copy(hero.group.position);
          desiredLookAt.y -= 0.12;
          camera.position.lerp(desiredCamPos, camSmooth);
        }
      } else {
        // Overview orbit mode
        if (!isDraggingOrbit) {
          if (isFullCircle) {
            // Smooth gentle 360° panorama rotation around the sanctuary
            targetOrbitYaw += dt * (autoTourRef.current ? 0.16 : 0.055);
          } else {
            // Gentle breathing sway in concave arc mode
            targetOrbitYaw += Math.sin(elapsed * 0.28) * dt * 0.04;
          }
        }

        orbitYaw += (targetOrbitYaw - orbitYaw) * camSmooth;
        orbitPitch += (targetOrbitPitch - orbitPitch) * camSmooth;
        orbitDist += (targetOrbitDist - orbitDist) * camSmooth;

        const px =
          Math.sin(orbitYaw) * Math.cos(orbitPitch) * orbitDist + pointerParallaxX * 0.45;
        const py = 1.65 + Math.sin(orbitPitch) * orbitDist - pointerParallaxY * 0.28;
        const pz = Math.cos(orbitYaw) * Math.cos(orbitPitch) * orbitDist;

        desiredCamPos.set(px, Math.max(0.45, py), pz);
        desiredLookAt.set(0, 0.75, isFullCircle ? 0 : -2.2);
        camera.position.lerp(desiredCamPos, camSmooth);
      }

      lookTarget.lerp(desiredLookAt, camSmooth);
      camera.lookAt(lookTarget);

      // Keep the distant glowing moon facing the camera cleanly from every 360° angle
      moonMesh.lookAt(camera.position);

      // Animate 600 3D volumetric particles
      const posAttr = pGeo.getAttribute('position') as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      for (let i = 0; i < PARTICLE_COUNT; i++) {
        const i3 = i * 3;
        const spd = pSpeeds[i];
        const ph = pPhases[i];
        arr[i3] += Math.sin(elapsed * 0.9 + ph) * 0.28 * dt;
        if (isYato) {
          arr[i3 + 1] += spd * 1.15 * dt;
          if (arr[i3 + 1] > 16) arr[i3 + 1] = -2;
        } else {
          arr[i3 + 1] -= spd * 0.65 * dt;
          if (arr[i3 + 1] < -2) arr[i3 + 1] = 16;
        }
      }
      posAttr.needsUpdate = true;

      renderer.render(scene, camera);
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      isDisposed = true;
      cancelAnimationFrame(rafId);
      dom.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      dom.removeEventListener('wheel', onWheel);
      window.removeEventListener('resize', onResize);
      disposables.forEach((d) => d.dispose());
      renderer.dispose();
      rendererRef.current = null;
      if (dom.parentNode === container) {
        container.removeChild(dom);
      }
    };
  }, [isOpen, entries]);

  const handleCaptureSnapshot = () => {
    const renderer = rendererRef.current;
    if (!renderer) return;
    try {
      const dataUrl = renderer.domElement.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `${listTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'silverlist'}-3d-shrine.png`;
      a.click();
    } catch {
      // ignore
    }
  };

  if (!isOpen) return null;

  const isClosing = curtainPhase === 'closing';
  const curtainsParted = curtainPhase === 'open';

  return (
    <div className="fixed inset-0 z-[80] overflow-hidden bg-[#04060b] text-slate-100 select-none">
      {/* Three.js Real-Time WebGL Canvas Mount */}
      <div ref={mountRef} className="h-full w-full cursor-grab active:cursor-grabbing" />

      {/* Top Floating Cinema HUD */}
      <div className="pointer-events-none fixed inset-x-0 top-0 z-20 flex flex-wrap items-center justify-between gap-3 bg-gradient-to-b from-black/80 via-black/35 to-transparent px-5 py-4 sm:px-8">
        <div className="pointer-events-auto flex items-center gap-3">
          <span
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border text-sm font-bold"
            style={{
              fontFamily: 'var(--font-brush-jp)',
              borderColor: 'var(--sl-accent-border)',
              backgroundColor: 'var(--sl-accent-bg)',
              color: 'var(--sl-accent-soft)',
            }}
          >
            社
          </span>
          <div>
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.22em] text-slate-400">
              Yorozuya Shrine • 3D Pantheon
            </p>
            <h2
              className="text-lg font-black uppercase tracking-tight text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {listTitle}
            </h2>
          </div>
        </div>

        {/* Center Filter Pills */}
        <div className="pointer-events-auto flex items-center gap-1 rounded-xl border border-white/15 bg-[#080c15]/85 p-1 backdrop-blur-md">
          {(
            [
              { id: 'top', label: 'S-Tier' },
              { id: 'top2', label: 'Top 2 Tiers' },
              { id: 'all', label: 'Grand Pantheon' },
            ] as { id: GalleryFilter; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setAutoTour(false);
                setFilter(tab.id);
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                filter === tab.id
                  ? 'accent-tab-active border'
                  : 'border border-transparent text-slate-400 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Right Cinema Controls */}
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => setAutoTour((t) => !t)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
              autoTour
                ? 'accent-tab-active'
                : 'border-white/15 bg-[#080c15]/85 text-slate-200 hover:border-white/35 hover:text-white'
            }`}
          >
            {autoTour ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {autoTour ? 'Pause Tour' : 'Play Tour'}
          </button>

          <button
            type="button"
            onClick={onToggleYatoMode}
            className={`${
              yatoMode ? 'hanko-seal-yato' : 'hanko-seal'
            } inline-flex h-9 w-9 items-center justify-center rounded-lg border border-red-200/40 text-sm font-bold text-red-50 transition hover:scale-105`}
            title={
              yatoMode
                ? 'Switch 3D Shrine to Silver Soul'
                : 'Switch 3D Shrine to Yoshiwara Yato Mode'
            }
          >
            {yatoMode ? '夜' : '銀'}
          </button>

          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-[#080c15]/85 text-slate-200 transition hover:border-white/35 hover:text-white"
            title={muted ? 'Unmute ambient koto score' : 'Mute ambient koto score'}
          >
            {muted ? <VolumeX className="h-4 w-4 text-slate-400" /> : <Volume2 className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={handleCaptureSnapshot}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#080c15]/85 px-3 py-2 text-xs font-bold text-slate-200 transition hover:border-white/35 hover:text-white"
            title="Download high-res 3D PNG snapshot"
          >
            <Camera className="h-3.5 w-3.5" style={{ color: 'var(--sl-accent-soft)' }} />
            <span className="hidden sm:inline">Capture PNG</span>
          </button>

          <button
            type="button"
            onClick={handleRequestClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-[#080c15]/85 text-slate-200 transition hover:border-rose-400/50 hover:bg-rose-600 hover:text-white"
            aria-label="Exit Shrine"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Bottom Spotlight Card (when a 3D Monolith is focused) OR Subtle Controls Hint */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex flex-col items-center gap-3 bg-gradient-to-t from-black/88 via-black/45 to-transparent px-4 pt-12 pb-5">
        <AnimatePresence mode="wait">
          {focusedEntry ? (
            <motion.div
              key={focusedEntry.item.id}
              initial={{ opacity: 0, y: 18, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.96 }}
              transition={{ type: 'spring', stiffness: 380, damping: 28 }}
              className="manga-panel pointer-events-auto w-full max-w-2xl rounded-xl p-4 backdrop-blur-xl"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className="rounded px-2 py-0.5 text-xs font-black text-zinc-950"
                      style={{
                        backgroundColor: focusedEntry.tierColor,
                        fontFamily: 'var(--font-display)',
                      }}
                    >
                      Tier {focusedEntry.tierLabel}
                    </span>
                    {focusedEntry.item.user_score > 0 && (
                      <span className="inline-flex items-center gap-1 rounded border border-amber-300/35 bg-amber-400/12 px-2 py-0.5 font-mono text-xs font-bold text-amber-300">
                        <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                        {focusedEntry.item.user_score}/10
                      </span>
                    )}
                    {liveDetails?.averageScore && (
                      <span
                        className="inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-xs font-semibold"
                        style={{
                          borderColor: 'var(--sl-accent-border)',
                          backgroundColor: 'var(--sl-accent-bg)',
                          color: 'var(--sl-accent-soft)',
                        }}
                      >
                        <Sparkles className="h-3 w-3" />
                        AniList {liveDetails.averageScore}%
                      </span>
                    )}
                    {liveDetails?.studio && (
                      <span className="inline-flex items-center gap-1 text-xs text-slate-300">
                        <Building2 className="h-3 w-3 text-slate-500" />
                        {liveDetails.studio}
                      </span>
                    )}
                    {liveDetails?.seasonYear && (
                      <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                        <Calendar className="h-3 w-3 text-slate-500" />
                        {liveDetails.seasonYear}
                      </span>
                    )}
                  </div>

                  <h3
                    className="mt-2 text-xl font-black text-white sm:text-2xl"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    {focusedEntry.item.title}
                  </h3>
                  {liveDetails?.nativeTitle && (
                    <p
                      className="text-xs text-slate-400"
                      style={{ fontFamily: 'var(--font-serif-jp)' }}
                    >
                      {liveDetails.nativeTitle}
                    </p>
                  )}
                  {liveDetails?.description && (
                    <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-slate-300/90">
                      {liveDetails.description}
                    </p>
                  )}
                </div>

                <div className="flex shrink-0 flex-col items-end gap-2">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setAutoTour(false);
                        setFocusedIndex((prev) =>
                          prev === null ? 0 : (prev - 1 + entries.length) % entries.length,
                        );
                      }}
                      className="rounded-lg border border-white/15 bg-white/[0.06] p-1.5 text-slate-200 hover:bg-white/15"
                      title="Previous (←)"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAutoTour(false);
                        setFocusedIndex((prev) =>
                          prev === null ? 0 : (prev + 1) % entries.length,
                        );
                      }}
                      className="rounded-lg border border-white/15 bg-white/[0.06] p-1.5 text-slate-200 hover:bg-white/15"
                      title="Next (→)"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAutoTour(false);
                        setFocusedIndex(null);
                      }}
                      className="rounded-lg border border-white/15 bg-white/[0.06] p-1.5 text-slate-200 hover:bg-white/15"
                      title="Back to Shrine Overview (Space)"
                    >
                      <Maximize2 className="h-4 w-4" />
                    </button>
                  </div>

                  {focusedEntry.item.anilist_id > 0 && (
                    <a
                      href={`https://anilist.co/anime/${focusedEntry.item.anilist_id}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold hover:underline"
                      style={{ color: 'var(--sl-accent-soft)' }}
                    >
                      AniList
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="overview-hint"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="pointer-events-auto flex flex-wrap items-center justify-center gap-3 rounded-full border border-white/12 bg-[#080c15]/80 px-5 py-2 font-mono text-[11px] text-slate-300 backdrop-blur-md"
            >
              <span>Drag to orbit 360°</span>
              <span className="text-slate-600">•</span>
              <span>Scroll to zoom</span>
              <span className="text-slate-600">•</span>
              <span>Click any slab to fly in</span>
              <span className="text-slate-600">•</span>
              <span>← / → navigate</span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Symmetric Kabuki Jōshiki-maku Curtain: Silver Soul opens, Yoshiwara Yato crimson closes */}
      <motion.div
        aria-hidden="true"
        initial={{ x: '0%' }}
        animate={{ x: curtainsParted ? '-104%' : '0%' }}
        transition={{
          duration: isClosing ? 0.68 : 1.0,
          ease: [0.76, 0, 0.24, 1],
        }}
        className={`pointer-events-none fixed inset-y-0 left-0 z-40 w-1/2 border-r-4 shadow-[20px_0_60px_rgba(0,0,0,0.95)] ${
          isClosing ? 'border-red-400/55' : 'border-sky-300/50'
        }`}
        style={{
          backgroundImage: isClosing ? YATO_CURTAIN_LEFT_BG : SILVER_CURTAIN_LEFT_BG,
        }}
      />
      <motion.div
        aria-hidden="true"
        initial={{ x: '0%' }}
        animate={{ x: curtainsParted ? '104%' : '0%' }}
        transition={{
          duration: isClosing ? 0.68 : 1.0,
          ease: [0.76, 0, 0.24, 1],
        }}
        className={`pointer-events-none fixed inset-y-0 right-0 z-40 w-1/2 border-l-4 shadow-[-20px_0_60px_rgba(0,0,0,0.95)] ${
          isClosing ? 'border-red-400/55' : 'border-sky-300/50'
        }`}
        style={{
          backgroundImage: isClosing ? YATO_CURTAIN_RIGHT_BG : SILVER_CURTAIN_RIGHT_BG,
        }}
      />
    </div>
  );
}
