import type { Container, Graphics } from "pixi.js";
import {
  BIRD_X_W,
  GROUND_H,
  GROUND_TILE_H,
  HIT_WINDOW,
  PIPE_W_H,
  R_H,
  SPEED_H,
} from "../constants";
import { judgmentColor } from "../judgement";
import { findFirstPipeIndex, pathYAt } from "../level";
import { resolveColor, type CameraWorldBounds } from "../render/shared";
import type { SeasonId, SimulationState, ThemeColors } from "../types";
import {
  CP_CLOUD_CX,
  CP_CLOUD_CY,
  CP_CLOUD_H,
  CP_CLOUD_R,
  CP_CLOUD_W,
  FIRE_INT,
  ICE_INT,
  resolveColorInt,
  type PixiTextEntry,
  type ProceduralTextures,
  type SpritePool,
  type ThemeInts,
} from "./textures";

export interface PixiGameplayDeps {
  tex: ProceduralTextures;
  pipesGfx: Graphics;
  groundGfx: Graphics;
  trailGfx: Graphics;
  fxGfx: Graphics;
  chromaRedGfx: Graphics;
  chromaBlueGfx: Graphics;
  birdContainer: Container;
  birdBodyGfx: Graphics;
  birdBellyGfx: Graphics;
  birdEyeWhiteGfx: Graphics;
  birdPupilGfx: Graphics;
  birdBeakGfx: Graphics;
  birdWingGfx: Graphics;
  birdFlashGfx: Graphics;
  orbiterGfx: Graphics;
  pathGfx: Graphics;
  beatRingPool: SpritePool;
  pathEmblemGfx: Graphics;
  floatingTextPool: SpritePool;
  screenClicksGfx: Graphics;
  getPixiTextTexture: (
    text: string,
    fillCss: string,
    strokeCss: string,
    baseFont: number,
  ) => PixiTextEntry | null;
}

export function createPixiGameplayLayer({
  tex,
  pipesGfx,
  groundGfx,
  trailGfx,
  fxGfx,
  chromaRedGfx,
  chromaBlueGfx,
  birdContainer,
  birdBodyGfx,
  birdBellyGfx,
  birdEyeWhiteGfx,
  birdPupilGfx,
  birdBeakGfx,
  birdWingGfx,
  birdFlashGfx,
  orbiterGfx,
  pathGfx,
  beatRingPool,
  pathEmblemGfx,
  floatingTextPool,
  screenClicksGfx,
  getPixiTextTexture,
}: PixiGameplayDeps) {
  // Reusable polygon buffers to eliminate per-particle / per-frame array allocations
  const polyBuf8 = [0, 0, 0, 0, 0, 0, 0, 0];
  const triBuf6 = [0, 0, 0, 0, 0, 0];
  const wingPts20 = new Array<number>(20).fill(0);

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
    const minVisibleT = S.song + (minRightX - pw / 2 - over - birdXPx) / speedPx;
    const firstPipe = findFirstPipeIndex(lv.pipes, minVisibleT);

    // Collect visible pipe range once, then batch identical fills into single GPU passes
    let visStart = -1;
    let visEnd = -1;
    for (let i = firstPipe; i < lv.pipes.length; i++) {
      const pipe = lv.pipes[i];
      const cx = birdXPx + speedPx * (pipe.t - S.song);
      const x = cx - pw / 2;
      if (x > maxX) break;
      if (x + pw + over < minRightX) continue;
      if (visStart === -1) visStart = i;
      visEnd = i;
    }
    if (visStart === -1) return;

    // Pass 1: All pipe bodies + caps in one fill
    for (let i = visStart; i <= visEnd; i++) {
      const pipe = lv.pipes[i];
      const x = birdXPx + speedPx * (pipe.t - S.song) - pw / 2;
      const top = (pipe.gapTop - S.camY) * H;
      const bottom = (pipe.gapBottom - S.camY) * H;
      const topH = Math.max(0, top + topBleed);
      const botH = Math.max(0, H - gh - bottom);
      pipesGfx
        .rect(x, -topBleed, pw, topH)
        .rect(x, bottom, pw, botH)
        .roundRect(x - over, top - capH, pw + over * 2, capH, capH * 0.35)
        .roundRect(x - over, bottom, pw + over * 2, capH, capH * 0.35);
    }
    pipesGfx.fill({ color: CI.success });

    // Pass 2: Static specular highlights (non-flashing pipes batched together)
    let hasStaticHighlight = false;
    for (let i = visStart; i <= visEnd; i++) {
      const pipe = lv.pipes[i];
      const flash = pipe.clearFlash || 0;
      if (flash > 0.01) continue;
      const x = birdXPx + speedPx * (pipe.t - S.song) - pw / 2;
      const top = (pipe.gapTop - S.camY) * H;
      const bottom = (pipe.gapBottom - S.camY) * H;
      const topH = Math.max(0, top + topBleed);
      const botH = Math.max(0, H - gh - bottom);
      pipesGfx
        .rect(x + pw * 0.14, -topBleed, pw * 0.12, topH)
        .rect(x + pw * 0.14, bottom, pw * 0.12, botH)
        .rect(x - over + pw * 0.14, top - capH, pw * 0.12, capH)
        .rect(x - over + pw * 0.14, bottom, pw * 0.12, capH);
      hasStaticHighlight = true;
    }
    if (hasStaticHighlight) {
      pipesGfx.fill({ color: CI.onAccent, alpha: 0.22 });
    }

    // Pass 3: Flashing pipes (typically 0-1 pipe at a time)
    for (let i = visStart; i <= visEnd; i++) {
      const pipe = lv.pipes[i];
      const flash = pipe.clearFlash || 0;
      if (flash <= 0.01) continue;
      const x = birdXPx + speedPx * (pipe.t - S.song) - pw / 2;
      const top = (pipe.gapTop - S.camY) * H;
      const bottom = (pipe.gapBottom - S.camY) * H;
      const topH = Math.max(0, top + topBleed);
      const botH = Math.max(0, H - gh - bottom);
      pipesGfx
        .rect(x + pw * 0.14, -topBleed, pw * 0.12, topH)
        .rect(x + pw * 0.14, bottom, pw * 0.12, botH)
        .fill({ color: CI.onAccent, alpha: 0.22 + flash * 0.35 });
      pipesGfx
        .rect(x - over + pw * 0.14, top - capH, pw * 0.12, capH)
        .rect(x - over + pw * 0.14, bottom, pw * 0.12, capH)
        .fill({ color: CI.onAccent, alpha: 0.22 + flash * 0.4 });
      pipesGfx
        .roundRect(x - over, top - capH, pw + over * 2, capH, capH * 0.35)
        .roundRect(x - over, bottom, pw + over * 2, capH, capH * 0.35)
        .fill({ color: CI.warning, alpha: flash * 0.45 });
    }
  }

  function renderGround(
    H: number,
    S: SimulationState,
    CI: ThemeInts,
    bounds: CameraWorldBounds,
    season?: SeasonId,
  ): void {
    groundGfx.clear();
    const gh = H * GROUND_H;
    const groundTop = H - gh;
    const groundW = bounds.maxX - bounds.minX;
    const groundFillH = Math.max(gh, bounds.maxY - groundTop);
    const lipH = Math.max(3, H * 0.009);

    groundGfx.rect(bounds.minX, groundTop, groundW, groundFillH).fill({ color: CI.border, alpha: 0.85 });
    groundGfx.rect(bounds.minX, groundTop, groundW, lipH).fill({ color: CI.success });

    const step = H * GROUND_TILE_H;
    const off = S.ground % step;
    const startX = Math.floor((bounds.minX - gh - step) / step) * step;
    for (let x = startX; x < bounds.maxX + gh + step; x += step) {
      groundGfx.moveTo(x - off, groundTop + 5).lineTo(x - off + gh * 0.75, H);
    }
    groundGfx.stroke({ width: Math.max(1, H * 0.0035), color: CI.text, alpha: 0.12 });

    if (!season) return;

    const firstTile = Math.floor((bounds.minX + S.ground) / step) - 1;
    const lastTile = Math.ceil((bounds.maxX + S.ground) / step) + 1;

    if (season === 'spring') {
      // Fresh sunlit sprout band + world-locked spring wildflowers along the turf edge
      groundGfx
        .rect(bounds.minX, groundTop, groundW, Math.max(1.5, lipH * 0.42))
        .fill({ color: 0xa7f3a0, alpha: 0.55 });
      const flowerR = Math.max(2, H * 0.0046);
      for (let ti = firstTile; ti <= lastTile; ti++) {
        const tileX = ti * step - S.ground;
        const hash = Math.abs(Math.sin(ti * 73.13 + 11.7));
        const fx = tileX + (hash * 0.7 + 0.15) * step;
        const fy = groundTop - flowerR * 0.55;
        const mod = ((ti % 3) + 3) % 3;
        const col = mod === 0 ? CI.accent : mod === 1 ? CI.warning : 0xffffff;
        groundGfx.circle(fx, fy, flowerR).fill({ color: col, alpha: 0.92 });
        groundGfx.circle(fx, fy, flowerR * 0.42).fill({ color: CI.warning, alpha: 0.9 });
      }
    } else if (season === 'summer') {
      // Bright sun-drenched golden-emerald highlight along top edge + warm turf sheen
      groundGfx
        .rect(bounds.minX, groundTop, groundW, Math.max(2, lipH * 0.55))
        .fill({ color: 0xfef08a, alpha: 0.45 });
      groundGfx
        .rect(bounds.minX, groundTop + lipH, groundW, Math.max(2, gh * 0.22))
        .fill({ color: CI.success, alpha: 0.18 });
    } else if (season === 'autumn') {
      // Warm amber leaf-litter band + world-locked fallen maple & ginkgo leaves
      groundGfx
        .rect(bounds.minX, groundTop, groundW, Math.max(2, lipH * 0.5))
        .fill({ color: CI.warning, alpha: 0.45 });
      const lr = Math.max(2.6, H * 0.0062);
      for (let ti = firstTile; ti <= lastTile; ti++) {
        const tileX = ti * step - S.ground;
        const lx = tileX + (Math.abs(Math.sin(ti * 91.7)) * 0.72 + 0.14) * step;
        const ly = groundTop + lipH * 0.7 + Math.abs(Math.sin(ti * 41.3)) * gh * 0.32;
        const mod = ((ti % 3) + 3) % 3;
        const col = mod === 0 ? CI.accent : mod === 1 ? CI.warning : CI.danger;
        polyBuf8[0] = lx;
        polyBuf8[1] = ly - lr * 0.55;
        polyBuf8[2] = lx + lr;
        polyBuf8[3] = ly;
        polyBuf8[4] = lx;
        polyBuf8[5] = ly + lr * 0.55;
        polyBuf8[6] = lx - lr;
        polyBuf8[7] = ly;
        groundGfx.poly(polyBuf8).fill({ color: col, alpha: 0.85 });
      }
    } else if (season === 'winter') {
      // Thick scalloped snowdrift crust + world-locked icicles + twinkling frost glints
      const snowH = Math.max(4, lipH * 1.35);
      groundGfx.rect(bounds.minX, groundTop - 1, groundW, snowH).fill({ color: 0xffffff, alpha: 0.94 });
      const driftR = Math.max(5, step * 0.24);
      for (let ti = firstTile; ti <= lastTile; ti++) {
        const tileX = ti * step - S.ground;
        const sx = tileX + step * 0.35;
        groundGfx
          .ellipse(sx, groundTop + snowH * 0.55, driftR, snowH * 0.65)
          .fill({ color: 0xffffff, alpha: 0.92 });
        if ((((ti % 2) + 2) % 2) === 0) {
          const icX = tileX + step * 0.74;
          const icLen = Math.max(4, gh * (0.28 + Math.abs(Math.sin(ti * 37.9)) * 0.24));
          triBuf6[0] = icX - 2.6;
          triBuf6[1] = groundTop + snowH - 1;
          triBuf6[2] = icX + 2.6;
          triBuf6[3] = groundTop + snowH - 1;
          triBuf6[4] = icX;
          triBuf6[5] = groundTop + snowH + icLen;
          groundGfx.poly(triBuf6).fill({ color: 0xdbeafe, alpha: 0.82 });
        }
        const glint = 0.35 + 0.65 * Math.max(0, Math.sin(S.time * 4.2 + ti * 2.7));
        if (glint > 0.72) {
          const gx = tileX + step * 0.52;
          groundGfx.circle(gx, groundTop + snowH * 0.3, 1.8).fill({ color: CI.warning, alpha: glint * 0.75 });
        }
      }
    }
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
        // Rotated diamond-feather polygon (zero-alloc reusable buffer)
        polyBuf8[0] = p.x + c * rx;
        polyBuf8[1] = p.y + s * rx;
        polyBuf8[2] = p.x - s * ry;
        polyBuf8[3] = p.y + c * ry;
        polyBuf8[4] = p.x - c * rx;
        polyBuf8[5] = p.y - s * rx;
        polyBuf8[6] = p.x + s * ry;
        polyBuf8[7] = p.y - c * ry;
        fxGfx.poly(polyBuf8).fill({ color: col, alpha });
      } else if (p.kind === 'confetti') {
        const hw = p.size * 0.6;
        const hh = p.size * 0.35 * Math.abs(Math.cos(p.rot * 2.2)) + 0.5;
        const c = Math.cos(p.rot);
        const s = Math.sin(p.rot);
        polyBuf8[0] = p.x + c * -hw - s * -hh;
        polyBuf8[1] = p.y + s * -hw + c * -hh;
        polyBuf8[2] = p.x + c * hw - s * -hh;
        polyBuf8[3] = p.y + s * hw + c * -hh;
        polyBuf8[4] = p.x + c * hw - s * hh;
        polyBuf8[5] = p.y + s * hw + c * hh;
        polyBuf8[6] = p.x + c * -hw - s * hh;
        polyBuf8[7] = p.y + s * -hw + c * hh;
        fxGfx.poly(polyBuf8).fill({ color: col, alpha });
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
    triBuf6[0] = tx(-drawR * 0.9, 0);
    triBuf6[1] = ty(-drawR * 0.9, 0);
    triBuf6[2] = tx(-drawR * 1.55, -drawR * 0.38);
    triBuf6[3] = ty(-drawR * 1.55, -drawR * 0.38);
    triBuf6[4] = tx(-drawR * 1.45, drawR * 0.34);
    triBuf6[5] = ty(-drawR * 1.45, drawR * 0.34);
    orbiterGfx.poly(triBuf6).fill({ color: orbColor });
    orbiterGfx.ellipse(ox, oy, drawR * 1.12, drawR * 0.92).fill({ color: orbColor });

    // Flapping mini wing (rotated oval approximation, zero-alloc buffer)
    const wCx = -drawR * 0.14;
    const wCy = drawR * 0.05;
    const wa = wingFlap - 0.3;
    const cw = Math.cos(wa);
    const sw = Math.sin(wa);
    const wrx = drawR * 0.62;
    const wry = drawR * 0.32;
    for (let k = 0; k < 10; k++) {
      const th = (k / 10) * Math.PI * 2;
      const wx = Math.cos(th) * wrx;
      const wy = Math.sin(th) * wry;
      const lx = wCx + wx * cw - wy * sw;
      const ly = wCy + wx * sw + wy * cw;
      wingPts20[k * 2] = tx(lx, ly);
      wingPts20[k * 2 + 1] = ty(lx, ly);
    }
    orbiterGfx.poly(wingPts20).fill({ color: 0xffffff, alpha: 0.88 });

    orbiterGfx
      .circle(tx(drawR * 0.44, -drawR * 0.28), ty(drawR * 0.44, -drawR * 0.28), drawR * 0.28)
      .fill({ color: 0xffffff });
    orbiterGfx
      .circle(tx(drawR * 0.51, -drawR * 0.28), ty(drawR * 0.51, -drawR * 0.28), drawR * 0.13)
      .fill({ color: CI.text });
    triBuf6[0] = tx(drawR * 0.92, -drawR * 0.08);
    triBuf6[1] = ty(drawR * 0.92, -drawR * 0.08);
    triBuf6[2] = tx(drawR * 1.45, drawR * 0.08);
    triBuf6[3] = ty(drawR * 1.45, drawR * 0.08);
    triBuf6[4] = tx(drawR * 0.9, drawR * 0.24);
    triBuf6[5] = ty(drawR * 0.9, drawR * 0.24);
    orbiterGfx.poly(triBuf6).fill({ color: CI.warning });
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

  return {
    renderPipes,
    renderGround,
    renderTrail,
    renderWorldFx,
    renderBird,
    renderOrbiter,
    renderPathGuide,
    renderFloatingTexts,
    renderScreenClicks,
  };
}
