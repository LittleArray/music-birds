import type { SeasonId, SimulationState, ThemeColors } from '../types';

/**
 * Seasonal plains character vignettes (18% spawn slot matching nighttime stargazers):
 * - spring: flying a kite in the breeze
 * - summer: summer parasol + catching a fluttering butterfly
 * - autumn: raking & tossing a mound of maple leaves
 * - winter: building a cute snowman with scarf & carrot nose
 */
export function drawSeasonVignette(
  g: CanvasRenderingContext2D,
  x: number,
  baseY: number,
  H: number,
  S: SimulationState,
  C: ThemeColors,
  alpha: number,
  season: SeasonId,
  seed: number,
): void {
  const pH = H * 0.038;
  const headR = pH * 0.21;
  const limbW = Math.max(1.4, pH * 0.13);
  const bodyW = Math.max(2.1, pH * 0.24);
  const bob = Math.sin(S.time * 2.4 + seed * 3.1) * pH * 0.04;
  const personCol = '#f6cf86';
  const propCol = '#d6b48a';

  g.save();
  g.lineCap = 'round';
  g.lineJoin = 'round';

  if (season === 'spring') {
    const px = x - pH * 0.42;
    const hipY = baseY - pH * 0.34;
    const shY = hipY - pH * 0.44 + bob * 0.5;
    const handX = px + pH * 0.44;
    const handY = shY - pH * 0.28 + bob;

    g.globalAlpha = alpha * 0.94;
    g.strokeStyle = personCol;
    g.lineWidth = limbW;
    g.beginPath();
    g.moveTo(px, hipY);
    g.lineTo(px - pH * 0.22, baseY);
    g.moveTo(px, hipY);
    g.lineTo(px + pH * 0.22, baseY);
    g.moveTo(px, shY + pH * 0.06);
    g.lineTo(handX, handY);
    g.moveTo(px, shY + pH * 0.08);
    g.lineTo(px - pH * 0.24, shY + pH * 0.26);
    g.stroke();

    g.globalAlpha = alpha * 0.95;
    g.strokeStyle = C.accent;
    g.lineWidth = bodyW;
    g.beginPath();
    g.moveTo(px, hipY);
    g.lineTo(px + pH * 0.04, shY);
    g.stroke();

    g.globalAlpha = alpha * 0.98;
    g.fillStyle = personCol;
    g.beginPath();
    g.arc(px + pH * 0.06, shY - headR * 1.15, headR, 0, Math.PI * 2);
    g.fill();

    const kiteSwayX = Math.sin(S.time * 2.1 + seed * 4.3) * pH * 0.18;
    const kiteSwayY = Math.cos(S.time * 2.7 + seed * 2.9) * pH * 0.14;
    const kx = x + pH * 0.88 + kiteSwayX;
    const ky = baseY - pH * 1.78 + kiteSwayY;
    const kr = pH * 0.34;

    g.globalAlpha = alpha * 0.65;
    g.strokeStyle = propCol;
    g.lineWidth = Math.max(0.9, pH * 0.045);
    g.beginPath();
    g.moveTo(handX, handY);
    g.quadraticCurveTo((handX + kx) * 0.5 + pH * 0.12, (handY + ky) * 0.5 + pH * 0.22, kx, ky);
    g.stroke();

    g.globalAlpha = alpha * 0.92;
    g.fillStyle = C.accent;
    g.beginPath();
    g.moveTo(kx, ky - kr * 1.15);
    g.lineTo(kx + kr * 0.78, ky);
    g.lineTo(kx, ky + kr * 1.15);
    g.lineTo(kx - kr * 0.78, ky);
    g.closePath();
    g.fill();

    g.fillStyle = C.warning;
    g.beginPath();
    g.moveTo(kx, ky - kr * 0.55);
    g.lineTo(kx + kr * 0.38, ky);
    g.lineTo(kx, ky + kr * 0.55);
    g.lineTo(kx - kr * 0.38, ky);
    g.closePath();
    g.fill();

    const tailWave = Math.sin(S.time * 6.5 + seed * 5.1) * pH * 0.12;
    g.globalAlpha = alpha * 0.82;
    g.strokeStyle = C.warning;
    g.lineWidth = Math.max(1.1, pH * 0.06);
    g.beginPath();
    g.moveTo(kx, ky + kr * 1.15);
    g.quadraticCurveTo(kx - pH * 0.18 + tailWave, ky + kr * 1.7, kx - pH * 0.36 - tailWave, ky + kr * 2.2);
    g.stroke();
  } else if (season === 'summer') {
    const umbX = x - pH * 0.46;
    const umbTopY = baseY - pH * 1.18;
    const umbR = pH * 0.62;

    g.globalAlpha = alpha * 0.85;
    g.strokeStyle = propCol;
    g.lineWidth = Math.max(1.4, limbW * 0.85);
    g.beginPath();
    g.moveTo(umbX, baseY);
    g.lineTo(umbX - pH * 0.08, umbTopY);
    g.stroke();

    g.globalAlpha = alpha * 0.88;
    g.fillStyle = C.accent;
    g.beginPath();
    g.moveTo(umbX - pH * 0.08 - umbR, umbTopY + pH * 0.24);
    g.lineTo(umbX - pH * 0.08, umbTopY - pH * 0.12);
    g.lineTo(umbX - pH * 0.08 + umbR, umbTopY + pH * 0.24);
    g.closePath();
    g.fill();

    g.fillStyle = C.warning;
    g.beginPath();
    g.moveTo(umbX - pH * 0.08 - umbR * 0.42, umbTopY + pH * 0.24);
    g.lineTo(umbX - pH * 0.08, umbTopY - pH * 0.12);
    g.lineTo(umbX - pH * 0.08 + umbR * 0.42, umbTopY + pH * 0.24);
    g.closePath();
    g.fill();

    const px = x + pH * 0.32;
    const hipY = baseY - pH * 0.34;
    const shY = hipY - pH * 0.42 + bob * 0.6;
    const armSwing = Math.sin(S.time * 3.8 + seed * 2.5) * pH * 0.14;
    const netX = px + pH * 0.56;
    const netY = shY - pH * 0.34 + armSwing;

    g.globalAlpha = alpha * 0.94;
    g.strokeStyle = personCol;
    g.lineWidth = limbW;
    g.beginPath();
    g.moveTo(px, hipY);
    g.lineTo(px - pH * 0.18, baseY);
    g.moveTo(px, hipY);
    g.lineTo(px + pH * 0.22, baseY);
    g.moveTo(px, shY + pH * 0.06);
    g.lineTo(px + pH * 0.3, shY - pH * 0.14 + armSwing * 0.4);
    g.stroke();

    g.globalAlpha = alpha * 0.94;
    g.strokeStyle = C.accent;
    g.lineWidth = bodyW;
    g.beginPath();
    g.moveTo(px, hipY);
    g.lineTo(px + pH * 0.05, shY);
    g.stroke();

    g.globalAlpha = alpha * 0.98;
    g.fillStyle = personCol;
    g.beginPath();
    g.arc(px + pH * 0.06, shY - headR * 1.15, headR, 0, Math.PI * 2);
    g.fill();

    g.globalAlpha = alpha * 0.88;
    g.strokeStyle = propCol;
    g.lineWidth = Math.max(1.1, pH * 0.055);
    g.beginPath();
    g.moveTo(px + pH * 0.3, shY - pH * 0.14 + armSwing * 0.4);
    g.lineTo(netX, netY);
    g.stroke();

    g.globalAlpha = alpha * 0.85;
    g.strokeStyle = '#ffffff';
    g.lineWidth = Math.max(1.1, pH * 0.05);
    g.beginPath();
    g.arc(netX + pH * 0.1, netY - pH * 0.06, pH * 0.15, 0, Math.PI * 2);
    g.stroke();

    const bx = netX + pH * 0.38 + Math.sin(S.time * 4.5 + seed) * pH * 0.14;
    const by = netY - pH * 0.26 + Math.cos(S.time * 6.2 + seed) * pH * 0.12;
    const wing = Math.abs(Math.sin(S.time * 16 + seed)) * pH * 0.12 + pH * 0.04;
    g.globalAlpha = alpha * 0.95;
    g.fillStyle = C.warning;
    g.beginPath();
    g.arc(bx - wing * 0.6, by, wing * 0.7, 0, Math.PI * 2);
    g.arc(bx + wing * 0.6, by, wing * 0.7, 0, Math.PI * 2);
    g.fill();
  } else if (season === 'autumn') {
    const pileX = x + pH * 0.38;
    g.globalAlpha = alpha * 0.85;
    g.fillStyle = C.warning;
    g.beginPath();
    g.ellipse(pileX, baseY - pH * 0.08, pH * 0.56, pH * 0.24, 0, 0, Math.PI * 2);
    g.fill();

    g.globalAlpha = alpha * 0.88;
    g.fillStyle = C.accent;
    g.beginPath();
    g.ellipse(pileX - pH * 0.08, baseY - pH * 0.12, pH * 0.38, pH * 0.18, 0, 0, Math.PI * 2);
    g.fill();

    const px = x - pH * 0.36;
    const hipY = baseY - pH * 0.34;
    const shY = hipY - pH * 0.42 + bob * 0.5;
    const rakePull = Math.sin(S.time * 2.8 + seed * 3.3) * pH * 0.14;

    g.globalAlpha = alpha * 0.94;
    g.strokeStyle = personCol;
    g.lineWidth = limbW;
    g.beginPath();
    g.moveTo(px, hipY);
    g.lineTo(px - pH * 0.18, baseY);
    g.moveTo(px, hipY);
    g.lineTo(px + pH * 0.2, baseY);
    g.moveTo(px, shY + pH * 0.08);
    g.lineTo(px + pH * 0.32 + rakePull * 0.4, shY + pH * 0.18);
    g.stroke();

    g.globalAlpha = alpha * 0.94;
    g.strokeStyle = C.accent;
    g.lineWidth = bodyW;
    g.beginPath();
    g.moveTo(px, hipY);
    g.lineTo(px + pH * 0.06, shY);
    g.stroke();

    g.globalAlpha = alpha * 0.98;
    g.fillStyle = personCol;
    g.beginPath();
    g.arc(px + pH * 0.08, shY - headR * 1.15, headR, 0, Math.PI * 2);
    g.fill();

    const rakeEndX = pileX - pH * 0.12 + rakePull;
    g.globalAlpha = alpha * 0.88;
    g.strokeStyle = propCol;
    g.lineWidth = Math.max(1.2, pH * 0.06);
    g.beginPath();
    g.moveTo(px + pH * 0.14 + rakePull * 0.3, shY + pH * 0.06);
    g.lineTo(rakeEndX, baseY - pH * 0.06);
    g.stroke();

    for (let k = 0; k < 3; k++) {
      const ph = (S.time * 0.75 + k * 0.33 + seed) % 1;
      const lx = pileX + (k - 1) * pH * 0.24 + Math.sin(ph * Math.PI * 2 + k) * pH * 0.14;
      const ly = baseY - pH * 0.22 - Math.sin(ph * Math.PI) * pH * 0.68;
      const lr = Math.max(2, pH * 0.09);
      g.globalAlpha = alpha * Math.sin(ph * Math.PI) * 0.92;
      g.fillStyle = k === 0 ? C.accent : k === 1 ? C.warning : C.danger;
      g.beginPath();
      g.arc(lx, ly, lr, 0, Math.PI * 2);
      g.fill();
    }
  } else if (season === 'winter') {
    const smX = x + pH * 0.32;
    const botR = pH * 0.34;
    const topR = pH * 0.23;
    const botY = baseY - botR * 0.85;
    const topY = botY - botR * 0.88 - topR * 0.7;

    g.globalAlpha = alpha * 0.96;
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(smX, botY, botR, 0, Math.PI * 2);
    g.arc(smX, topY, topR, 0, Math.PI * 2);
    g.fill();

    g.globalAlpha = alpha * 0.45;
    g.strokeStyle = C.accent;
    g.lineWidth = Math.max(1, pH * 0.045);
    g.beginPath();
    g.arc(smX, botY, botR, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    g.arc(smX, topY, topR, 0, Math.PI * 2);
    g.stroke();

    const neckY = topY + topR * 0.88;
    g.globalAlpha = alpha * 0.92;
    g.strokeStyle = C.danger;
    g.lineWidth = Math.max(1.8, pH * 0.11);
    g.beginPath();
    g.moveTo(smX - topR * 0.9, neckY);
    g.lineTo(smX + topR * 0.9, neckY);
    g.moveTo(smX + topR * 0.55, neckY);
    g.lineTo(smX + topR * 0.85, neckY + pH * 0.26);
    g.stroke();

    g.globalAlpha = alpha * 0.95;
    g.fillStyle = '#f97316';
    g.beginPath();
    g.moveTo(smX + topR * 0.2, topY - 1.5);
    g.lineTo(smX + topR * 1.15, topY + 0.5);
    g.lineTo(smX + topR * 0.2, topY + 2);
    g.closePath();
    g.fill();

    g.globalAlpha = alpha * 0.85;
    g.fillStyle = '#64748b';
    g.beginPath();
    g.arc(smX - topR * 0.22, topY - topR * 0.22, Math.max(1.2, pH * 0.045), 0, Math.PI * 2);
    g.arc(smX + topR * 0.24, topY - topR * 0.22, Math.max(1.2, pH * 0.045), 0, Math.PI * 2);
    g.fill();

    const px = x - pH * 0.42;
    const hipY = baseY - pH * 0.34;
    const shY = hipY - pH * 0.42 + bob * 0.4;
    const pat = Math.sin(S.time * 3.4 + seed * 2.1) * pH * 0.08;

    g.globalAlpha = alpha * 0.94;
    g.strokeStyle = personCol;
    g.lineWidth = limbW;
    g.beginPath();
    g.moveTo(px, hipY);
    g.lineTo(px - pH * 0.18, baseY);
    g.moveTo(px, hipY);
    g.lineTo(px + pH * 0.18, baseY);
    g.moveTo(px, shY + pH * 0.06);
    g.lineTo(smX - topR * 0.95, topY + pat);
    g.stroke();

    g.globalAlpha = alpha * 0.94;
    g.strokeStyle = C.accent;
    g.lineWidth = bodyW;
    g.beginPath();
    g.moveTo(px, hipY);
    g.lineTo(px + pH * 0.05, shY);
    g.stroke();

    g.globalAlpha = alpha * 0.98;
    g.fillStyle = personCol;
    g.beginPath();
    g.arc(px + pH * 0.06, shY - headR * 1.15, headR, 0, Math.PI * 2);
    g.fill();

    g.globalAlpha = alpha * 0.92;
    g.fillStyle = C.danger;
    g.beginPath();
    g.arc(px + pH * 0.04, shY - headR * 2.15, headR * 0.42, 0, Math.PI * 2);
    g.fill();
  }

  g.restore();
}
