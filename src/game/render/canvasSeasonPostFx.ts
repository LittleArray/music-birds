import type { SimulationState, ThemeColors } from '../types';

export function drawSeasonPostFx(
  g: CanvasRenderingContext2D,
  W: number,
  H: number,
  S: SimulationState,
  C: ThemeColors,
): void {
  const season = C.season;
  if (!season) return;

  const minDim = Math.min(W, H);
  const pulse = S.fx.beatPulse;
  const t = S.time;

  g.save();
  if (season === 'spring') {
    // Soft rose-pink edge bloom
    const vig = g.createRadialGradient(
      W * 0.5,
      H * 0.5,
      minDim * 0.32,
      W * 0.5,
      H * 0.5,
      Math.max(W, H) * 0.72,
    );
    vig.addColorStop(0, 'rgba(249, 168, 212, 0)');
    vig.addColorStop(1, `rgba(249, 168, 212, ${(0.09 + pulse * 0.04).toFixed(3)})`);
    g.fillStyle = vig;
    g.fillRect(0, 0, W, H);

    // Drifting sakura petals
    for (let i = 0; i < 22; i++) {
      const h1 = (i * 0.6180339 + 0.13) % 1;
      const h2 = (i * 0.381966 + 0.27) % 1;
      const spdY = H * (0.045 + (i % 4) * 0.014);
      const spdX = W * (0.032 + (i % 3) * 0.012);
      const rawX = (h1 * (W + 80) - t * spdX + Math.sin(t * 1.4 + i * 2.1) * 26) % (W + 80);
      const x = (rawX < 0 ? rawX + W + 80 : rawX) - 40;
      const y = ((h2 * (H + 60) + t * spdY) % (H + 60)) - 30;
      const rot = t * (1.1 + (i % 3) * 0.45) + i * 1.7;
      const rx = Math.max(3.2, minDim * (0.0065 + (i % 3) * 0.0018));
      const ry = rx * (0.45 + 0.25 * Math.abs(Math.sin(t * 2.5 + i)));
      g.save();
      g.translate(x, y);
      g.rotate(rot);
      g.globalAlpha = 0.48 + (i % 3) * 0.14;
      g.fillStyle = i % 3 === 0 ? '#ffd6e7' : i % 3 === 1 ? C.accent : '#ffffff';
      g.beginPath();
      g.moveTo(rx, 0);
      g.lineTo(0, ry);
      g.lineTo(-rx, 0);
      g.lineTo(0, -ry);
      g.closePath();
      g.fill();
      g.restore();
    }
  } else if (season === 'summer') {
    // Upper-right golden solar glare
    const sunGrad = g.createRadialGradient(W * 0.88, H * 0.08, 0, W * 0.88, H * 0.08, minDim * 0.68);
    sunGrad.addColorStop(0, `rgba(253, 224, 71, ${(0.22 + pulse * 0.05).toFixed(3)})`);
    sunGrad.addColorStop(1, 'rgba(253, 224, 71, 0)');
    g.fillStyle = sunGrad;
    g.fillRect(0, 0, W, H);

    // Diagonal volumetric god-rays
    for (let i = 0; i < 4; i++) {
      const shimmer = 0.55 + 0.45 * Math.sin(t * (0.9 + i * 0.25) + i * 1.9);
      const topX = W * (0.42 + i * 0.17);
      const beamW = W * (0.045 + (i % 2) * 0.028);
      const skew = H * 0.48;
      g.globalAlpha = (0.045 + pulse * 0.02) * shimmer;
      g.fillStyle = '#fffbeb';
      g.beginPath();
      g.moveTo(topX, -10);
      g.lineTo(topX + beamW, -10);
      g.lineTo(topX + beamW - skew, H + 10);
      g.lineTo(topX - skew, H + 10);
      g.closePath();
      g.fill();
    }

    // Floating sunlit motes
    g.fillStyle = '#fef08a';
    for (let i = 0; i < 16; i++) {
      const h1 = (i * 0.754877 + 0.11) % 1;
      const h2 = (i * 0.56984 + 0.23) % 1;
      const rawX = (h1 * W - t * W * 0.018 + Math.sin(t * 0.9 + i * 2.3) * 18) % W;
      const x = rawX < 0 ? rawX + W : rawX;
      const y = h2 * H * 0.85 + Math.cos(t * 1.1 + i * 1.7) * 14;
      const tw = 0.45 + 0.55 * Math.sin(t * 2.8 + i * 3.1);
      const r = Math.max(1.6, minDim * (0.0028 + (i % 3) * 0.001));
      g.globalAlpha = 0.36 * tw;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
  } else if (season === 'autumn') {
    // Warm amber twilight vignette
    const vig = g.createRadialGradient(
      W * 0.5,
      H * 0.5,
      minDim * 0.3,
      W * 0.5,
      H * 0.5,
      Math.max(W, H) * 0.72,
    );
    vig.addColorStop(0, 'rgba(217, 119, 6, 0)');
    vig.addColorStop(1, `rgba(217, 119, 6, ${(0.14 + pulse * 0.04).toFixed(3)})`);
    g.fillStyle = vig;
    g.fillRect(0, 0, W, H);

    // Tumbling maple & ginkgo leaves
    for (let i = 0; i < 20; i++) {
      const h1 = (i * 0.6180339 + 0.19) % 1;
      const h2 = (i * 0.381966 + 0.41) % 1;
      const spdY = H * (0.052 + (i % 4) * 0.016);
      const spdX = W * (0.055 + (i % 3) * 0.018);
      const rawX = (h1 * (W + 90) - t * spdX + Math.sin(t * 1.9 + i * 1.7) * 32) % (W + 90);
      const x = (rawX < 0 ? rawX + W + 90 : rawX) - 45;
      const y = ((h2 * (H + 70) + t * spdY) % (H + 70)) - 35;
      const rot = t * (1.8 + (i % 3) * 0.65) + i * 2.3;
      const rx = Math.max(4, minDim * (0.0082 + (i % 3) * 0.0022));
      const ry = rx * (0.52 + 0.22 * Math.abs(Math.cos(t * 2.8 + i)));
      g.save();
      g.translate(x, y);
      g.rotate(rot);
      g.globalAlpha = 0.56 + (i % 3) * 0.12;
      g.fillStyle = i % 3 === 0 ? C.accent : i % 3 === 1 ? C.warning : C.danger;
      g.beginPath();
      g.moveTo(rx, 0);
      g.lineTo(0, ry);
      g.lineTo(-rx, 0);
      g.lineTo(0, -ry);
      g.closePath();
      g.fill();
      g.restore();
    }
  } else if (season === 'winter') {
    // Frosted-ice cool border vignette
    const vig = g.createRadialGradient(
      W * 0.5,
      H * 0.5,
      minDim * 0.28,
      W * 0.5,
      H * 0.5,
      Math.max(W, H) * 0.72,
    );
    vig.addColorStop(0, 'rgba(96, 165, 250, 0)');
    vig.addColorStop(1, `rgba(96, 165, 250, ${(0.18 + pulse * 0.04).toFixed(3)})`);
    g.fillStyle = vig;
    g.fillRect(0, 0, W, H);

    // Multi-depth snowfall
    g.fillStyle = '#ffffff';
    for (let i = 0; i < 34; i++) {
      const h1 = (i * 0.6180339 + 0.07) % 1;
      const h2 = (i * 0.381966 + 0.19) % 1;
      const depth = i % 3;
      const spdY = H * (0.04 + depth * 0.024);
      const spdX = W * (0.018 + depth * 0.012);
      const rawX =
        (h1 * (W + 60) - t * spdX + Math.sin(t * (1.1 + depth * 0.35) + i * 2.1) * 18) % (W + 60);
      const x = (rawX < 0 ? rawX + W + 60 : rawX) - 30;
      const y = ((h2 * (H + 60) + t * spdY) % (H + 60)) - 30;
      const r = Math.max(1.5, minDim * (0.0024 + depth * 0.0018));
      g.globalAlpha = depth === 2 ? 0.52 : depth === 1 ? 0.72 : 0.45;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
  }
  g.restore();
}
