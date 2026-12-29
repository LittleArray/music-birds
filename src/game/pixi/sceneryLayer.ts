import type { Graphics } from "pixi.js";
import { GROUND_H } from "../constants";
import type { CameraWorldBounds } from "../render/shared";
import type { SeasonId, SimulationState } from "../types";
import { renderSeasonVignette } from "./seasonVignettes";
import {
  BG_CLOUD_CX,
  BG_CLOUD_CY,
  BG_CLOUD_H,
  BG_CLOUD_R,
  BG_CLOUD_W,
  FG_CLOUD_CX,
  FG_CLOUD_CY,
  FG_CLOUD_H,
  FG_CLOUD_R,
  FG_CLOUD_W,
  type ProceduralTextures,
  type SpritePool,
  type ThemeInts,
} from "./textures";

export interface PixiSceneryDeps {
  tex: ProceduralTextures;
  speedLinesGfx: Graphics;
  cloudPool: SpritePool;
  hillsGfx: Graphics;
  plainsGlowPool: SpritePool;
  plainsGfx: Graphics;
  fgCloudPool: SpritePool;
  fgCloudGfx: Graphics;
}

export function createPixiSceneryLayer({
  tex,
  speedLinesGfx,
  cloudPool,
  hillsGfx,
  plainsGlowPool,
  plainsGfx,
  fgCloudPool,
  fgCloudGfx,
}: PixiSceneryDeps) {
  function addGlowSprite(
    pool: SpritePool,
    x: number,
    y: number,
    radius: number,
    tint: number,
    alpha: number,
  ): void {
    if (alpha <= 0.004 || radius <= 0.5) return;
    const sp = pool.acquire(tex.softGlow);
    sp.anchor.set(0.5);
    sp.position.set(x, y);
    const s = (radius * 2) / 128;
    sp.scale.set(s);
    sp.tint = tint;
    sp.alpha = alpha;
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
    season?: SeasonId,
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
      } else if (season && h >= 0.72 && h < 0.9) {
        // Seasonal character vignettes (18% probability: kite / parasol+butterfly / leaf-raking / snowman)
        renderSeasonVignette(plainsGfx, x, baseY, H, S, CI, plainVis, season, idx + h2);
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

  return {
    renderSpeedLines,
    renderClouds,
    renderHills,
    renderPlainsScenery,
    renderForegroundClouds,
  };
}
