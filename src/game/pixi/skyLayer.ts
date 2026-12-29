import type { Graphics } from "pixi.js";
import {
  BOOSTED_FIREWORK_SLOTS,
  FESTIVE_FIREWORK_SLOTS,
  FESTIVE_LANTERNS,
  getActiveSceneEffect,
  GRAND_FIREWORK_SHELLS,
  STAR_FIELD,
  type CameraWorldBounds,
  type FestiveFireworkSlot,
} from "../render/shared";
import type { SimulationState } from "../types";
import type { ProceduralTextures, SpritePool, ThemeInts } from "./textures";

export interface PixiSkyDeps {
  tex: ProceduralTextures;
  starPool: SpritePool;
  skyGfx: Graphics;
}

export function createPixiSkyLayer({ tex, starPool, skyGfx }: PixiSkyDeps) {
  const fwPalette = [0, 0, 0];
  const starPalette = [0, 0, 0];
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
    fwPalette[0] = CI.success;
    fwPalette[1] = CI.accent;
    fwPalette[2] = CI.warning;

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
      starPalette[0] = CI.text;
      starPalette[1] = CI.warning;
      starPalette[2] = CI.accent;
      const starMinX = bounds.minX - 24;
      const starMaxX = bounds.maxX + 24;
      const starMinY = bounds.minY - 24;
      const starMaxY = bounds.maxY + 24;

      for (let i = 0; i < STAR_FIELD.length; i++) {
        const st = STAR_FIELD[i];
        const rawX = (st.h1 * spanX - drift * st.parallax) % spanX;
        const x = (rawX < 0 ? rawX + spanX : rawX) + offX;
        if (x < starMinX || x > starMaxX) continue;
        const y = topY + st.h2 * spanY;
        if (y < starMinY || y > starMaxY) continue;
        const horizonFade = Math.max(0, Math.min(1, (H * 0.86 - y) / (H * 0.26)));
        if (horizonFade <= 0.02) continue;

        const twinkle =
          0.55 + 0.45 * (0.5 + 0.5 * Math.sin(S.time * st.twinkleSpeed + st.phase));
        const r = st.baseR * (1 + pulse * (st.isBright ? 0.32 : 0.12));
        const col = starPalette[st.colorIdx];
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

  return { renderSky };
}
