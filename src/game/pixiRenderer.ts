import { Container, Graphics, Sprite, Texture, WebGLRenderer } from 'pixi.js';
import { getCameraTransform } from './camera';
import {
  BIRD_X_W,
  FIRE_COLOR,
  GROUND_H,
  GROUND_TILE_H,
  HIT_WINDOW,
  ICE_COLOR,
  PIPE_W_H,
  R_H,
  SPEED_H,
} from './constants';
import { judgmentColor } from './judgement';
import { pathYAt } from './level';
import {
  BOOSTED_FIREWORK_SLOTS,
  FESTIVE_FIREWORK_SLOTS,
  FESTIVE_LANTERNS,
  getActiveSceneEffect,
  getCameraWorldBounds,
  getFloatingTextSprite,
  GRAND_FIREWORK_SHELLS,
  quantizeColorKey,
  resolveColor,
  skyNightFactor,
  STAR_FIELD,
  type CameraWorldBounds,
  type FestiveFireworkSlot,
} from './renderer';
import type { GameRenderer } from './renderBackend';
import type { SimulationState, ThemeColors } from './types';

// ---------- fast zero-regex CSS color -> 24-bit hex int ----------
const colorIntCache = new Map<string, number>();

function parseColorInt(color: string): number {
  const s = color.trim();
  if (s.charCodeAt(0) === 35 /* '#' */) {
    const cached = colorIntCache.get(s);
    if (cached !== undefined) return cached;
    let val = 0x808080;
    const hex = s.slice(1);
    if (hex.length === 3) {
      const r = parseInt(hex[0] + hex[0], 16);
      const g = parseInt(hex[1] + hex[1], 16);
      const b = parseInt(hex[2] + hex[2], 16);
      val = (r << 16) | (g << 8) | b;
    } else if (hex.length >= 6) {
      val = parseInt(hex.slice(0, 6), 16) & 0xffffff;
    }
    if (colorIntCache.size >= 128) colorIntCache.clear();
    colorIntCache.set(s, val);
    return val;
  }

  // Fast zero-regex parser for interpolated "rgb(r, g, b)" strings (no cache churn)
  const open = s.indexOf('(');
  if (open !== -1) {
    const c1 = s.indexOf(',', open + 1);
    const c2 = c1 !== -1 ? s.indexOf(',', c1 + 1) : -1;
    if (c1 !== -1 && c2 !== -1) {
      const r = Math.max(0, Math.min(255, parseInt(s.slice(open + 1, c1), 10) || 0));
      const g = Math.max(0, Math.min(255, parseInt(s.slice(c1 + 1, c2), 10) || 0));
      const b = Math.max(0, Math.min(255, parseInt(s.slice(c2 + 1), 10) || 0));
      return (r << 16) | (g << 8) | b;
    }
  }
  return 0x808080;
}

const FIRE_INT = parseColorInt(FIRE_COLOR);
const ICE_INT = parseColorInt(ICE_COLOR);

interface ThemeInts {
  sky: number;
  bg: number;
  accent: number;
  onAccent: number;
  text: number;
  text2: number;
  border: number;
  success: number;
  warning: number;
  danger: number;
}

function resolveColorInt(
  key: 'accent' | 'warning' | 'success' | 'danger' | 'onAccent' | 'white' | 'fire' | 'ice' | 'text',
  CI: ThemeInts,
): number {
  if (key === 'white') return CI.sky;
  if (key === 'fire') return FIRE_INT;
  if (key === 'ice') return ICE_INT;
  return CI[key];
}

// ---------- reusable zero-alloc SpritePool ----------
class SpritePool {
  readonly container = new Container();
  private pool: Sprite[] = [];
  private cursor = 0;

  beginFrame(): void {
    this.cursor = 0;
  }

  prewarm(count: number, tex: Texture): void {
    for (let i = this.pool.length; i < count; i++) {
      const sp = new Sprite(tex);
      sp.anchor.set(0.5);
      sp.visible = false;
      this.pool.push(sp);
      this.container.addChild(sp);
    }
  }

  acquire(tex: Texture, anchor = 0.5): Sprite {
    let sp: Sprite;
    if (this.cursor < this.pool.length) {
      sp = this.pool[this.cursor];
      if (sp.texture !== tex) sp.texture = tex;
      sp.visible = true;
    } else {
      sp = new Sprite(tex);
      this.pool.push(sp);
      this.container.addChild(sp);
    }
    sp.anchor.set(anchor);
    sp.rotation = 0;
    this.cursor += 1;
    return sp;
  }

  endFrame(): void {
    for (let i = this.cursor; i < this.pool.length; i++) {
      this.pool[i].visible = false;
    }
  }

  detachTexture(deadTex: Texture): void {
    for (let i = 0; i < this.pool.length; i++) {
      if (this.pool[i].texture === deadTex) {
        this.pool[i].texture = Texture.WHITE;
        this.pool[i].visible = false;
      }
    }
  }
}

// ---------- pre-baked GPU procedural textures ----------
function createCanvasTexture(
  w: number,
  h: number,
  paint: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
): Texture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (ctx) paint(ctx, w, h);
  return Texture.from(c);
}

interface ProceduralTextures {
  circle: Texture;
  softGlow: Texture;
  dashedRing: Texture;
  solidRing: Texture;
  altGradient: Texture;
  vignette: Texture;
  bgCloud: Texture;
  fgCloud: Texture;
  fgCloudRim: Texture;
  checkpointFill: Texture;
  checkpointRim: Texture;
}

const BG_CLOUD_W = 256;
const BG_CLOUD_H = 160;
const BG_CLOUD_R = 66;
const BG_CLOUD_CX = 124;
const BG_CLOUD_CY = 80;

const FG_CLOUD_W = 256;
const FG_CLOUD_H = 160;
const FG_CLOUD_R = 62;
const FG_CLOUD_CX = 128;
const FG_CLOUD_CY = 82;

const CP_CLOUD_W = 192;
const CP_CLOUD_H = 128;
const CP_CLOUD_R = 46;
const CP_CLOUD_CX = 96;
const CP_CLOUD_CY = 68;

function createProceduralTextures(): ProceduralTextures {
  const circle = createCanvasTexture(64, 64, (ctx, w, h) => {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w / 2 - 2, 0, Math.PI * 2);
    ctx.fill();
  });

  const softGlow = createCanvasTexture(64, 64, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, cx);
    g.addColorStop(0, 'rgba(255,255,255,0.92)');
    g.addColorStop(0.42, 'rgba(255,255,255,0.45)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });

  const dashedRing = createCanvasTexture(128, 128, (ctx, w, h) => {
    const r = w * 0.44;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4.2;
    ctx.lineCap = 'round';
    const segs = 16;
    const step = (Math.PI * 2) / segs;
    for (let i = 0; i < segs; i++) {
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, r, i * step, i * step + step * 0.56);
      ctx.stroke();
    }
  });

  const solidRing = createCanvasTexture(128, 128, (ctx, w, h) => {
    const r = w * 0.44;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 5.2;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, r, 0, Math.PI * 2);
    ctx.stroke();
  });

  const altGradient = createCanvasTexture(4, 128, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });

  const vignette = createCanvasTexture(256, 256, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    const g = ctx.createRadialGradient(cx, cy, cx * 0.48, cx, cy, cx * 1.05);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(1, 'rgba(255,255,255,1)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });

  const bgCloud = createCanvasTexture(BG_CLOUD_W, BG_CLOUD_H, (ctx) => {
    const cx = BG_CLOUD_CX;
    const cy = BG_CLOUD_CY;
    const r = BG_CLOUD_R;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.arc(cx + r * 0.95, cy + r * 0.18, r * 0.72, 0, Math.PI * 2);
    ctx.arc(cx - r * 0.9, cy + r * 0.22, r * 0.62, 0, Math.PI * 2);
    ctx.arc(cx + r * 0.1, cy - r * 0.35, r * 0.58, 0, Math.PI * 2);
    ctx.fill();
  });

  const traceFgCloud = (ctx: CanvasRenderingContext2D): void => {
    const cx = FG_CLOUD_CX;
    const cy = FG_CLOUD_CY;
    const r = FG_CLOUD_R;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.arc(cx + r * 0.95, cy + r * 0.14, r * 0.78, 0, Math.PI * 2);
    ctx.arc(cx - r * 0.92, cy + r * 0.18, r * 0.72, 0, Math.PI * 2);
    ctx.arc(cx + r * 0.22, cy - r * 0.38, r * 0.66, 0, Math.PI * 2);
  };

  const fgCloud = createCanvasTexture(FG_CLOUD_W, FG_CLOUD_H, (ctx) => {
    ctx.fillStyle = '#ffffff';
    traceFgCloud(ctx);
    ctx.fill();
  });

  const fgCloudRim = createCanvasTexture(FG_CLOUD_W, FG_CLOUD_H, (ctx) => {
    // Draw outer silhouette stroke cleanly without internal circle seams
    ctx.fillStyle = '#ffffff';
    traceFgCloud(ctx);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-out';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 8;
    ctx.lineJoin = 'round';
    traceFgCloud(ctx);
    ctx.stroke();
  });

  const traceCheckpointCloud = (ctx: CanvasRenderingContext2D): void => {
    const cx = CP_CLOUD_CX;
    const cy = CP_CLOUD_CY;
    const cr = CP_CLOUD_R;
    ctx.beginPath();
    ctx.arc(cx - cr * 0.85, cy + cr * 0.15, cr * 0.62, Math.PI * 0.5, Math.PI * 1.5);
    ctx.arc(cx - cr * 0.25, cy - cr * 0.38, cr * 0.68, Math.PI * 1.0, Math.PI * 1.85);
    ctx.arc(cx + cr * 0.45, cy - cr * 0.22, cr * 0.58, Math.PI * 1.25, Math.PI * 0.05);
    ctx.arc(cx + cr * 0.92, cy + cr * 0.18, cr * 0.56, Math.PI * 1.5, Math.PI * 0.5);
    ctx.closePath();
  };

  const checkpointFill = createCanvasTexture(CP_CLOUD_W, CP_CLOUD_H, (ctx) => {
    ctx.fillStyle = '#ffffff';
    traceCheckpointCloud(ctx);
    ctx.fill();
  });

  const checkpointRim = createCanvasTexture(CP_CLOUD_W, CP_CLOUD_H, (ctx) => {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 7.5;
    ctx.lineJoin = 'round';
    traceCheckpointCloud(ctx);
    ctx.stroke();
  });

  return {
    circle,
    softGlow,
    dashedRing,
    solidRing,
    altGradient,
    vignette,
    bgCloud,
    fgCloud,
    fgCloudRim,
    checkpointFill,
    checkpointRim,
  };
}

interface PixiTextEntry {
  texture: Texture;
  w: number;
  h: number;
}

// ---------- PixiJS WebGL Renderer Implementation ----------
export async function createPixiRenderer(
  canvas: HTMLCanvasElement,
  initW: number,
  initH: number,
  initDpr: number,
): Promise<GameRenderer> {
  const renderer = new WebGLRenderer();
  await renderer.init({
    canvas,
    width: Math.max(1, Math.round(initW)),
    height: Math.max(1, Math.round(initH)),
    resolution: initDpr,
    autoDensity: false,
    antialias: true,
    powerPreference: 'high-performance',
    backgroundColor: 0xffffff,
    backgroundAlpha: 1,
    clearBeforeRender: true,
  });

  const tex = createProceduralTextures();
  const textTexCache = new Map<string, PixiTextEntry>();
  const usedTextKeysThisFrame = new Set<string>();

  function getPixiTextTexture(
    text: string,
    fillCss: string,
    strokeCss: string,
    baseFont: number,
  ): PixiTextEntry | null {
    const qFill = quantizeColorKey(fillCss);
    const qStroke = quantizeColorKey(strokeCss);
    const key = `${baseFont}|${qFill}|${qStroke}|${text}`;
    usedTextKeysThisFrame.add(key);

    const existing = textTexCache.get(key);
    if (existing) {
      // Refresh LRU order
      textTexCache.delete(key);
      textTexCache.set(key, existing);
      return existing;
    }

    const sprite = getFloatingTextSprite(text, fillCss, strokeCss, baseFont);
    if (!sprite) return null;

    if (textTexCache.size >= 128) {
      for (const [oldKey, oldEntry] of textTexCache) {
        if (usedTextKeysThisFrame.has(oldKey)) continue;
        floatingTextPool.detachTexture(oldEntry.texture);
        oldEntry.texture.destroy(true);
        textTexCache.delete(oldKey);
        break;
      }
    }

    const entry: PixiTextEntry = {
      texture: Texture.from(sprite.canvas),
      w: sprite.w,
      h: sprite.h,
    };
    textTexCache.set(key, entry);
    return entry;
  }

  // ---------- Scene graph ----------
  const stage = new Container();

  // Screen-space sky backdrop
  const skyBgSprite = new Sprite(Texture.WHITE);
  const festiveHorizonSprite = new Sprite(tex.altGradient);
  festiveHorizonSprite.visible = false;
  const altGradSprite = new Sprite(tex.altGradient);
  stage.addChild(skyBgSprite, festiveHorizonSprite, altGradSprite);

  // World-space container (GPU camera transform!)
  const world = new Container();
  stage.addChild(world);

  const starPool = new SpritePool();
  const skyGfx = new Graphics();
  const speedLinesGfx = new Graphics();
  const cloudPool = new SpritePool();
  const hillsGfx = new Graphics();
  const plainsGlowPool = new SpritePool();
  const plainsGfx = new Graphics();
  const pipesGfx = new Graphics();
  const groundGfx = new Graphics();
  const trailGfx = new Graphics();
  const fxGfx = new Graphics();
  const pathGfx = new Graphics();
  const beatRingPool = new SpritePool();
  const pathEmblemGfx = new Graphics();

  // Persistent GPU-transformed bird hierarchy (white geometry tinted on GPU: zero re-tessellation on theme changes!)
  const birdLayer = new Container();
  const chromaRedGfx = new Graphics();
  const chromaBlueGfx = new Graphics();
  const birdContainer = new Container();
  const birdBodyGfx = new Graphics();
  const birdBellyGfx = new Graphics();
  const birdEyeWhiteGfx = new Graphics();
  const birdPupilGfx = new Graphics();
  const birdBeakGfx = new Graphics();
  const birdWingGfx = new Graphics();
  const birdFlashGfx = new Graphics();
  birdContainer.addChild(
    birdBodyGfx,
    birdBellyGfx,
    birdWingGfx,
    birdEyeWhiteGfx,
    birdPupilGfx,
    birdBeakGfx,
    birdFlashGfx,
  );
  birdLayer.addChild(chromaRedGfx, chromaBlueGfx, birdContainer);

  const orbiterGfx = new Graphics();
  const floatingTextPool = new SpritePool();

  // Pre-warm sprite pools once at init so hard-cutting into night/cyber scenes never allocates
  // hundreds of Sprites + addChild() calls on a single frame.
  starPool.prewarm(290, tex.circle);
  cloudPool.prewarm(16, tex.bgCloud);
  plainsGlowPool.prewarm(48, tex.softGlow);
  beatRingPool.prewarm(48, tex.dashedRing);
  floatingTextPool.prewarm(16, Texture.WHITE);

  world.addChild(
    starPool.container,
    skyGfx,
    speedLinesGfx,
    cloudPool.container,
    hillsGfx,
    plainsGlowPool.container,
    plainsGfx,
    pipesGfx,
    groundGfx,
    trailGfx,
    fxGfx,
    birdLayer,
    orbiterGfx,
    pathGfx,
    beatRingPool.container,
    pathEmblemGfx,
    floatingTextPool.container,
  );

  // Screen-space foreground & post overlays
  const fgCloudPool = new SpritePool();
  fgCloudPool.prewarm(20, tex.fgCloud);
  const fgCloudGfx = new Graphics();
  const screenClicksGfx = new Graphics();
  const flashSprite = new Sprite(Texture.WHITE);
  const vignetteSprite = new Sprite(tex.vignette);
  stage.addChild(fgCloudPool.container, fgCloudGfx, screenClicksGfx, flashSprite, vignetteSprite);

  // Cached bird radius so bird geometry only rebuilds on viewport resize;
  // theme/golden colors update purely via GPU .tint with zero re-tessellation!
  let lastBirdRKey = '';

  function ensureBirdGeometry(r: number, golden: boolean, CI: ThemeInts): void {
    const rKey = r.toFixed(2);
    if (rKey !== lastBirdRKey) {
      lastBirdRKey = rKey;

      birdBodyGfx.clear();
      birdBodyGfx
        .poly([-r * 1.05, 0, -r * 1.65, -r * 0.35, -r * 1.55, r * 0.3])
        .fill({ color: 0xffffff });
      birdBodyGfx.ellipse(0, 0, r * 1.22, r).fill({ color: 0xffffff });

      birdBellyGfx.clear();
      birdBellyGfx
        .ellipse(r * 0.18, r * 0.38, r * 0.78, r * 0.48)
        .fill({ color: 0xffffff, alpha: 0.28 });

      birdEyeWhiteGfx.clear();
      birdEyeWhiteGfx.circle(r * 0.5, -r * 0.36, r * 0.3).fill({ color: 0xffffff });

      birdPupilGfx.clear();
      birdPupilGfx.circle(r * 0.57, -r * 0.36, r * 0.14).fill({ color: 0xffffff });

      birdBeakGfx.clear();
      birdBeakGfx
        .poly([r * 1.02, -r * 0.08, r * 1.62, r * 0.1, r * 0.98, r * 0.3])
        .fill({ color: 0xffffff });

      birdWingGfx.clear();
      birdWingGfx.position.set(-r * 0.12, r * 0.06);
      birdWingGfx.ellipse(0, 0, r * 0.72, r * 0.4).fill({ color: 0xffffff });

      const drawWhiteSilhouette = (g: Graphics): void => {
        g.clear();
        g.poly([-r * 1.05, 0, -r * 1.65, -r * 0.35, -r * 1.55, r * 0.3]).fill({ color: 0xffffff });
        g.ellipse(0, 0, r * 1.22, r).fill({ color: 0xffffff });
      };
      drawWhiteSilhouette(birdFlashGfx);
      drawWhiteSilhouette(chromaRedGfx);
      drawWhiteSilhouette(chromaBlueGfx);
    }

    birdBodyGfx.tint = golden ? CI.warning : CI.accent;
    birdWingGfx.tint = golden ? CI.accent : CI.onAccent;
    birdBellyGfx.tint = CI.onAccent;
    birdEyeWhiteGfx.tint = CI.sky;
    birdPupilGfx.tint = CI.text;
    birdBeakGfx.tint = golden ? CI.danger : CI.warning;
    birdFlashGfx.tint = CI.onAccent;
    chromaRedGfx.tint = CI.danger;
    chromaBlueGfx.tint = CI.accent;
  }

  function addGlowSprite(
    pool: SpritePool,
    x: number,
    y: number,
    radius: number,
    color: number,
    alpha: number,
  ): void {
    if (alpha <= 0.005 || radius <= 0.5) return;
    const sp = pool.acquire(tex.softGlow);
    sp.position.set(x, y);
    sp.width = radius * 2.1;
    sp.height = radius * 2.1;
    sp.tint = color;
    sp.alpha = Math.min(1, alpha);
  }

  function renderBackgroundFireworkSlots(
    W: number,
    H: number,
    S: SimulationState,
    CI: ThemeInts,
    strength: number,
    slots: readonly FestiveFireworkSlot[],
    seedSalt: number,
  ): void {
    if (strength <= 0.01) return;
    const pulse = S.fx.beatPulse;
    const minDim = Math.min(W, H);
    const fwPalette = [CI.success, CI.accent, CI.warning];

    for (let sIdx = 0; sIdx < slots.length; sIdx++) {
      const slot = slots[sIdx];
      const phase = (S.time + slot.offset) % slot.cycle;
      if (phase > 2.0) continue;

      const idx = Math.floor((S.time + slot.offset) / slot.cycle) + seedSalt;
      const hx = Math.abs(Math.sin(idx * 127.7 + (sIdx + seedSalt) * 31.3) * 43758.5) % 1;
      const hy = Math.abs(Math.sin(idx * 269.3 + (sIdx + seedSalt) * 71.9) * 19341.1) % 1;
      const hr = Math.abs(Math.sin(idx * 419.1 + (sIdx + seedSalt) * 17.7) * 28411.7) % 1;

      const bx = W * (0.12 + hx * 0.76);
      const by = H * (0.1 + hy * 0.34);
      const radius = minDim * (0.068 + hr * 0.048);
      const mainCol = fwPalette[slot.colorIdx];
      const altCol = slot.colorIdx === 0 ? CI.text : CI.success;

      if (phase < 0.42) {
        const u = phase / 0.42;
        const ease = 1 - (1 - u) * (1 - u);
        const startY = by + H * 0.24;
        const curY = startY + (by - startY) * ease;
        const tailY = startY + (by - startY) * Math.max(0, ease - 0.16);
        const alpha = Math.min(1, strength * Math.sin(u * Math.PI) * 0.72);

        skyGfx
          .moveTo(bx, tailY)
          .lineTo(bx, curY)
          .stroke({ width: 1.8, color: CI.success, alpha, cap: 'round' });
        addGlowSprite(starPool, bx, curY, 6, CI.warning, alpha * 0.75);
        continue;
      }

      const u = (phase - 0.42) / 1.58;
      const expand = 1 - (1 - u) * (1 - u) * (1 - u);
      const dist = radius * expand;
      const tailDist = dist * Math.max(0.18, 0.72 - u * 0.18);
      const droop = u * u * radius * 0.44;
      const fade = u < 0.12 ? u / 0.12 : Math.pow(Math.max(0, 1 - (u - 0.12) / 0.88), 1.45);
      const alpha = Math.min(1, strength * fade * (0.72 + pulse * 0.26));
      if (alpha <= 0.01) continue;

      if (u < 0.45) {
        const flashA = (1 - u / 0.45) * alpha * 0.55;
        addGlowSprite(starPool, bx, by, radius * (0.45 + u * 0.55), mainCol, flashA);
      }

      const rays = 14;
      const angleOff = (idx * 0.73 + sIdx * 1.1) % (Math.PI * 2);
      const lw = Math.max(1.1, minDim * 0.0024 * (1 - u * 0.45));
      const tipD = Math.max(2.4, minDim * 0.006 * (1 - u * 0.35));

      for (let k = 0; k < rays; k++) {
        const a = angleOff + (k / rays) * Math.PI * 2;
        const cosA = Math.cos(a);
        const sinA = Math.sin(a);
        const x1 = bx + cosA * tailDist;
        const y1 = by + sinA * tailDist + droop * 0.65;
        const x2 = bx + cosA * dist;
        const y2 = by + sinA * dist + droop;
        const twinkle = 0.72 + 0.28 * Math.sin(S.time * 18 + k * 2.4 + idx);
        const col = k % 2 === 0 ? mainCol : altCol;

        skyGfx
          .moveTo(x1, y1)
          .lineTo(x2, y2)
          .stroke({ width: lw, color: col, alpha: alpha * 0.76 * twinkle, cap: 'round' });

        const tipSp = starPool.acquire(tex.circle);
        tipSp.position.set(x2, y2);
        tipSp.width = tipD;
        tipSp.height = tipD;
        tipSp.tint = col;
        tipSp.alpha = alpha * twinkle;
      }

      const innerDist = dist * 0.52;
      const innerD = Math.max(2.0, minDim * 0.0046 * (1 - u * 0.35));
      for (let k = 0; k < 7; k++) {
        const a = angleOff + ((k + 0.5) / 7) * Math.PI * 2;
        const sp = starPool.acquire(tex.circle);
        sp.position.set(bx + Math.cos(a) * innerDist, by + Math.sin(a) * innerDist + droop * 0.85);
        sp.width = innerD;
        sp.height = innerD;
        sp.tint = altCol;
        sp.alpha = alpha * 0.82;
      }
    }
  }

  function renderSky(
    W: number,
    H: number,
    S: SimulationState,
    CI: ThemeInts,
    night: number,
    festive: number,
    bounds: CameraWorldBounds,
  ): void {
    skyGfx.clear();

    // Night stars (batched circle sprites + sparkle cross on bright stars)
    if (night > 0.02) {
      const spanX = Math.max(W * 1.9, bounds.maxX - bounds.minX + W * 0.2);
      const offX = Math.min(-W * 0.45, bounds.minX);
      const topY = Math.min(-H * 0.32, bounds.minY);
      const spanY = Math.max(H * 1.08, H * 0.82 - topY);
      const pulse = S.fx.beatPulse;
      const drift = S.time * W * 0.004;
      const palette = [CI.text, CI.warning, CI.accent];

      for (let i = 0; i < STAR_FIELD.length; i++) {
        const st = STAR_FIELD[i];
        const rawX = (st.h1 * spanX - drift * st.parallax) % spanX;
        const x = (rawX < 0 ? rawX + spanX : rawX) + offX;
        const y = topY + st.h2 * spanY;
        const horizonFade = Math.max(0, Math.min(1, (H * 0.86 - y) / (H * 0.26)));
        if (horizonFade <= 0.02) continue;

        const twinkle =
          0.55 + 0.45 * (0.5 + 0.5 * Math.sin(S.time * st.twinkleSpeed + st.phase));
        const r = st.baseR * (1 + pulse * (st.isBright ? 0.32 : 0.12));
        const col = palette[st.colorIdx];
        const alpha = Math.min(1, night * horizonFade * twinkle * (st.isBright ? 1.0 : 0.85));

        if (st.isBright) {
          addGlowSprite(starPool, x, y, r * (3.6 + pulse * 1.6), col, alpha * 0.5);
        }

        const sp = starPool.acquire(tex.circle);
        sp.position.set(x, y);
        sp.width = r * 2.2;
        sp.height = r * 2.2;
        sp.tint = col;
        sp.alpha = alpha;

        if (st.isBright) {
          const arm = r * (3.2 + pulse * 1.8);
          skyGfx
            .moveTo(x - arm, y)
            .lineTo(x + arm, y)
            .moveTo(x, y - arm)
            .lineTo(x, y + arm)
            .stroke({
              width: Math.max(0.9, r * 0.44),
              color: col,
              alpha: alpha * 0.72,
              cap: 'round',
            });
        }
      }

      // Shooting star
      const cycle = 5.2;
      const phase = (S.time + 2.1) % cycle;
      if (phase < 0.85) {
        const idx = Math.floor((S.time + 2.1) / cycle);
        const u = phase / 0.85;
        const sx0 = W * (0.25 + (Math.abs(Math.sin(idx * 91.7) * 43758.5) % 1) * 0.55);
        const sy0 = H * (0.06 + (Math.abs(Math.sin(idx * 53.3) * 19341.1) % 1) * 0.22);
        const travelX = -W * 0.22;
        const travelY = H * 0.14;
        const headX = sx0 + travelX * u;
        const headY = sy0 + travelY * u;
        const tailU = Math.max(0, u - 0.24);
        const tailX = sx0 + travelX * tailU;
        const tailY = sy0 + travelY * tailU;
        const fade = Math.sin(u * Math.PI);

        skyGfx
          .moveTo(headX, headY)
          .lineTo(tailX, tailY)
          .stroke({ width: 2.0, color: CI.text, alpha: night * fade * 0.78, cap: 'round' });
        addGlowSprite(starPool, headX, headY, 8, CI.text, night * fade * 0.55);
        const headSp = starPool.acquire(tex.circle);
        headSp.position.set(headX, headY);
        headSp.width = 4.6;
        headSp.height = 4.6;
        headSp.tint = CI.text;
        headSp.alpha = night * fade;
      }
    }

    // Chinese New Year festive sky: Kongming lanterns (孔明灯) + blooming fireworks (除夕礼花)
    if (festive > 0.01) {
      const pulse = S.fx.beatPulse;
      const minDim = Math.min(W, H);
      const spanX = Math.max(W * 1.45, bounds.maxX - bounds.minX + W * 0.16);
      const offX = Math.min(-W * 0.22, bounds.minX);
      const topY = Math.min(-H * 0.14, bounds.minY);
      const spanY = Math.max(H * 0.98, H * 0.88 - topY);

      for (let i = 0; i < FESTIVE_LANTERNS.length; i++) {
        const lt = FESTIVE_LANTERNS[i];
        const rawX = (lt.h1 * spanX - S.time * W * lt.driftSpeed) % spanX;
        const baseX = (rawX < 0 ? rawX + spanX : rawX) + offX;
        const x = baseX + Math.sin(S.time * lt.swayFreq + lt.phase) * lt.swayAmp;

        const rawY = (lt.h2 - S.time * lt.riseSpeed) % 1;
        const normY = rawY < 0 ? rawY + 1 : rawY;
        const y = topY + normY * spanY;

        const edgeFade = Math.min(1, normY / 0.14, (1 - normY) / 0.16);
        if (edgeFade <= 0.02) continue;

        const flicker = 0.88 + 0.12 * Math.sin(S.time * 4.3 + lt.phase * 2.1);
        const alpha = festive * edgeFade * (0.62 + 0.26 * lt.scale);
        const s = Math.max(4.5, minDim * 0.0145 * lt.scale);

        addGlowSprite(starPool, x, y + s * 0.15, s * (2.5 + pulse * 0.45), CI.warning, alpha * 0.42 * flicker);

        // Tapered vermilion paper lantern body
        skyGfx
          .moveTo(x - s * 0.56, y - s * 0.62)
          .quadraticCurveTo(x, y - s * 0.92, x + s * 0.56, y - s * 0.62)
          .lineTo(x + s * 0.42, y + s * 0.62)
          .lineTo(x - s * 0.42, y + s * 0.62)
          .closePath()
          .fill({ color: CI.accent, alpha: alpha * 0.92 });

        // Warm golden inner glow
        skyGfx
          .ellipse(x, y + s * 0.18, s * 0.3, s * 0.38)
          .fill({ color: CI.success, alpha: alpha * 0.78 * flicker });

        // Golden base rim
        skyGfx
          .moveTo(x - s * 0.44, y + s * 0.62)
          .lineTo(x + s * 0.44, y + s * 0.62)
          .stroke({ width: Math.max(1, s * 0.12), color: CI.success, alpha: alpha * 0.9, cap: 'round' });

        // Tiny candle flame core
        const flameSp = starPool.acquire(tex.circle);
        const flameD = Math.max(2.2, s * 0.26);
        flameSp.position.set(x, y + s * 0.48);
        flameSp.width = flameD;
        flameSp.height = flameD;
        flameSp.tint = CI.text;
        flameSp.alpha = alpha * 0.92;
      }

      renderBackgroundFireworkSlots(W, H, S, CI, festive, FESTIVE_FIREWORK_SLOTS, 0);
    }

    // Scene effect: grandFireworks (全屏大烟花 + 提高背景小烟花频率)
    const grandFw = getActiveSceneEffect(S, 'grandFireworks');
    if (grandFw && grandFw.strength > 0.01) {
      const strength = Math.min(1.5, grandFw.strength);
      renderBackgroundFireworkSlots(W, H, S, CI, Math.min(1, strength), BOOSTED_FIREWORK_SLOTS, 41);

      const pulse = S.fx.beatPulse;
      const maxDim = Math.max(W, H);
      const minDim = Math.min(W, H);
      const loopCycle = 5.6;
      const loopIdx = grandFw.duration > 6.5 ? Math.floor(grandFw.elapsed / loopCycle) : 0;
      const loopElapsed = grandFw.duration > 6.5 ? grandFw.elapsed % loopCycle : grandFw.elapsed;

      for (let sIdx = 0; sIdx < GRAND_FIREWORK_SHELLS.length; sIdx++) {
        const sh = GRAND_FIREWORK_SHELLS[sIdx];
        const tLocal = loopElapsed - sh.launchAt;
        if (tLocal < 0 || tLocal > sh.launchDur + sh.bloomDur) continue;

        const hShiftX =
          loopIdx === 0
            ? 0
            : ((Math.abs(Math.sin((loopIdx * 37 + sIdx * 13) * 19.7) * 43758.5) % 1) - 0.5) * 0.34;
        const hShiftY =
          loopIdx === 0
            ? 0
            : ((Math.abs(Math.sin((loopIdx * 53 + sIdx * 29) * 31.3) * 19341.1) % 1) - 0.5) * 0.14;
        const bx = W * Math.max(0.24, Math.min(0.76, sh.bxFrac + hShiftX));
        const by = H * Math.max(0.2, Math.min(0.42, sh.byFrac + hShiftY));
        const radius = maxDim * sh.radFrac;
        const cIdx = (sh.colorIdx + loopIdx) % 2;
        const primaryCol = cIdx === 0 ? CI.success : CI.accent;
        const secondaryCol = cIdx === 0 ? CI.accent : CI.success;
        const accentCol = CI.warning;

        if (tLocal < sh.launchDur) {
          const u = tLocal / sh.launchDur;
          const ease = 1 - (1 - u) * (1 - u);
          const startX = bx + (sIdx === 0 ? W * 0.03 : -W * 0.04);
          const startY = H * 0.96;
          const curX = startX + (bx - startX) * ease;
          const curY = startY + (by - startY) * ease;
          const tailU = Math.max(0, ease - 0.22);
          const tailX = startX + (bx - startX) * tailU;
          const tailY = startY + (by - startY) * tailU;
          const alpha = Math.min(1, strength * Math.sin(u * Math.PI) * 0.9);

          skyGfx
            .moveTo(tailX, tailY)
            .lineTo(curX, curY)
            .stroke({ width: Math.max(2.4, minDim * 0.005), color: CI.success, alpha, cap: 'round' });
          addGlowSprite(starPool, curX, curY, Math.max(12, minDim * 0.028), CI.warning, alpha * 0.85);
          continue;
        }

        const u = (tLocal - sh.launchDur) / sh.bloomDur;
        const expand = 1 - Math.pow(1 - u, 3.2);
        const dist = radius * expand;
        const tailDist = dist * Math.max(0.14, 0.72 - u * 0.24);
        const droop = u * u * radius * 0.34;
        const fade = u < 0.09 ? u / 0.09 : Math.pow(Math.max(0, 1 - (u - 0.09) / 0.91), 1.35);
        const alpha = Math.min(0.92, strength * fade * (0.78 + pulse * 0.2));
        if (alpha <= 0.01) continue;

        if (u < 0.52) {
          const flashA = (1 - u / 0.52) * alpha * 0.62;
          addGlowSprite(starPool, bx, by, radius * (0.36 + u * 0.58), primaryCol, flashA);
          addGlowSprite(starPool, bx, by, radius * (0.18 + u * 0.32), CI.text, flashA * 0.7);
        }

        const outerRays = 36;
        const angleOff = sIdx * 0.29;
        const outerLw = Math.max(1.5, minDim * 0.0038 * (1 - u * 0.45));
        const tipD = Math.max(3.6, minDim * 0.0104 * (1 - u * 0.32));

        for (let k = 0; k < outerRays; k++) {
          const a = angleOff + (k / outerRays) * Math.PI * 2;
          const cosA = Math.cos(a);
          const sinA = Math.sin(a);
          const radialJitter = 0.92 + 0.14 * Math.sin(k * 7.3 + sIdx * 3.1);
          const d1 = tailDist * radialJitter;
          const d2 = dist * radialJitter;
          const x1 = bx + cosA * d1;
          const y1 = by + sinA * d1 + droop * 0.62;
          const x2 = bx + cosA * d2;
          const y2 = by + sinA * d2 + droop;
          const twinkle = 0.72 + 0.28 * Math.sin(S.time * 16 + k * 1.9 + sIdx);
          const col = k % 3 === 0 ? primaryCol : k % 3 === 1 ? secondaryCol : accentCol;

          skyGfx
            .moveTo(x1, y1)
            .lineTo(x2, y2)
            .stroke({ width: outerLw, color: col, alpha: alpha * 0.74 * twinkle, cap: 'round' });

          const tipSp = starPool.acquire(tex.circle);
          tipSp.position.set(x2, y2);
          tipSp.width = tipD;
          tipSp.height = tipD;
          tipSp.tint = k % 4 === 0 ? CI.text : col;
          tipSp.alpha = alpha * twinkle;

          if (k % 4 === 0) {
            addGlowSprite(starPool, x2, y2, tipD * 1.7, col, alpha * 0.42 * twinkle);
          }
        }

        const midDist = dist * 0.64;
        const midTail = midDist * 0.72;
        const midLw = Math.max(1.1, outerLw * 0.7);
        const midD = Math.max(2.8, minDim * 0.0076 * (1 - u * 0.3));
        for (let k = 0; k < 24; k++) {
          const a = angleOff + ((k + 0.5) / 24) * Math.PI * 2;
          const cosA = Math.cos(a);
          const sinA = Math.sin(a);
          const x1 = bx + cosA * midTail;
          const y1 = by + sinA * midTail + droop * 0.55;
          const x2 = bx + cosA * midDist;
          const y2 = by + sinA * midDist + droop * 0.78;
          const twinkle = 0.68 + 0.32 * Math.sin(S.time * 22 + k * 3.1);
          const col = k % 2 === 0 ? CI.text : secondaryCol;

          skyGfx
            .moveTo(x1, y1)
            .lineTo(x2, y2)
            .stroke({ width: midLw, color: col, alpha: alpha * 0.65 * twinkle, cap: 'round' });

          const sp = starPool.acquire(tex.circle);
          sp.position.set(x2, y2);
          sp.width = midD;
          sp.height = midD;
          sp.tint = col;
          sp.alpha = alpha * 0.9 * twinkle;
        }

        const innerDist = dist * 0.34;
        const innerD = Math.max(2.4, minDim * 0.0064 * (1 - u * 0.25));
        for (let k = 0; k < 16; k++) {
          const a = angleOff + (k / 16) * Math.PI * 2 + u * 0.15;
          const sp = starPool.acquire(tex.circle);
          sp.position.set(bx + Math.cos(a) * innerDist, by + Math.sin(a) * innerDist + droop * 0.5);
          sp.width = innerD;
          sp.height = innerD;
          sp.tint = CI.text;
          sp.alpha = alpha * 0.85;
        }

        if (u > 0.38 && u < 0.96) {
          const cu = (u - 0.38) / 0.58;
          const cExpand = 1 - (1 - cu) * (1 - cu);
          const cFade = cu < 0.18 ? cu / 0.18 : 1 - (cu - 0.18) / 0.82;
          const cAlpha = alpha * cFade * 0.85;
          const cRadius = minDim * 0.055 * cExpand;
          const cDotD = Math.max(2.2, minDim * 0.0056 * (1 - cu * 0.4));
          const cCount = 8;
          for (let c = 0; c < cCount; c++) {
            const ca = angleOff + (c / cCount) * Math.PI * 2 + 0.2;
            const cx = bx + Math.cos(ca) * dist * 0.92;
            const cy = by + Math.sin(ca) * dist * 0.92 + droop;
            const cCol = c % 2 === 0 ? CI.success : CI.warning;
            addGlowSprite(starPool, cx, cy, cRadius * 0.7, cCol, cAlpha * 0.45);
            for (let m = 0; m < 6; m++) {
              const ma = (m / 6) * Math.PI * 2 + c;
              const sp = starPool.acquire(tex.circle);
              sp.position.set(cx + Math.cos(ma) * cRadius, cy + Math.sin(ma) * cRadius + cu * cu * 8);
              sp.width = cDotD;
              sp.height = cDotD;
              sp.tint = cCol;
              sp.alpha = cAlpha;
            }
          }
        }
      }
    }

    // Beat-reactive sun/moon + soft halo
    const pulse = S.fx.beatPulse;
    const sunX = W * 0.82;
    const sunY = H * 0.16;
    const baseR = Math.min(W, H) * 0.095;
    addGlowSprite(starPool, sunX, sunY, baseR * (1.5 + pulse * 0.42), CI.warning, 0.1 + pulse * 0.12);
    const sunCore = starPool.acquire(tex.circle);
    sunCore.position.set(sunX, sunY);
    const coreD = baseR * (1 + pulse * 0.12) * 2;
    sunCore.width = coreD;
    sunCore.height = coreD;
    sunCore.tint = CI.warning;
    sunCore.alpha = 0.12 + pulse * 0.08;
  }

  function renderSpeedLines(S: SimulationState, CI: ThemeInts): void {
    speedLinesGfx.clear();
    if (!S.fx.speedLines.length) return;
    const col = S.golden ? CI.warning : CI.accent;
    for (const sl of S.fx.speedLines) {
      speedLinesGfx
        .moveTo(sl.x, sl.y)
        .lineTo(sl.x + sl.len, sl.y)
        .stroke({ width: 1.5, color: col, alpha: sl.alpha, cap: 'round' });
    }
  }

  function renderClouds(H: number, S: SimulationState, CI: ThemeInts): void {
    const ax = BG_CLOUD_CX / BG_CLOUD_W;
    const ay = BG_CLOUD_CY / BG_CLOUD_H;
    for (const cl of S.clouds) {
      const sp = cloudPool.acquire(tex.bgCloud);
      sp.anchor.set(ax, ay);
      sp.position.set(cl.x, cl.y * H);
      const sc = cl.r / BG_CLOUD_R;
      sp.scale.set(sc);
      sp.tint = CI.text;
      sp.alpha = cl.a;
    }
  }

  function renderHills(
    H: number,
    S: SimulationState,
    CI: ThemeInts,
    bounds: CameraWorldBounds,
  ): void {
    hillsGfx.clear();
    const gh = H * GROUND_H;
    const beatLift = S.fx.beatPulse * H * 0.008;
    const sinkY = S.altitudeRatio * H * 0.36;
    const hillFade = Math.max(0.25, 1 - S.altitudeRatio * 0.75);

    for (let layer = 0; layer < 2; layer++) {
      const base =
        H -
        gh -
        (layer === 0 ? H * 0.075 : H * 0.02) -
        beatLift * (layer + 1) * 0.5 +
        sinkY * (layer === 0 ? 0.65 : 1.0);
      const amp = H * (layer === 0 ? 0.04 : 0.028);
      const off = S.time * H * (layer === 0 ? 0.02 : 0.045) + layer * 130;
      const waveLen = H * 0.2;

      hillsGfx.moveTo(bounds.minX, bounds.maxY);
      for (let x = bounds.minX; x <= bounds.maxX; x += 28) {
        hillsGfx.lineTo(x, base + Math.sin((x + off) / waveLen + layer * 1.9) * amp);
      }
      hillsGfx.lineTo(
        bounds.maxX,
        base + Math.sin((bounds.maxX + off) / waveLen + layer * 1.9) * amp,
      );
      hillsGfx.lineTo(bounds.maxX, bounds.maxY);
      hillsGfx.closePath().fill({ color: CI.success, alpha: (layer === 0 ? 0.1 : 0.16) * hillFade });
    }
  }

  function renderNightStargazers(
    x: number,
    baseY: number,
    H: number,
    S: SimulationState,
    CI: ThemeInts,
    alpha: number,
    variant: number,
    seed: number,
  ): void {
    const pH = H * 0.038;
    const headR = pH * 0.21;
    const limbW = Math.max(1.5, pH * 0.13);
    const bodyW = Math.max(2.2, pH * 0.24);
    const bob = Math.sin(S.time * 1.9 + seed * 3.1) * pH * 0.035;
    const flicker = 0.86 + Math.sin(S.time * 4.7 + seed * 5.3) * 0.14;
    const bodyCol = CI.text;
    const accentCol = CI.accent;

    // Warm ground lantern helper
    const drawLantern = (lx: number): void => {
      const ly = baseY - pH * 0.12;
      addGlowSprite(plainsGlowPool, lx, ly, pH * 1.45, CI.warning, alpha * 0.42 * flicker);
      plainsGfx
        .rect(lx - pH * 0.08, ly - pH * 0.11, pH * 0.16, pH * 0.22)
        .fill({ color: CI.warning, alpha: alpha * 0.95 });
      plainsGfx
        .circle(lx, ly - pH * 0.12, pH * 0.05)
        .fill({ color: bodyCol, alpha: alpha * 0.7 });
    };

    if (variant === 0) {
      // 差分 0：坐草地指星星
      const lx = x - pH * 0.95;
      drawLantern(lx);
      plainsGfx
        .roundRect(x - pH * 0.72, baseY - pH * 0.09, pH * 1.5, pH * 0.11, pH * 0.05)
        .fill({ color: accentCol, alpha: alpha * 0.5 });

      // 左边小人：微微后仰仰望
      const p1x = x - pH * 0.34;
      const p1HipY = baseY - pH * 0.1;
      const p1ShX = p1x - pH * 0.12;
      const p1ShY = p1HipY - pH * 0.46 + bob * 0.5;
      plainsGfx
        .moveTo(p1x, p1HipY)
        .lineTo(p1x + pH * 0.3, baseY - pH * 0.04)
        .moveTo(p1x, p1HipY)
        .lineTo(p1ShX, p1ShY)
        .moveTo(p1ShX, p1ShY)
        .lineTo(p1x - pH * 0.26, baseY - pH * 0.06)
        .stroke({ width: limbW, color: bodyCol, alpha: alpha * 0.92, cap: 'round', join: 'round' });
      plainsGfx
        .moveTo(p1x, p1HipY)
        .lineTo(p1ShX, p1ShY)
        .stroke({ width: bodyW, color: bodyCol, alpha: alpha * 0.95, cap: 'round' });
      plainsGfx
        .circle(p1ShX - pH * 0.04, p1ShY - headR * 1.15, headR)
        .fill({ color: bodyCol, alpha: alpha * 0.96 });

      // 右边小人：抬手指向星空
      const p2x = x + pH * 0.28;
      const p2HipY = baseY - pH * 0.1;
      const p2ShX = p2x + pH * 0.04;
      const p2ShY = p2HipY - pH * 0.48 - bob * 0.4;
      const armSway = Math.sin(S.time * 2.2 + seed) * pH * 0.06;
      plainsGfx
        .moveTo(p2x, p2HipY)
        .lineTo(p2x + pH * 0.32, baseY - pH * 0.04)
        .moveTo(p2ShX, p2ShY)
        .lineTo(p2ShX + pH * 0.44, p2ShY - pH * 0.48 + armSway)
        .stroke({ width: limbW, color: bodyCol, alpha: alpha * 0.92, cap: 'round', join: 'round' });
      plainsGfx
        .moveTo(p2x, p2HipY)
        .lineTo(p2ShX, p2ShY)
        .stroke({ width: bodyW, color: accentCol, alpha: alpha * 0.92, cap: 'round' });
      plainsGfx
        .circle(p2ShX + pH * 0.05, p2ShY - headR * 1.15, headR)
        .fill({ color: bodyCol, alpha: alpha * 0.96 });
    } else if (variant === 1) {
      // 差分 1：望远镜观星
      const scopeX = x + pH * 0.32;
      const scopeY = baseY - pH * 0.62;
      drawLantern(x + pH * 0.92);

      // 三脚架与望远镜筒
      plainsGfx
        .moveTo(scopeX, scopeY)
        .lineTo(scopeX - pH * 0.26, baseY)
        .moveTo(scopeX, scopeY)
        .lineTo(scopeX + pH * 0.26, baseY)
        .moveTo(scopeX, scopeY)
        .lineTo(scopeX, baseY - pH * 0.04)
        .stroke({ width: Math.max(1.1, limbW * 0.7), color: bodyCol, alpha: alpha * 0.8, cap: 'round' });
      plainsGfx
        .moveTo(scopeX - pH * 0.24, scopeY + pH * 0.14)
        .lineTo(scopeX + pH * 0.34, scopeY - pH * 0.22)
        .stroke({ width: Math.max(2.2, bodyW * 0.9), color: accentCol, alpha: alpha * 0.95, cap: 'round' });
      // 镜口微光
      addGlowSprite(plainsGlowPool, scopeX + pH * 0.36, scopeY - pH * 0.24, pH * 0.35, CI.accent, alpha * 0.45);

      // 左一（前倾凑近目镜）
      const p1x = scopeX - pH * 0.44;
      const p1HipY = baseY - pH * 0.42;
      const p1ShX = p1x + pH * 0.14;
      const p1ShY = baseY - pH * 0.78 + bob * 0.4;
      plainsGfx
        .moveTo(p1x - pH * 0.1, baseY)
        .lineTo(p1x, p1HipY)
        .lineTo(p1x + pH * 0.14, baseY)
        .moveTo(p1ShX, p1ShY)
        .lineTo(scopeX - pH * 0.18, scopeY + pH * 0.1)
        .stroke({ width: limbW, color: bodyCol, alpha: alpha * 0.92, cap: 'round', join: 'round' });
      plainsGfx
        .moveTo(p1x, p1HipY)
        .lineTo(p1ShX, p1ShY)
        .stroke({ width: bodyW, color: bodyCol, alpha: alpha * 0.95, cap: 'round' });
      plainsGfx
        .circle(p1ShX + pH * 0.08, p1ShY - headR * 0.95, headR)
        .fill({ color: bodyCol, alpha: alpha * 0.96 });

      // 左二（站在身旁仰头看天）
      const p2x = p1x - pH * 0.48;
      const p2HipY = baseY - pH * 0.44;
      const p2ShY = baseY - pH * 0.86 - bob * 0.35;
      plainsGfx
        .moveTo(p2x - pH * 0.08, baseY)
        .lineTo(p2x, p2HipY)
        .lineTo(p2x + pH * 0.1, baseY)
        .stroke({ width: limbW, color: bodyCol, alpha: alpha * 0.9, cap: 'round', join: 'round' });
      plainsGfx
        .moveTo(p2x, p2HipY)
        .lineTo(p2x, p2ShY)
        .stroke({ width: bodyW, color: accentCol, alpha: alpha * 0.9, cap: 'round' });
      plainsGfx
        .circle(p2x + pH * 0.03, p2ShY - headR * 1.15, headR)
        .fill({ color: bodyCol, alpha: alpha * 0.96 });
    } else if (variant === 2) {
      // 差分 2：并肩依偎观星
      drawLantern(x + pH * 0.82);
      plainsGfx
        .roundRect(x - pH * 0.62, baseY - pH * 0.09, pH * 1.24, pH * 0.11, pH * 0.05)
        .fill({ color: accentCol, alpha: alpha * 0.5 });

      const p1x = x - pH * 0.18;
      const p2x = x + pH * 0.18;
      const hipY = baseY - pH * 0.1;
      const p1ShY = hipY - pH * 0.5 + bob * 0.35;
      const p2ShX = p2x - pH * 0.1;
      const p2ShY = hipY - pH * 0.44 + bob * 0.35;

      // 两人双腿与躯干
      plainsGfx
        .moveTo(p1x, hipY)
        .lineTo(p1x - pH * 0.24, baseY - pH * 0.04)
        .moveTo(p2x, hipY)
        .lineTo(p2x + pH * 0.28, baseY - pH * 0.04)
        .stroke({ width: limbW, color: bodyCol, alpha: alpha * 0.9, cap: 'round' });
      plainsGfx
        .moveTo(p1x, hipY)
        .lineTo(p1x, p1ShY)
        .stroke({ width: bodyW, color: bodyCol, alpha: alpha * 0.95, cap: 'round' });
      plainsGfx
        .moveTo(p2x, hipY)
        .lineTo(p2ShX, p2ShY)
        .stroke({ width: bodyW, color: accentCol, alpha: alpha * 0.92, cap: 'round' });

      // 头部依偎
      plainsGfx
        .circle(p1x + pH * 0.02, p1ShY - headR * 1.1, headR)
        .circle(p2ShX - pH * 0.06, p2ShY - headR * 0.95, headR * 0.95)
        .fill({ color: bodyCol, alpha: alpha * 0.96 });

      // 两人之间缓缓飘起的小星芒
      const floatPhase = (S.time * 0.55 + seed) % 1;
      const sx = x + Math.sin(floatPhase * Math.PI * 2) * pH * 0.1;
      const sy = p1ShY - headR * 2.2 - floatPhase * pH * 0.65;
      const sr = pH * 0.12 * (1 - floatPhase * 0.4);
      const sa = alpha * Math.sin(floatPhase * Math.PI) * 0.9;
      if (sa > 0.04) {
        addGlowSprite(plainsGlowPool, sx, sy, sr * 2.6, CI.warning, sa * 0.55);
        plainsGfx
          .poly([sx, sy - sr, sx + sr * 0.5, sy, sx, sy + sr, sx - sr * 0.5, sy])
          .fill({ color: CI.warning, alpha: sa });
      }
    } else {
      // 差分 3：躺草地仰望星空
      drawLantern(x - pH * 1.15);
      plainsGfx
        .roundRect(x - pH * 0.92, baseY - pH * 0.08, pH * 1.9, pH * 0.1, pH * 0.05)
        .fill({ color: accentCol, alpha: alpha * 0.5 });

      // 左边小人：头朝左仰躺，膝盖微曲
      const lHeadX = x - pH * 0.64;
      const lHeadY = baseY - pH * 0.22 + bob * 0.3;
      plainsGfx
        .moveTo(lHeadX + headR, baseY - pH * 0.16)
        .lineTo(x - pH * 0.12, baseY - pH * 0.14)
        .stroke({ width: bodyW, color: bodyCol, alpha: alpha * 0.94, cap: 'round' });
      plainsGfx
        .moveTo(x - pH * 0.12, baseY - pH * 0.14)
        .lineTo(x + pH * 0.04, baseY - pH * 0.32)
        .lineTo(x + pH * 0.16, baseY - pH * 0.06)
        .stroke({ width: limbW, color: bodyCol, alpha: alpha * 0.9, cap: 'round', join: 'round' });
      plainsGfx.circle(lHeadX, lHeadY, headR).fill({ color: bodyCol, alpha: alpha * 0.96 });

      // 右边小人：靠在草地上微支起身仰望
      const rHeadX = x + pH * 0.68;
      const rHeadY = baseY - pH * 0.34 - bob * 0.3;
      plainsGfx
        .moveTo(x + pH * 0.3, baseY - pH * 0.12)
        .lineTo(rHeadX - pH * 0.08, rHeadY + headR * 0.9)
        .stroke({ width: bodyW, color: accentCol, alpha: alpha * 0.92, cap: 'round' });
      plainsGfx
        .moveTo(x + pH * 0.3, baseY - pH * 0.12)
        .lineTo(x + pH * 0.02, baseY - pH * 0.06)
        .moveTo(rHeadX - pH * 0.08, rHeadY + headR * 0.9)
        .lineTo(rHeadX + pH * 0.12, baseY - pH * 0.06)
        .stroke({ width: limbW, color: bodyCol, alpha: alpha * 0.9, cap: 'round', join: 'round' });
      plainsGfx.circle(rHeadX, rHeadY, headR).fill({ color: bodyCol, alpha: alpha * 0.96 });
    }
  }

  function renderPlainsScenery(
    H: number,
    S: SimulationState,
    CI: ThemeInts,
    night: number,
    bounds: CameraWorldBounds,
  ): void {
    plainsGfx.clear();
    const plainVis = Math.max(0, Math.min(1, 1 - (S.altitudeRatio - 0.15) / 0.65));
    if (plainVis <= 0.01) return;

    const gh = H * GROUND_H;
    const sinkY = Math.max(0, S.altitudeRatio - 0.4) * H * 0.28;
    const groundY = H - gh + sinkY;
    const unit = Math.max(44, H * 0.22);
    const scrollPx = S.time * H * (S.mode === 'play' ? 0.14 : 0.055);
    const firstIdx = Math.floor((scrollPx + bounds.minX) / unit) - 1;
    const lastIdx = Math.ceil((scrollPx + bounds.maxX) / unit) + 1;

    // Meadow strip
    const meadowH = H * 0.036;
    const meadowBottom = Math.max(groundY + meadowH, bounds.maxY);
    plainsGfx.moveTo(bounds.minX, meadowBottom);
    for (let x = bounds.minX; x <= bounds.maxX; x += 36) {
      const wave = Math.sin((x + scrollPx) * 0.018) * H * 0.008;
      plainsGfx.lineTo(x, groundY - meadowH * 0.55 + wave);
    }
    plainsGfx.lineTo(
      bounds.maxX,
      groundY - meadowH * 0.55 + Math.sin((bounds.maxX + scrollPx) * 0.018) * H * 0.008,
    );
    plainsGfx.lineTo(bounds.maxX, meadowBottom);
    plainsGfx.closePath().fill({ color: CI.success, alpha: plainVis * 0.26 });

    for (let idx = firstIdx; idx <= lastIdx; idx++) {
      const x = idx * unit - scrollPx;
      const h = Math.abs(Math.sin(idx * 127.1 + 311.7) * 43758.5453) % 1;
      const h2 = Math.abs(Math.sin(idx * 269.5 + 183.3) * 19341.123) % 1;
      const baseY = groundY + Math.sin((x + scrollPx) * 0.018) * H * 0.005;

      if (h < 0.27) {
        // Windmill
        const towerH = H * (0.115 + h2 * 0.032);
        const baseW = towerH * 0.38;
        const topW = towerH * 0.2;
        const hubY = baseY - towerH * 0.86;
        const bladeLen = towerH * 0.62;
        const rot = S.time * (1.7 + h2 * 0.8) + idx * 1.3;

        if (night > 0.05) {
          const pulse = 0.88 + Math.sin(S.time * 3.1 + idx) * 0.12;
          addGlowSprite(plainsGlowPool, x, hubY, bladeLen * 1.15, CI.warning, plainVis * night * 0.42 * pulse);
          addGlowSprite(plainsGlowPool, x, baseY - baseW * 0.22, towerH * 0.55, CI.warning, plainVis * night * 0.28);
        }

        const bodyA = plainVis * (0.42 + night * 0.16);
        plainsGfx
          .poly([
            x - baseW / 2,
            baseY,
            x - topW / 2,
            baseY - towerH,
            x + topW / 2,
            baseY - towerH,
            x + baseW / 2,
            baseY,
          ])
          .fill({ color: CI.text, alpha: bodyA });
        plainsGfx
          .poly([x - topW * 0.72, baseY - towerH, x, baseY - towerH * 1.18, x + topW * 0.72, baseY - towerH])
          .fill({ color: CI.accent, alpha: bodyA });

        const doorColor = night > 0.25 ? CI.warning : CI.sky;
        const doorAlpha = plainVis * (night > 0.25 ? 0.85 : 0.5);
        plainsGfx
          .rect(x - baseW * 0.16, baseY - baseW * 0.28, baseW * 0.32, baseW * 0.28)
          .fill({ color: doorColor, alpha: doorAlpha });
        plainsGfx
          .circle(x, baseY - baseW * 0.28, baseW * 0.16)
          .fill({ color: doorColor, alpha: doorAlpha });
        if (night > 0.15) {
          const tw = topW * 0.34;
          plainsGfx
            .rect(x - tw / 2, baseY - towerH * 0.62, tw, tw * 1.2)
            .fill({ color: doorColor, alpha: doorAlpha });
        }

        // 4 rotating blades
        const bladeCol = night > 0.25 ? CI.accent : CI.text;
        const bladeA = plainVis * (0.48 + night * 0.24);
        const bladeW = Math.max(1.3, H * 0.0028);
        const sailA = plainVis * (0.28 + night * 0.22);
        const sailW = bladeLen * 0.2;
        for (let b = 0; b < 4; b++) {
          const a = rot + (b * Math.PI) / 2;
          const dx = Math.sin(a);
          const dy = -Math.cos(a);
          const px = Math.cos(a);
          const py = Math.sin(a);
          const tipX = x + dx * bladeLen;
          const tipY = hubY + dy * bladeLen;

          plainsGfx
            .moveTo(x, hubY)
            .lineTo(tipX, tipY)
            .stroke({ width: bladeW, color: bladeCol, alpha: bladeA });

          const s0 = bladeLen * 0.26;
          const s1 = bladeLen * 0.92;
          plainsGfx
            .poly([
              x + dx * s0 + px * 1.5,
              hubY + dy * s0 + py * 1.5,
              x + dx * s1 + px * 1.5,
              hubY + dy * s1 + py * 1.5,
              x + dx * s1 + px * (1.5 + sailW),
              hubY + dy * s1 + py * (1.5 + sailW),
              x + dx * s0 + px * (1.5 + sailW),
              hubY + dy * s0 + py * (1.5 + sailW),
            ])
            .fill({ color: CI.accent, alpha: sailA });

          if (night > 0.2) {
            plainsGfx
              .circle(tipX, tipY, Math.max(1.5, H * 0.0032))
              .fill({ color: CI.warning, alpha: plainVis * night * 0.85 });
          }
        }
        plainsGfx
          .circle(x, hubY, Math.max(2.2, H * 0.006))
          .fill({ color: CI.warning, alpha: plainVis * (0.65 + night * 0.35) });
      } else if (h < 0.56) {
        // Cozy House + Chimney Smoke
        const houseW = H * (0.074 + h2 * 0.024);
        const houseH = houseW * 0.66;
        const roofH = houseW * 0.42;
        const winS = houseW * 0.22;
        const winCx = x - houseW * 0.21;
        const winCy = baseY - houseH * 0.56;

        if (night > 0.05) {
          const flicker = 0.88 + Math.sin(S.time * 5.2 + idx * 2.3) * 0.12;
          addGlowSprite(plainsGlowPool, winCx, winCy, houseW * 1.05, CI.warning, plainVis * night * 0.42 * flicker);
          addGlowSprite(plainsGlowPool, x + houseW * 0.18, baseY - houseH * 0.26, houseW * 0.65, CI.warning, plainVis * night * 0.25);
        }

        const wallA = plainVis * (0.38 + night * 0.16);
        const chimX = x + houseW * 0.22;
        const chimTop = baseY - houseH - roofH * 0.72;
        plainsGfx
          .rect(chimX - houseW * 0.07, chimTop, houseW * 0.14, roofH * 0.55)
          .fill({ color: CI.text, alpha: wallA });

        for (let sp = 0; sp < 3; sp++) {
          const phase = (S.time * 0.45 + sp / 3 + h2) % 1;
          const sx = chimX + Math.sin(phase * Math.PI * 2 + idx) * houseW * 0.12 - phase * houseW * 0.18;
          const sy = chimTop - phase * houseH * 0.95;
          const sr = houseW * (0.06 + phase * 0.1);
          const puff = plainsGlowPool.acquire(tex.circle);
          puff.position.set(sx, sy);
          puff.width = sr * 2;
          puff.height = sr * 2;
          puff.tint = CI.text;
          puff.alpha = plainVis * (1 - phase) * (0.22 + night * 0.1);
        }

        plainsGfx.rect(x - houseW / 2, baseY - houseH, houseW, houseH).fill({ color: CI.text, alpha: wallA });
        plainsGfx
          .poly([x - houseW * 0.62, baseY - houseH, x, baseY - houseH - roofH, x + houseW * 0.62, baseY - houseH])
          .fill({ color: CI.warning, alpha: plainVis * (0.45 + night * 0.22) });

        const winCol = night > 0.25 ? CI.warning : CI.sky;
        const winA = plainVis * (night > 0.25 ? 0.92 : 0.55);
        plainsGfx.rect(x - houseW * 0.32, baseY - houseH * 0.68, winS, winS).fill({ color: winCol, alpha: winA });
        plainsGfx
          .rect(x + houseW * 0.08, baseY - houseH * 0.52, houseW * 0.2, houseH * 0.52)
          .fill({ color: winCol, alpha: winA });
      } else if (night > 0.22 && h >= 0.72 && h < 0.9) {
        // Nighttime Stargazing Couple (4 distinct poses)
        const h3 = Math.abs(Math.sin(idx * 419.2 + 97.1) * 28411.719) % 1;
        const variant = Math.floor(h3 * 4) % 4;
        const starVis = Math.min(1, (night - 0.22) / 0.35);
        renderNightStargazers(x, baseY, H, S, CI, plainVis * starVis, variant, idx + h3);
      } else if (h < 0.84) {
        // Trees
        const treeCount = h2 > 0.5 ? 2 : 1;
        const treeA = plainVis * 0.36;
        for (let ti = 0; ti < treeCount; ti++) {
          const tx = x + (ti === 0 ? 0 : unit * 0.22);
          const th = H * (0.048 + ((h2 + ti * 0.27) % 0.4) * 0.05);
          const sway = Math.sin(S.time * 2.2 + idx * 1.7 + ti) * H * 0.004;
          plainsGfx.rect(tx - th * 0.08, baseY - th * 0.52, th * 0.16, th * 0.52).fill({ color: CI.text, alpha: treeA });
          plainsGfx
            .circle(tx + sway, baseY - th * 0.72, th * 0.42)
            .circle(tx - th * 0.25 + sway * 0.8, baseY - th * 0.56, th * 0.3)
            .circle(tx + th * 0.25 + sway * 0.8, baseY - th * 0.56, th * 0.3)
            .fill({ color: CI.success, alpha: treeA });
        }
      } else {
        // Wooden Fence + Night Lantern
        const fw = unit * 0.42;
        const fh = H * 0.022;
        const fenceA = plainVis * (0.3 + night * 0.18);
        const lw = Math.max(1.2, H * 0.0028);
        for (let p = 0; p < 4; p++) {
          const px = x - fw / 2 + (fw / 3) * p;
          plainsGfx.moveTo(px, baseY).lineTo(px, baseY - fh);
        }
        plainsGfx
          .moveTo(x - fw / 2, baseY - fh * 0.72)
          .lineTo(x + fw / 2, baseY - fh * 0.72)
          .moveTo(x - fw / 2, baseY - fh * 0.35)
          .lineTo(x + fw / 2, baseY - fh * 0.35);

        if (night > 0.1) {
          const lampX = x + fw * 0.56;
          const lampTop = baseY - fh * 2.1;
          plainsGfx.moveTo(lampX, baseY).lineTo(lampX, lampTop);
          plainsGfx.stroke({ width: lw, color: CI.text, alpha: fenceA });
          const pulse = 0.85 + Math.sin(S.time * 4.0 + idx) * 0.15;
          addGlowSprite(plainsGlowPool, lampX, lampTop, fh * 2.4, CI.warning, plainVis * night * 0.45 * pulse);
          plainsGfx
            .circle(lampX, lampTop, Math.max(2, H * 0.0042))
            .fill({ color: CI.warning, alpha: plainVis * night * 0.95 });
        } else {
          plainsGfx.stroke({ width: lw, color: CI.text, alpha: fenceA });
        }
      }

      // Fireflies at night
      if (night > 0.2) {
        const fx = x + (h2 - 0.5) * unit * 0.7;
        const fy = baseY - H * (0.025 + h * 0.065) + Math.sin(S.time * 2.6 + idx * 1.9) * H * 0.012;
        const glow = 0.45 + 0.55 * Math.sin(S.time * 4.5 + idx * 3.1);
        addGlowSprite(plainsGlowPool, fx, fy, H * 0.022, CI.warning, plainVis * night * 0.35 * glow);
        const ff = plainsGlowPool.acquire(tex.circle);
        ff.position.set(fx, fy);
        const ffD = Math.max(2.6, H * 0.0052);
        ff.width = ffD;
        ff.height = ffD;
        ff.tint = CI.warning;
        ff.alpha = plainVis * night * 0.85 * glow;
      }

      // Grass tufts
      const grassLw = Math.max(1.2, H * 0.0024);
      for (let gi = 0; gi < 3; gi++) {
        const gx = x + (gi - 1) * (unit * 0.31) + h2 * unit * 0.1;
        const ghBlade = H * (0.012 + ((gi + h) % 0.5) * 0.012);
        const bend = Math.sin(S.time * 3.4 + idx * 2.1 + gi * 1.4) * ghBlade * 0.45;
        plainsGfx
          .moveTo(gx, baseY)
          .quadraticCurveTo(gx + bend * 0.5, baseY - ghBlade * 0.6, gx + bend, baseY - ghBlade)
          .moveTo(gx + 3, baseY)
          .quadraticCurveTo(gx + 3 + bend * 0.6, baseY - ghBlade * 0.5, gx + 4 + bend * 1.1, baseY - ghBlade * 0.8);
      }
      plainsGfx.stroke({ width: grassLw, color: CI.success, alpha: plainVis * 0.42, cap: 'round' });
    }
  }

  function renderPipes(
    W: number,
    H: number,
    S: SimulationState,
    CI: ThemeInts,
    bounds: CameraWorldBounds,
  ): void {
    pipesGfx.clear();
    const lv = S.level;
    if (!lv) return;

    const pw = H * PIPE_W_H;
    const capH = Math.max(6, H * 0.032);
    const over = pw * 0.08;
    const gh = H * GROUND_H;
    const topBleed = Math.max(H * 1.5, -bounds.minY + H * 0.5);
    const birdXPx = W * BIRD_X_W;
    const speedPx = SPEED_H * H;
    const maxX = bounds.maxX + pw + over;
    const minRightX = bounds.minX - pw - over;

    for (let i = 0; i < lv.pipes.length; i++) {
      const pipe = lv.pipes[i];
      const cx = birdXPx + speedPx * (pipe.t - S.song);
      const x = cx - pw / 2;
      if (x > maxX) break;
      if (x + pw + over < minRightX) continue;

      const top = (pipe.gapTop - S.camY) * H;
      const bottom = (pipe.gapBottom - S.camY) * H;
      const flash = pipe.clearFlash || 0;
      const topH = Math.max(0, top + topBleed);
      const botH = Math.max(0, H - gh - bottom);

      pipesGfx.rect(x, -topBleed, pw, topH).rect(x, bottom, pw, botH).fill({ color: CI.success });
      pipesGfx
        .rect(x + pw * 0.14, -topBleed, pw * 0.12, topH)
        .rect(x + pw * 0.14, bottom, pw * 0.12, botH)
        .fill({ color: CI.onAccent, alpha: 0.22 + flash * 0.35 });

      pipesGfx
        .roundRect(x - over, top - capH, pw + over * 2, capH, capH * 0.35)
        .roundRect(x - over, bottom, pw + over * 2, capH, capH * 0.35)
        .fill({ color: CI.success });
      pipesGfx
        .rect(x - over + pw * 0.14, top - capH, pw * 0.12, capH)
        .rect(x - over + pw * 0.14, bottom, pw * 0.12, capH)
        .fill({ color: CI.onAccent, alpha: 0.22 + flash * 0.4 });

      if (flash > 0.01) {
        pipesGfx
          .roundRect(x - over, top - capH, pw + over * 2, capH, capH * 0.35)
          .roundRect(x - over, bottom, pw + over * 2, capH, capH * 0.35)
          .fill({ color: CI.warning, alpha: flash * 0.45 });
      }
    }
  }

  function renderGround(
    H: number,
    S: SimulationState,
    CI: ThemeInts,
    bounds: CameraWorldBounds,
  ): void {
    groundGfx.clear();
    const gh = H * GROUND_H;
    const groundTop = H - gh;
    const groundW = bounds.maxX - bounds.minX;
    const groundFillH = Math.max(gh, bounds.maxY - groundTop);

    groundGfx.rect(bounds.minX, groundTop, groundW, groundFillH).fill({ color: CI.border, alpha: 0.85 });
    groundGfx.rect(bounds.minX, groundTop, groundW, Math.max(3, H * 0.009)).fill({ color: CI.success });

    const step = H * GROUND_TILE_H;
    const off = S.ground % step;
    const startX = Math.floor((bounds.minX - gh - step) / step) * step;
    for (let x = startX; x < bounds.maxX + gh + step; x += step) {
      groundGfx.moveTo(x - off, groundTop + 5).lineTo(x - off + gh * 0.75, H);
    }
    groundGfx.stroke({ width: Math.max(1, H * 0.0035), color: CI.text, alpha: 0.12 });
  }

  function renderTrail(H: number, S: SimulationState, CI: ThemeInts): void {
    trailGfx.clear();
    const trail = S.fx.trail;
    if (trail.length < 2) return;
    const r = H * R_H;
    const prevBeat = S.level && S.nextBeat > 0 ? S.level.beats[S.nextBeat - 1] : null;
    const col = S.golden
      ? CI.warning
      : prevBeat
        ? prevBeat.fire
          ? FIRE_INT
          : ICE_INT
        : CI.accent;

    for (let i = 1; i < trail.length; i++) {
      const prev = trail[i - 1];
      const curr = trail[i];
      const ratio = curr.life / curr.max;
      trailGfx
        .moveTo(prev.x, prev.y)
        .lineTo(curr.x, curr.y)
        .stroke({
          width: Math.max(1.5, r * 1.15 * ratio),
          color: col,
          alpha: ratio * (S.golden ? 0.34 : 0.22),
          cap: 'round',
        });
    }

    if (S.golden || S.fx.combo >= 8) {
      for (let i = 0; i < trail.length; i += 4) {
        const tp = trail[i];
        const ratio = tp.life / tp.max;
        const sc = 0.7 + 0.3 * ratio;
        trailGfx
          .ellipse(tp.x, tp.y, r * 1.15 * sc, r * 0.9 * sc)
          .fill({ color: col, alpha: ratio * 0.16 });
      }
    }
  }

  function renderWorldFx(H: number, S: SimulationState, CI: ThemeInts): void {
    fxGfx.clear();

    // Legacy golden trail dots
    for (const p of S.parts) {
      fxGfx.circle(p.x, p.y, p.s).fill({ color: CI.warning, alpha: Math.max(0, p.life / p.max) * 0.8 });
    }

    // Rich particles
    for (const p of S.fx.particles) {
      const ratio = Math.max(0, p.life / p.max);
      const alpha = Math.min(1, ratio * 1.25);
      const col = resolveColorInt(p.color, CI);

      if (p.kind === 'spark') {
        const speed = Math.hypot(p.vx, p.vy);
        const nx = speed > 1 ? p.vx / speed : 1;
        const ny = speed > 1 ? p.vy / speed : 0;
        const len = Math.max(p.size * 1.6, Math.min(p.size * 6, speed * 0.032));
        fxGfx
          .moveTo(p.x, p.y)
          .lineTo(p.x - nx * len, p.y - ny * len)
          .stroke({ width: Math.max(1.4, p.size * 0.75 * ratio), color: col, alpha, cap: 'round' });
      } else if (p.kind === 'feather') {
        const rx = p.size * 1.35;
        const ry = p.size * 0.48;
        const c = Math.cos(p.rot);
        const s = Math.sin(p.rot);
        // Rotated diamond-feather polygon (fast & crisp)
        fxGfx
          .poly([
            p.x + c * rx,
            p.y + s * rx,
            p.x - s * ry,
            p.y + c * ry,
            p.x - c * rx,
            p.y - s * rx,
            p.x + s * ry,
            p.y - c * ry,
          ])
          .fill({ color: col, alpha });
      } else if (p.kind === 'confetti') {
        const hw = p.size * 0.6;
        const hh = p.size * 0.35 * Math.abs(Math.cos(p.rot * 2.2)) + 0.5;
        const c = Math.cos(p.rot);
        const s = Math.sin(p.rot);
        fxGfx
          .poly([
            p.x + c * -hw - s * -hh,
            p.y + s * -hw + c * -hh,
            p.x + c * hw - s * -hh,
            p.y + s * hw + c * -hh,
            p.x + c * hw - s * hh,
            p.y + s * hw + c * hh,
            p.x + c * -hw - s * hh,
            p.y + s * -hw + c * hh,
          ])
          .fill({ color: col, alpha });
      } else {
        fxGfx.circle(p.x, p.y, Math.max(0.5, p.size * ratio)).fill({ color: col, alpha });
      }
    }

    // Shockwave rings
    for (const ring of S.fx.rings) {
      const k = 1 - Math.max(0, ring.life / ring.max);
      const ease = 1 - (1 - k) * (1 - k);
      const radius = ring.r0 + (ring.r1 - ring.r0) * ease;
      fxGfx
        .circle(ring.x, ring.y, radius)
        .stroke({
          width: Math.max(1, ring.lineWidth * (1 - k * 0.65)),
          color: resolveColorInt(ring.color, CI),
          alpha: (1 - k) * 0.82,
        });
    }

    // World-space click ripples
    const base = H * R_H;
    const lw = Math.max(1.5, base * 0.18);
    for (const ck of S.clicks) {
      if (ck.screenSpace) continue;
      const k = 1 - ck.life / ck.max;
      fxGfx
        .circle(ck.x, ck.y, base * 0.45 + k * base * 1.7)
        .stroke({ width: lw, color: CI.accent, alpha: (1 - k) * 0.85 });
      fxGfx
        .circle(ck.x, ck.y, Math.max(1, base * 0.3 * (1 - k)))
        .fill({ color: CI.accent, alpha: (1 - k) * 0.35 });
    }
  }

  function renderBird(
    W: number,
    H: number,
    S: SimulationState,
    CI: ThemeInts,
    chromaPx: number,
  ): void {
    const b = S.bird;
    const r = H * R_H;
    const bx = W * BIRD_X_W;
    const by = (b.y - S.camY) * H;

    ensureBirdGeometry(r, S.golden, CI);

    birdContainer.position.set(bx, by);
    birdContainer.rotation = b.rot;
    birdContainer.scale.set(S.fx.squashX, S.fx.squashY);
    birdWingGfx.rotation = Math.sin(b.wing) * 0.55 + 0.15;

    if (S.fx.impactFlashTimer > 0) {
      birdFlashGfx.visible = true;
      birdFlashGfx.alpha = Math.min(0.85, S.fx.impactFlashTimer * 18);
    } else {
      birdFlashGfx.visible = false;
    }

    if (chromaPx > 0.4) {
      chromaRedGfx.visible = true;
      chromaRedGfx.position.set(bx - chromaPx, by);
      chromaRedGfx.rotation = b.rot;
      chromaRedGfx.scale.set(S.fx.squashX, S.fx.squashY);
      chromaRedGfx.alpha = 0.42;

      chromaBlueGfx.visible = true;
      chromaBlueGfx.position.set(bx + chromaPx, by);
      chromaBlueGfx.rotation = b.rot;
      chromaBlueGfx.scale.set(S.fx.squashX, S.fx.squashY);
      chromaBlueGfx.alpha = 0.42;
    } else {
      chromaRedGfx.visible = false;
      chromaBlueGfx.visible = false;
    }
  }

  function renderOrbiter(W: number, H: number, S: SimulationState, CI: ThemeInts): void {
    orbiterGfx.clear();
    const lv = S.level;
    if (
      !lv ||
      !S.orbiterVisible ||
      S.mode === 'ready' ||
      (S.mode === 'over' && !S.won) ||
      S.nextBeat >= lv.N
    ) {
      return;
    }

    const i = S.nextBeat;
    const beat = lv.beats[i];
    const prevT = i > 0 ? lv.beats[i - 1].t : lv.beats[0].t - 0.5;
    const span = Math.max(0.05, beat.t - prevT);
    const u = Math.max(0, Math.min(1.25, (S.song - prevT) / span));
    const angle = Math.PI + Math.PI * u;

    const r = H * R_H;
    const bx = W * BIRD_X_W;
    const by = (S.bird.y - S.camY) * H;
    const orbitR = r * 2.15;
    const orbR = r * 0.56;
    const orbColor = beat.fire ? FIRE_INT : ICE_INT;
    const birdRingColor = beat.fire ? ICE_INT : FIRE_INT;
    const inWindow = Math.abs(S.song - beat.t) <= HIT_WINDOW;

    orbiterGfx
      .circle(bx, by, r * 1.38)
      .stroke({ width: Math.max(1.5, r * 0.13), color: birdRingColor, alpha: 0.32 });

    // Dynamic world-space motion trail generated as the orbiter moves
    const oTrail = S.fx.orbiterTrail;
    const maxJump = r * 3.5;
    for (let tIdx = 1; tIdx < oTrail.length; tIdx++) {
      const prev = oTrail[tIdx - 1];
      const curr = oTrail[tIdx];
      if (prev.fire !== curr.fire) continue;
      if (Math.hypot(curr.x - prev.x, curr.y - prev.y) > maxJump) continue;
      const ratio = Math.max(0, curr.life / curr.max);
      orbiterGfx
        .moveTo(prev.x, prev.y)
        .lineTo(curr.x, curr.y)
        .stroke({
          width: Math.max(1.4, orbR * 0.9 * ratio),
          color: curr.fire ? FIRE_INT : ICE_INT,
          alpha: ratio * 0.5,
          cap: 'round',
        });
    }

    const ox = bx + Math.cos(angle) * orbitR;
    const oy = by + Math.sin(angle) * orbitR;
    const drawR = inWindow ? orbR * 1.28 : orbR;
    const pitch = Math.cos(angle) * 0.42;
    const wingFlap = Math.sin(S.time * (inWindow ? 36 : 22)) * 0.65;
    const cp = Math.cos(pitch);
    const sp = Math.sin(pitch);
    const tx = (lx: number, ly: number): number => ox + lx * cp - ly * sp;
    const ty = (lx: number, ly: number): number => oy + lx * sp + ly * cp;

    if (inWindow) {
      orbiterGfx.circle(ox, oy, drawR * 2.05).fill({ color: orbColor, alpha: 0.26 });
    }

    // Mini bird tail + body + flapping wing + eye + beak
    orbiterGfx
      .poly([
        tx(-drawR * 0.9, 0),
        ty(-drawR * 0.9, 0),
        tx(-drawR * 1.55, -drawR * 0.38),
        ty(-drawR * 1.55, -drawR * 0.38),
        tx(-drawR * 1.45, drawR * 0.34),
        ty(-drawR * 1.45, drawR * 0.34),
      ])
      .fill({ color: orbColor });
    orbiterGfx.ellipse(ox, oy, drawR * 1.12, drawR * 0.92).fill({ color: orbColor });

    // Flapping mini wing (rotated oval approximation)
    const wCx = -drawR * 0.14;
    const wCy = drawR * 0.05;
    const wa = wingFlap - 0.3;
    const cw = Math.cos(wa);
    const sw = Math.sin(wa);
    const wrx = drawR * 0.62;
    const wry = drawR * 0.32;
    const wingPts: number[] = [];
    for (let k = 0; k < 10; k++) {
      const th = (k / 10) * Math.PI * 2;
      const wx = Math.cos(th) * wrx;
      const wy = Math.sin(th) * wry;
      const lx = wCx + wx * cw - wy * sw;
      const ly = wCy + wx * sw + wy * cw;
      wingPts.push(tx(lx, ly), ty(lx, ly));
    }
    orbiterGfx.poly(wingPts).fill({ color: 0xffffff, alpha: 0.88 });

    orbiterGfx
      .circle(tx(drawR * 0.44, -drawR * 0.28), ty(drawR * 0.44, -drawR * 0.28), drawR * 0.28)
      .fill({ color: 0xffffff });
    orbiterGfx
      .circle(tx(drawR * 0.51, -drawR * 0.28), ty(drawR * 0.51, -drawR * 0.28), drawR * 0.13)
      .fill({ color: CI.text });
    orbiterGfx
      .poly([
        tx(drawR * 0.92, -drawR * 0.08),
        ty(drawR * 0.92, -drawR * 0.08),
        tx(drawR * 1.45, drawR * 0.08),
        ty(drawR * 1.45, drawR * 0.08),
        tx(drawR * 0.9, drawR * 0.24),
        ty(drawR * 0.9, drawR * 0.24),
      ])
      .fill({ color: CI.warning });
  }

  function renderCheckpointCloud(
    x: number,
    y: number,
    baseR: number,
    claimed: boolean,
    time: number,
    CI: ThemeInts,
  ): void {
    const bob = Math.sin(time * 3.2 + x * 0.02) * baseR * 0.14;
    const cx = x;
    const cy = y + bob;
    const cr = baseR * 0.72;
    const rimColor = claimed ? CI.success : CI.warning;
    const mainA = claimed ? 0.55 : 0.95;

    pathGfx
      .ellipse(cx, cy, cr * 2.15, cr * 1.28)
      .fill({ color: rimColor, alpha: claimed ? 0.14 : 0.22 + Math.sin(time * 5) * 0.06 });

    // Unified fluffy cloud silhouette (fill + crisp outline, zero internal seams)
    const cpScale = cr / CP_CLOUD_R;
    const cpAx = CP_CLOUD_CX / CP_CLOUD_W;
    const cpAy = CP_CLOUD_CY / CP_CLOUD_H;

    const fillSp = beatRingPool.acquire(tex.checkpointFill);
    fillSp.anchor.set(cpAx, cpAy);
    fillSp.position.set(cx, cy);
    fillSp.scale.set(cpScale);
    fillSp.tint = CI.sky;
    fillSp.alpha = mainA;

    const rimSp = beatRingPool.acquire(tex.checkpointRim);
    rimSp.anchor.set(cpAx, cpAy);
    rimSp.position.set(cx, cy);
    rimSp.scale.set(cpScale);
    rimSp.tint = rimColor;
    rimSp.alpha = mainA;

    if (claimed) {
      pathEmblemGfx
        .moveTo(cx - cr * 0.35, cy + cr * 0.08)
        .lineTo(cx - cr * 0.08, cy + cr * 0.34)
        .lineTo(cx + cr * 0.42, cy - cr * 0.2)
        .stroke({ width: Math.max(1.8, baseR * 0.14), color: CI.success, alpha: mainA, cap: 'round', join: 'round' });
    } else {
      const s = cr * (0.42 + Math.sin(time * 6) * 0.06);
      const q = s * 0.26;
      pathEmblemGfx
        .poly([
          cx, cy - s,
          cx + q, cy - q,
          cx + s, cy,
          cx + q, cy + q,
          cx, cy + s,
          cx - q, cy + q,
          cx - s, cy,
          cx - q, cy - q,
        ])
        .fill({ color: CI.warning, alpha: mainA });
    }
  }

  function renderPathGuide(
    W: number,
    H: number,
    S: SimulationState,
    CI: ThemeInts,
    bounds: CameraWorldBounds,
  ): void {
    pathGfx.clear();
    pathEmblemGfx.clear();
    const lv = S.level;
    if (!lv || !lv.beats.length) return;

    const song = S.song;
    const baseR = H * R_H;
    const birdXPx = W * BIRD_X_W;
    const maxVisibleX = bounds.maxX + baseR * 4;
    const minVisibleX = bounds.minX - baseR * 4;
    const speedPx = SPEED_H * H;

    const lastT = lv.beats[lv.N - 1].t;
    const minVisibleT = Math.max(0, song + (minVisibleX - birdXPx) / speedPx);
    const maxVisibleT = Math.min(lastT, song + (maxVisibleX - birdXPx) / speedPx);

    let startIdx = Math.min(lv.beats.length - 1, Math.max(0, S.nextBeat));
    while (startIdx > 0 && birdXPx + speedPx * (lv.beats[startIdx - 1].t - song) >= minVisibleX) {
      startIdx -= 1;
    }
    let endIdx = Math.min(lv.beats.length - 1, Math.max(startIdx, S.nextBeat));
    while (
      endIdx + 1 < lv.beats.length &&
      birdXPx + speedPx * (lv.beats[endIdx].t - song) <= maxVisibleX
    ) {
      endIdx += 1;
    }

    // 1. Thick ADOFAI path bands (past & future)
    const bandW = Math.max(4, baseR * 0.9);
    const jStart = Math.max(1, startIdx);
    for (let pass = 0; pass < 2; pass++) {
      const isPastPass = pass === 0;
      let hasSeg = false;
      for (let j = jStart; j <= endIdx; j++) {
        const b0 = lv.beats[j - 1];
        const b1 = lv.beats[j];
        if ((b1.t <= song) !== isPastPass) continue;
        const x0 = birdXPx + speedPx * (b0.t - song);
        const x1 = birdXPx + speedPx * (b1.t - song);
        if (x1 < minVisibleX || x0 > maxVisibleX) continue;

        hasSeg = true;
        pathGfx.moveTo(x0, (pathYAt(lv.path, b0.t) - S.camY) * H);
        for (let t = b0.t + 0.04; t < b1.t - 1e-6; t += 0.04) {
          pathGfx.lineTo(birdXPx + speedPx * (t - song), (pathYAt(lv.path, t) - S.camY) * H);
        }
        pathGfx.lineTo(x1, (pathYAt(lv.path, b1.t) - S.camY) * H);
      }
      if (hasSeg) {
        pathGfx.stroke({
          width: bandW,
          color: CI.accent,
          alpha: isPastPass ? 0.28 : 0.14,
          cap: 'round',
          join: 'round',
        });
      }
    }

    // 2. Beat-locked thin solid centerline (zero cusp jitter!)
    if (maxVisibleT > minVisibleT) {
      let started = false;
      const appendSpan = (tA: number, tB: number): void => {
        if (tB <= tA) return;
        if (!started) {
          pathGfx.moveTo(birdXPx + speedPx * (tA - song), (pathYAt(lv.path, tA) - S.camY) * H);
          started = true;
        }
        for (let t = tA + 0.03; t < tB - 1e-6; t += 0.03) {
          pathGfx.lineTo(birdXPx + speedPx * (t - song), (pathYAt(lv.path, t) - S.camY) * H);
        }
        pathGfx.lineTo(birdXPx + speedPx * (tB - song), (pathYAt(lv.path, tB) - S.camY) * H);
      };

      if (startIdx === 0) {
        const b0T = lv.beats[0].t;
        if (lv.introLaunchT > 1e-6 && lv.introLaunchT < b0T) {
          appendSpan(0, lv.introLaunchT);
          appendSpan(lv.introLaunchT, b0T);
        } else {
          appendSpan(0, b0T);
        }
      }
      for (let j = jStart; j <= endIdx; j++) {
        appendSpan(lv.beats[j - 1].t, lv.beats[j].t);
      }
      if (started) {
        pathGfx.stroke({
          width: Math.max(1, baseR * 0.08),
          color: CI.accent,
          alpha: 0.3,
          cap: 'round',
          join: 'round',
        });
      }
    }

    // 3. Past beat dots, future beat rings (GPU batched sprites!), and checkpoints
    for (let i = startIdx; i <= endIdx; i++) {
      const beat = lv.beats[i];
      const xx = birdXPx + speedPx * (beat.t - song);
      if (xx < minVisibleX || xx > maxVisibleX) continue;
      const yy = (beat.y - S.camY) * H;

      if (i < S.nextBeat) {
        const res = S.beatResults[i];
        if (res) {
          pathGfx
            .circle(xx, yy, baseR * 0.35)
            .fill({ color: resolveColorInt(judgmentColor(res), CI), alpha: 0.92 });
        }
      } else {
        const isNext = i === S.nextBeat;
        const active = isNext && Math.abs(song - beat.t) <= HIT_WINDOW;
        const ringScale = active ? 2.25 + Math.sin(S.time * 28) * 0.11 : 2.25;
        const ringRadius = baseR * ringScale;

        const ringSp = beatRingPool.acquire(active ? tex.solidRing : tex.dashedRing);
        ringSp.position.set(xx, yy);
        // Ring texture radius is 0.44 * 128, so diameter / 0.88 matches target radius exactly
        const d = (ringRadius * 2) / 0.88;
        ringSp.width = d;
        ringSp.height = d;
        ringSp.tint = CI.accent;
        ringSp.alpha = active ? 1 : isNext ? 0.88 : 0.45;

        if (active) {
          const fillSp = beatRingPool.acquire(tex.circle);
          fillSp.position.set(xx, yy);
          fillSp.width = ringRadius * 2;
          fillSp.height = ringRadius * 2;
          fillSp.tint = CI.accent;
          fillSp.alpha = 0.2;

          const innerSp = beatRingPool.acquire(tex.solidRing);
          innerSp.position.set(xx, yy);
          const innerD = (baseR * 1.72 * 2) / 0.88;
          innerSp.width = innerD;
          innerSp.height = innerD;
          innerSp.tint = CI.accent;
          innerSp.alpha = 0.95;
        }
      }

      if (beat.checkpoint) {
        renderCheckpointCloud(xx, yy + baseR * 2.95, baseR, i <= S.lastCheckpoint, S.time, CI);
      }
    }
  }

  function renderFloatingTexts(H: number, S: SimulationState, C: ThemeColors): void {
    if (!S.fx.texts.length) return;
    const baseFont = Math.max(12, Math.round(H * 0.028));
    for (const tx of S.fx.texts) {
      const progress = 1 - Math.max(0, tx.life / tx.max);
      const pop =
        progress < 0.18
          ? 0.7 + (progress / 0.18) * 0.52
          : 1.22 - Math.min(1, (progress - 0.18) / 0.22) * 0.22;
      const alpha = progress > 0.65 ? Math.max(0, (1 - progress) / 0.35) : 1;
      const fillCss = resolveColor(tx.color, C);
      const entry = getPixiTextTexture(tx.text, fillCss, C.sky, baseFont);
      if (!entry) continue;

      const scale = pop * tx.scale;
      const dh = entry.h * scale;
      const sp = floatingTextPool.acquire(entry.texture);
      sp.position.set(tx.x, tx.y);
      sp.width = entry.w * scale;
      sp.height = dh;
      sp.tint = 0xffffff;
      sp.alpha = alpha;

      if (tx.subText) {
        const subFillCss = resolveColor(tx.subColor ?? 'text', C);
        const subEntry = getPixiTextTexture(tx.subText, subFillCss, C.sky, baseFont);
        if (subEntry) {
          const subScale = pop * (tx.subScale ?? 0.95);
          const subDh = subEntry.h * subScale;
          const subSp = floatingTextPool.acquire(subEntry.texture);
          subSp.position.set(tx.x, tx.y + (dh + subDh) * 0.34);
          subSp.width = subEntry.w * subScale;
          subSp.height = subDh;
          subSp.tint = 0xffffff;
          subSp.alpha = alpha;
        }
      }
    }
  }

  function renderForegroundClouds(
    W: number,
    H: number,
    S: SimulationState,
    CI: ThemeInts,
    night: number,
  ): void {
    fgCloudGfx.clear();
    const cloudVis = Math.max(0, Math.min(1, (S.altitudeRatio - 0.35) / 0.55));
    if (cloudVis <= 0.01) return;

    const spanW = W + H * 1.2;
    const padX = H * 0.6;
    const speedScale = S.mode === 'play' ? 1.0 : 0.35;
    const cloudFill = night > 0.35 ? CI.text : CI.sky;
    const cloudRim = night > 0.35 ? CI.accent : CI.onAccent;
    const fgAx = FG_CLOUD_CX / FG_CLOUD_W;
    const fgAy = FG_CLOUD_CY / FG_CLOUD_H;

    for (let i = 0; i < 8; i++) {
      const seed = i * 1.6180339;
      const isTop = i % 2 === 0;
      const layerSpeed = H * (0.24 + (i % 3) * 0.09) * speedScale;
      const rawX = (i * 0.145 * spanW - S.time * layerSpeed) % spanW;
      const x = (rawX < 0 ? rawX + spanW : rawX) - padX;
      const baseBandY = isTop
        ? H * (0.06 + ((seed * 3.7) % 0.18))
        : H * (0.76 + ((seed * 2.9) % 0.15));
      const bob = Math.sin(S.time * (1.2 + (i % 3) * 0.35) + seed * 5) * H * 0.016;
      const y = baseBandY + bob;
      const pulse = 1 + Math.sin(S.time * 1.9 + seed * 4) * 0.045;
      const r = H * (0.055 + (i % 3) * 0.024) * pulse;
      const sc = r / FG_CLOUD_R;

      const sp = fgCloudPool.acquire(tex.fgCloud);
      sp.anchor.set(fgAx, fgAy);
      sp.position.set(x, y);
      sp.scale.set(sc);
      sp.tint = cloudFill;
      sp.alpha = cloudVis * (night > 0.35 ? 0.14 + (i % 3) * 0.04 : 0.24 + (i % 3) * 0.06);

      const rimSp = fgCloudPool.acquire(tex.fgCloudRim);
      rimSp.anchor.set(fgAx, fgAy);
      rimSp.position.set(x, y);
      rimSp.scale.set(sc);
      rimSp.tint = cloudRim;
      rimSp.alpha = cloudVis * (night > 0.35 ? 0.24 : 0.14);
    }

    if (cloudVis > 0.35) {
      const wispVis = (cloudVis - 0.35) / 0.65;
      const wispCol = night > 0.35 ? CI.accent : CI.sky;
      const wispA = wispVis * (night > 0.35 ? 0.26 : 0.22);
      const wispW = Math.max(2, H * 0.008);
      for (let i = 0; i < 5; i++) {
        const wSpeed = H * (0.42 + i * 0.08) * speedScale;
        const rawX = (i * 0.23 * spanW - S.time * wSpeed) % spanW;
        const x = (rawX < 0 ? rawX + spanW : rawX) - padX;
        const y = H * (0.22 + i * 0.14) + Math.sin(S.time * 2.4 + i * 2.1) * H * 0.012;
        const len = H * (0.14 + (i % 3) * 0.06);
        fgCloudGfx
          .moveTo(x, y)
          .quadraticCurveTo(x + len * 0.5, y - H * 0.012, x + len, y)
          .stroke({ width: wispW, color: wispCol, alpha: wispA, cap: 'round' });
      }
    }
  }

  function renderScreenClicks(H: number, S: SimulationState, CI: ThemeInts): void {
    screenClicksGfx.clear();
    if (!S.clicks.length) return;
    const base = H * R_H;
    const lw = Math.max(1.5, base * 0.18);
    for (const ck of S.clicks) {
      if (!ck.screenSpace) continue;
      const k = 1 - ck.life / ck.max;
      screenClicksGfx
        .circle(ck.x, ck.y, base * 0.45 + k * base * 1.7)
        .stroke({ width: lw, color: CI.accent, alpha: (1 - k) * 0.85 });
      screenClicksGfx
        .circle(ck.x, ck.y, Math.max(1, base * 0.3 * (1 - k)))
        .fill({ color: CI.accent, alpha: (1 - k) * 0.35 });
    }
  }

  let destroyed = false;

  return {
    backend: 'webgl',

    resize(width: number, height: number, dpr: number): void {
      if (destroyed || !width || !height) return;
      renderer.resize(width, height, dpr);
    },

    render(W: number, H: number, S: SimulationState, C: ThemeColors): void {
      if (destroyed || !W || !H) return;

      const CI: ThemeInts = {
        sky: parseColorInt(C.sky),
        bg: parseColorInt(C.bg),
        accent: parseColorInt(C.accent),
        onAccent: parseColorInt(C.onAccent),
        text: parseColorInt(C.text),
        text2: parseColorInt(C.text2),
        border: parseColorInt(C.border),
        success: parseColorInt(C.success),
        warning: parseColorInt(C.warning),
        danger: parseColorInt(C.danger),
      };

      // Begin sprite pools
      usedTextKeysThisFrame.clear();
      starPool.beginFrame();
      cloudPool.beginFrame();
      plainsGlowPool.beginFrame();
      beatRingPool.beginFrame();
      floatingTextPool.beginFrame();
      fgCloudPool.beginFrame();

      const festive = C.festive ?? 0;

      // Screen-space sky backdrop
      skyBgSprite.position.set(-2, -2);
      skyBgSprite.width = W + 4;
      skyBgSprite.height = H + 4;
      skyBgSprite.tint = CI.sky;

      if (festive > 0.01) {
        festiveHorizonSprite.visible = true;
        festiveHorizonSprite.position.set(-2, H + 2);
        festiveHorizonSprite.scale.set((W + 4) / 4, -(H * 0.58 + 4) / 128);
        festiveHorizonSprite.tint = CI.accent;
        festiveHorizonSprite.alpha = festive * 0.18;
      } else {
        festiveHorizonSprite.visible = false;
      }

      if (S.altitudeRatio > 0.05) {
        altGradSprite.visible = true;
        altGradSprite.position.set(-2, -2);
        altGradSprite.width = W + 4;
        altGradSprite.height = H * 0.78 + 4;
        altGradSprite.tint = CI.accent;
        altGradSprite.alpha = S.altitudeRatio * 0.16;
      } else {
        altGradSprite.visible = false;
      }

      // GPU camera transform
      const cam = getCameraTransform(S.camera, W, H);
      const bounds = getCameraWorldBounds(W, H, cam.zoom, cam.tilt, cam.tx, cam.ty);
      world.position.set(W * 0.5 + cam.tx, H * 0.5 + cam.ty);
      world.pivot.set(W * 0.5, H * 0.5);
      world.rotation = cam.tilt;
      world.scale.set(cam.zoom);

      const night = skyNightFactor(C.sky);

      renderSky(W, H, S, CI, night, festive, bounds);
      renderSpeedLines(S, CI);
      renderClouds(H, S, CI);
      renderHills(H, S, CI, bounds);
      renderPlainsScenery(H, S, CI, night, bounds);

      if (S.mode !== 'ready' && S.level) {
        renderPipes(W, H, S, CI, bounds);
        renderGround(H, S, CI, bounds);
        renderTrail(H, S, CI);
        renderWorldFx(H, S, CI);
        renderBird(W, H, S, CI, cam.chromaPx);
        renderOrbiter(W, H, S, CI);
        renderPathGuide(W, H, S, CI, bounds);
        renderFloatingTexts(H, S, C);
      } else {
        pipesGfx.clear();
        pathGfx.clear();
        pathEmblemGfx.clear();
        orbiterGfx.clear();
        renderGround(H, S, CI, bounds);
        renderTrail(H, S, CI);
        renderWorldFx(H, S, CI);
        renderBird(W, H, S, CI, cam.chromaPx);
      }

      // Screen-space overlays
      renderForegroundClouds(W, H, S, CI, night);
      renderScreenClicks(H, S, CI);

      // Impact / milestone flash
      if (S.camera.flash > 0.01) {
        flashSprite.visible = true;
        flashSprite.position.set(-2, -2);
        flashSprite.width = W + 4;
        flashSprite.height = H + 4;
        flashSprite.tint = resolveColorInt(S.camera.flashColor, CI);
        flashSprite.alpha = Math.min(0.45, S.camera.flash * 0.42);
      } else {
        flashSprite.visible = false;
      }

      // Rhythmic vignette
      if (S.mode === 'play' && (S.fx.beatPulse > 0.02 || S.golden)) {
        vignetteSprite.visible = true;
        vignetteSprite.position.set(-2, -2);
        vignetteSprite.width = W + 4;
        vignetteSprite.height = H + 4;
        vignetteSprite.tint = S.golden ? CI.warning : CI.accent;
        vignetteSprite.alpha = S.fx.beatPulse * 0.14 + (S.golden ? 0.08 : 0);
      } else {
        vignetteSprite.visible = false;
      }

      // Hide unused pooled sprites
      starPool.endFrame();
      cloudPool.endFrame();
      plainsGlowPool.endFrame();
      beatRingPool.endFrame();
      floatingTextPool.endFrame();
      fgCloudPool.endFrame();

      renderer.render(stage);
    },

    destroy(): void {
      if (destroyed) return;
      destroyed = true;
      for (const entry of textTexCache.values()) {
        entry.texture.destroy(true);
      }
      textTexCache.clear();
      tex.circle.destroy(true);
      tex.softGlow.destroy(true);
      tex.dashedRing.destroy(true);
      tex.solidRing.destroy(true);
      tex.altGradient.destroy(true);
      tex.vignette.destroy(true);
      tex.bgCloud.destroy(true);
      tex.fgCloud.destroy(true);
      tex.fgCloudRim.destroy(true);
      tex.checkpointFill.destroy(true);
      tex.checkpointRim.destroy(true);
      stage.destroy({ children: true });
      renderer.destroy();
    },
  };
}
