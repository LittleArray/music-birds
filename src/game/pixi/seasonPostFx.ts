import { Container, Graphics, Sprite, Texture } from 'pixi.js';
import type { SeasonId, SimulationState } from '../types';
import type { ProceduralTextures, ThemeInts } from './textures';

export function createPixiSeasonPostFx(tex: ProceduralTextures) {
  const container = new Container();
  const seasonVignette = new Sprite(tex.vignette);
  const seasonGlow = new Sprite(tex.softGlow);
  seasonGlow.anchor.set(0.5);
  const gfx = new Graphics();
  container.addChild(seasonVignette, seasonGlow, gfx);

  const quadBuf = [0, 0, 0, 0, 0, 0, 0, 0];

  function renderSeasonPostFx(
    W: number,
    H: number,
    S: SimulationState,
    CI: ThemeInts,
    season?: SeasonId,
  ): void {
    gfx.clear();
    if (!season) {
      seasonVignette.visible = false;
      seasonGlow.visible = false;
      return;
    }

    const minDim = Math.min(W, H);
    const pulse = S.fx.beatPulse;
    const t = S.time;

    if (season === 'spring') {
      // Soft pastel rose-pink atmospheric bloom & gentle edge glow
      seasonVignette.visible = true;
      seasonVignette.position.set(-2, -2);
      seasonVignette.width = W + 4;
      seasonVignette.height = H + 4;
      seasonVignette.tint = 0xf9a8d4;
      seasonVignette.alpha = 0.08 + pulse * 0.04;

      seasonGlow.visible = true;
      seasonGlow.position.set(W * 0.78, H * 0.14);
      const gr = minDim * (0.52 + pulse * 0.06);
      seasonGlow.width = gr * 2;
      seasonGlow.height = gr * 2;
      seasonGlow.tint = 0xfde68a;
      seasonGlow.alpha = 0.12;

      // Drifting sakura petals
      const count = 22;
      for (let i = 0; i < count; i++) {
        const h1 = (i * 0.6180339 + 0.13) % 1;
        const h2 = (i * 0.381966 + 0.27) % 1;
        const spdY = H * (0.045 + (i % 4) * 0.014);
        const spdX = W * (0.032 + (i % 3) * 0.012);
        const rawX = (h1 * (W + 80) - t * spdX + Math.sin(t * 1.4 + i * 2.1) * 26) % (W + 80);
        const x = (rawX < 0 ? rawX + W + 80 : rawX) - 40;
        const y = ((h2 * (H + 60) + t * spdY) % (H + 60)) - 30;
        const rot = t * (1.1 + (i % 3) * 0.45) + i * 1.7;
        const c = Math.cos(rot);
        const s = Math.sin(rot);
        const rx = Math.max(3.2, minDim * (0.0065 + (i % 3) * 0.0018));
        const ry = rx * (0.45 + 0.25 * Math.abs(Math.sin(t * 2.5 + i)));
        quadBuf[0] = x + c * rx;
        quadBuf[1] = y + s * rx;
        quadBuf[2] = x - s * ry;
        quadBuf[3] = y + c * ry;
        quadBuf[4] = x - c * rx;
        quadBuf[5] = y - s * rx;
        quadBuf[6] = x + s * ry;
        quadBuf[7] = y - c * ry;
        const col = i % 3 === 0 ? 0xffd6e7 : i % 3 === 1 ? CI.accent : 0xffffff;
        gfx.poly(quadBuf).fill({ color: col, alpha: 0.48 + (i % 3) * 0.14 });
      }
    } else if (season === 'summer') {
      // Golden solar glare from upper-right + diagonal volumetric god-rays + sunlit motes
      seasonVignette.visible = true;
      seasonVignette.position.set(-2, -2);
      seasonVignette.width = W + 4;
      seasonVignette.height = H + 4;
      seasonVignette.tint = 0xfef08a;
      seasonVignette.alpha = 0.06 + pulse * 0.03;

      seasonGlow.visible = true;
      seasonGlow.position.set(W * 0.88, H * 0.08);
      const gr = minDim * (0.68 + pulse * 0.08);
      seasonGlow.width = gr * 2;
      seasonGlow.height = gr * 2;
      seasonGlow.tint = 0xfde047;
      seasonGlow.alpha = 0.2 + pulse * 0.05;

      // 4 diagonal volumetric sunbeams
      for (let i = 0; i < 4; i++) {
        const shimmer = 0.55 + 0.45 * Math.sin(t * (0.9 + i * 0.25) + i * 1.9);
        const topX = W * (0.42 + i * 0.17);
        const beamW = W * (0.045 + (i % 2) * 0.028);
        const skew = H * 0.48;
        quadBuf[0] = topX;
        quadBuf[1] = -10;
        quadBuf[2] = topX + beamW;
        quadBuf[3] = -10;
        quadBuf[4] = topX + beamW - skew;
        quadBuf[5] = H + 10;
        quadBuf[6] = topX - skew;
        quadBuf[7] = H + 10;
        gfx.poly(quadBuf).fill({ color: 0xfffbeb, alpha: (0.045 + pulse * 0.02) * shimmer });
      }

      // Floating sunlit dust/pollen motes
      for (let i = 0; i < 16; i++) {
        const h1 = (i * 0.754877 + 0.11) % 1;
        const h2 = (i * 0.56984 + 0.23) % 1;
        const rawX = (h1 * W - t * W * 0.018 + Math.sin(t * 0.9 + i * 2.3) * 18) % W;
        const x = rawX < 0 ? rawX + W : rawX;
        const y = h2 * H * 0.85 + Math.cos(t * 1.1 + i * 1.7) * 14;
        const tw = 0.45 + 0.55 * Math.sin(t * 2.8 + i * 3.1);
        const r = Math.max(1.6, minDim * (0.0028 + (i % 3) * 0.001));
        gfx.circle(x, y, r).fill({ color: 0xfef08a, alpha: 0.36 * tw });
      }
    } else if (season === 'autumn') {
      // Warm amber-sepia twilight edge vignette + golden-hour horizon glow
      seasonVignette.visible = true;
      seasonVignette.position.set(-2, -2);
      seasonVignette.width = W + 4;
      seasonVignette.height = H + 4;
      seasonVignette.tint = 0xd97706;
      seasonVignette.alpha = 0.13 + pulse * 0.04;

      seasonGlow.visible = true;
      seasonGlow.position.set(W * 0.22, H * 0.18);
      const gr = minDim * (0.62 + pulse * 0.05);
      seasonGlow.width = gr * 2;
      seasonGlow.height = gr * 2;
      seasonGlow.tint = 0xf59e0b;
      seasonGlow.alpha = 0.14;

      // Tumbling maple & ginkgo leaves
      const count = 20;
      for (let i = 0; i < count; i++) {
        const h1 = (i * 0.6180339 + 0.19) % 1;
        const h2 = (i * 0.381966 + 0.41) % 1;
        const spdY = H * (0.052 + (i % 4) * 0.016);
        const spdX = W * (0.055 + (i % 3) * 0.018);
        const rawX = (h1 * (W + 90) - t * spdX + Math.sin(t * 1.9 + i * 1.7) * 32) % (W + 90);
        const x = (rawX < 0 ? rawX + W + 90 : rawX) - 45;
        const y = ((h2 * (H + 70) + t * spdY) % (H + 70)) - 35;
        const rot = t * (1.8 + (i % 3) * 0.65) + i * 2.3;
        const c = Math.cos(rot);
        const s = Math.sin(rot);
        const rx = Math.max(4, minDim * (0.0082 + (i % 3) * 0.0022));
        const ry = rx * (0.52 + 0.22 * Math.abs(Math.cos(t * 2.8 + i)));
        quadBuf[0] = x + c * rx;
        quadBuf[1] = y + s * rx;
        quadBuf[2] = x - s * ry;
        quadBuf[3] = y + c * ry;
        quadBuf[4] = x - c * rx;
        quadBuf[5] = y - s * rx;
        quadBuf[6] = x + s * ry;
        quadBuf[7] = y - c * ry;
        const col = i % 3 === 0 ? CI.accent : i % 3 === 1 ? CI.warning : CI.danger;
        gfx.poly(quadBuf).fill({ color: col, alpha: 0.56 + (i % 3) * 0.12 });
      }
    } else if (season === 'winter') {
      // Frosted-ice cool border vignette + soft glacial moon/sky sheen
      seasonVignette.visible = true;
      seasonVignette.position.set(-2, -2);
      seasonVignette.width = W + 4;
      seasonVignette.height = H + 4;
      seasonVignette.tint = 0x60a5fa;
      seasonVignette.alpha = 0.16 + pulse * 0.04;

      seasonGlow.visible = true;
      seasonGlow.position.set(W * 0.5, H * 0.06);
      const gr = minDim * 0.72;
      seasonGlow.width = gr * 2;
      seasonGlow.height = gr * 2;
      seasonGlow.tint = 0xe0f2fe;
      seasonGlow.alpha = 0.18;

      // Multi-depth drifting snowfall (bokeh + crisp flakes)
      const count = 34;
      for (let i = 0; i < count; i++) {
        const h1 = (i * 0.6180339 + 0.07) % 1;
        const h2 = (i * 0.381966 + 0.19) % 1;
        const depth = i % 3; // 0: far, 1: mid, 2: near bokeh
        const spdY = H * (0.04 + depth * 0.024);
        const spdX = W * (0.018 + depth * 0.012);
        const rawX = (h1 * (W + 60) - t * spdX + Math.sin(t * (1.1 + depth * 0.35) + i * 2.1) * 18) % (W + 60);
        const x = (rawX < 0 ? rawX + W + 60 : rawX) - 30;
        const y = ((h2 * (H + 60) + t * spdY) % (H + 60)) - 30;
        const r = Math.max(1.5, minDim * (0.0024 + depth * 0.0018));
        const alpha = depth === 2 ? 0.52 : depth === 1 ? 0.72 : 0.45;
        gfx.circle(x, y, r).fill({ color: 0xffffff, alpha });
      }
    }
  }

  // Keep Texture import used cleanly if needed in future
  void Texture;

  return { container, renderSeasonPostFx };
}
