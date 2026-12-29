import { Container, Sprite, Texture } from "pixi.js";
import { FIRE_COLOR, ICE_COLOR } from "../constants";

// ---------- fast zero-regex CSS color -> 24-bit hex int ----------
const colorIntCache = new Map<string, number>();

export function parseColorInt(color: string): number {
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

export const FIRE_INT = parseColorInt(FIRE_COLOR);
export const ICE_INT = parseColorInt(ICE_COLOR);

export interface ThemeInts {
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

export function resolveColorInt(
  key: 'accent' | 'warning' | 'success' | 'danger' | 'onAccent' | 'white' | 'fire' | 'ice' | 'text',
  CI: ThemeInts,
): number {
  if (key === 'white') return CI.sky;
  if (key === 'fire') return FIRE_INT;
  if (key === 'ice') return ICE_INT;
  return CI[key];
}

// ---------- reusable zero-alloc SpritePool ----------
export class SpritePool {
  readonly container = new Container();
  private pool: Sprite[] = [];
  private cursor = 0;
  private prevCursor = 0;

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
      if (!sp.visible) sp.visible = true;
    } else {
      sp = new Sprite(tex);
      this.pool.push(sp);
      this.container.addChild(sp);
    }
    if (sp.anchor.x !== anchor || sp.anchor.y !== anchor) {
      sp.anchor.set(anchor);
    }
    if (sp.rotation !== 0) sp.rotation = 0;
    this.cursor += 1;
    return sp;
  }

  endFrame(): void {
    for (let i = this.cursor; i < this.prevCursor; i++) {
      this.pool[i].visible = false;
    }
    this.prevCursor = this.cursor;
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

export interface ProceduralTextures {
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

export const BG_CLOUD_W = 256;
export const BG_CLOUD_H = 160;
export const BG_CLOUD_R = 66;
export const BG_CLOUD_CX = 124;
export const BG_CLOUD_CY = 80;

export const FG_CLOUD_W = 256;
export const FG_CLOUD_H = 160;
export const FG_CLOUD_R = 62;
export const FG_CLOUD_CX = 128;
export const FG_CLOUD_CY = 82;

export const CP_CLOUD_W = 192;
export const CP_CLOUD_H = 128;
export const CP_CLOUD_R = 46;
export const CP_CLOUD_CX = 96;
export const CP_CLOUD_CY = 68;

export function createProceduralTextures(): ProceduralTextures {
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

export interface PixiTextEntry {
  texture: Texture;
  w: number;
  h: number;
}
