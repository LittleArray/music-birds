import type { Graphics } from 'pixi.js';
import type { SeasonId, SimulationState } from '../types';
import type { ThemeInts } from './textures';

/**
 * Seasonal plains character vignettes (18% spawn slot matching nighttime stargazers):
 * - spring: flying a kite in the breeze
 * - summer: summer parasol + catching a fluttering butterfly
 * - autumn: raking & tossing a mound of maple leaves
 * - winter: building a cute snowman with scarf & carrot nose
 */
export function renderSeasonVignette(
  g: Graphics,
  x: number,
  baseY: number,
  H: number,
  S: SimulationState,
  CI: ThemeInts,
  alpha: number,
  season: SeasonId,
  seed: number,
): void {
  const pH = H * 0.038;
  const headR = pH * 0.21;
  const limbW = Math.max(1.4, pH * 0.13);
  const bodyW = Math.max(2.1, pH * 0.24);
  const bob = Math.sin(S.time * 2.4 + seed * 3.1) * pH * 0.04;
  const personCol = 0xf6cf86; // Natural warm yellow for head & limbs
  const propCol = 0xd6b48a; // Soft warm wood/cord tone
  const accentCol = CI.accent;
  const warnCol = CI.warning;

  if (season === 'spring') {
    // Person holding a kite string, looking up at a bobbing diamond kite with fluttering tail
    const px = x - pH * 0.42;
    const hipY = baseY - pH * 0.34;
    const shY = hipY - pH * 0.44 + bob * 0.5;
    const handX = px + pH * 0.44;
    const handY = shY - pH * 0.28 + bob;

    // Legs & arms
    g.moveTo(px, hipY)
      .lineTo(px - pH * 0.22, baseY)
      .moveTo(px, hipY)
      .lineTo(px + pH * 0.22, baseY)
      .moveTo(px, shY + pH * 0.06)
      .lineTo(handX, handY)
      .moveTo(px, shY + pH * 0.08)
      .lineTo(px - pH * 0.24, shY + pH * 0.26)
      .stroke({ width: limbW, color: personCol, alpha: alpha * 0.94, cap: 'round', join: 'round' });
    // Torso & head
    g.moveTo(px, hipY)
      .lineTo(px + pH * 0.04, shY)
      .stroke({ width: bodyW, color: accentCol, alpha: alpha * 0.95, cap: 'round' });
    g.circle(px + pH * 0.06, shY - headR * 1.15, headR).fill({ color: personCol, alpha: alpha * 0.98 });

    // Kite bobbing high up-right
    const kiteSwayX = Math.sin(S.time * 2.1 + seed * 4.3) * pH * 0.18;
    const kiteSwayY = Math.cos(S.time * 2.7 + seed * 2.9) * pH * 0.14;
    const kx = x + pH * 0.88 + kiteSwayX;
    const ky = baseY - pH * 1.78 + kiteSwayY;
    const kr = pH * 0.34;

    // Curved kite string
    g.moveTo(handX, handY)
      .quadraticCurveTo((handX + kx) * 0.5 + pH * 0.12, (handY + ky) * 0.5 + pH * 0.22, kx, ky)
      .stroke({ width: Math.max(0.9, pH * 0.045), color: propCol, alpha: alpha * 0.65 });

    // Diamond kite body
    g.poly([kx, ky - kr * 1.15, kx + kr * 0.78, ky, kx, ky + kr * 1.15, kx - kr * 0.78, ky]).fill({
      color: accentCol,
      alpha: alpha * 0.92,
    });
    g.poly([kx, ky - kr * 0.55, kx + kr * 0.38, ky, kx, ky + kr * 0.55, kx - kr * 0.38, ky]).fill({
      color: warnCol,
      alpha: alpha * 0.92,
    });

    // Fluttering kite tail
    const tailWave = Math.sin(S.time * 6.5 + seed * 5.1) * pH * 0.12;
    g.moveTo(kx, ky + kr * 1.15)
      .quadraticCurveTo(kx - pH * 0.18 + tailWave, ky + kr * 1.7, kx - pH * 0.36 - tailWave, ky + kr * 2.2)
      .stroke({ width: Math.max(1.1, pH * 0.06), color: warnCol, alpha: alpha * 0.82, cap: 'round' });
  } else if (season === 'summer') {
    // Striped beach/meadow parasol + person chasing a fluttering butterfly with a net
    const umbX = x - pH * 0.46;
    const umbTopY = baseY - pH * 1.18;
    const umbR = pH * 0.62;

    // Parasol pole & canopy
    g.moveTo(umbX, baseY)
      .lineTo(umbX - pH * 0.08, umbTopY)
      .stroke({ width: Math.max(1.4, limbW * 0.85), color: propCol, alpha: alpha * 0.85, cap: 'round' });
    g.poly([
      umbX - pH * 0.08 - umbR,
      umbTopY + pH * 0.24,
      umbX - pH * 0.08,
      umbTopY - pH * 0.12,
      umbX - pH * 0.08 + umbR,
      umbTopY + pH * 0.24,
    ]).fill({ color: accentCol, alpha: alpha * 0.88 });
    g.poly([
      umbX - pH * 0.08 - umbR * 0.42,
      umbTopY + pH * 0.24,
      umbX - pH * 0.08,
      umbTopY - pH * 0.12,
      umbX - pH * 0.08 + umbR * 0.42,
      umbTopY + pH * 0.24,
    ]).fill({ color: warnCol, alpha: alpha * 0.88 });

    // Person standing with butterfly net
    const px = x + pH * 0.32;
    const hipY = baseY - pH * 0.34;
    const shY = hipY - pH * 0.42 + bob * 0.6;
    const armSwing = Math.sin(S.time * 3.8 + seed * 2.5) * pH * 0.14;
    const netX = px + pH * 0.56;
    const netY = shY - pH * 0.34 + armSwing;

    g.moveTo(px, hipY)
      .lineTo(px - pH * 0.18, baseY)
      .moveTo(px, hipY)
      .lineTo(px + pH * 0.22, baseY)
      .moveTo(px, shY + pH * 0.06)
      .lineTo(px + pH * 0.3, shY - pH * 0.14 + armSwing * 0.4)
      .stroke({ width: limbW, color: personCol, alpha: alpha * 0.94, cap: 'round', join: 'round' });
    g.moveTo(px, hipY)
      .lineTo(px + pH * 0.05, shY)
      .stroke({ width: bodyW, color: accentCol, alpha: alpha * 0.94, cap: 'round' });
    g.circle(px + pH * 0.06, shY - headR * 1.15, headR).fill({ color: personCol, alpha: alpha * 0.98 });

    // Butterfly net handle & hoop
    g.moveTo(px + pH * 0.3, shY - pH * 0.14 + armSwing * 0.4)
      .lineTo(netX, netY)
      .stroke({ width: Math.max(1.1, pH * 0.055), color: propCol, alpha: alpha * 0.88 });
    g.circle(netX + pH * 0.1, netY - pH * 0.06, pH * 0.15).stroke({
      width: Math.max(1.1, pH * 0.05),
      color: 0xffffff,
      alpha: alpha * 0.85,
    });

    // Tiny fluttering golden butterfly
    const bx = netX + pH * 0.38 + Math.sin(S.time * 4.5 + seed) * pH * 0.14;
    const by = netY - pH * 0.26 + Math.cos(S.time * 6.2 + seed) * pH * 0.12;
    const wing = Math.abs(Math.sin(S.time * 16 + seed)) * pH * 0.12 + pH * 0.04;
    g.circle(bx - wing * 0.6, by, wing * 0.7)
      .circle(bx + wing * 0.6, by, wing * 0.7)
      .fill({ color: warnCol, alpha: alpha * 0.95 });
  } else if (season === 'autumn') {
    // Cozy mound of autumn leaves + person raking & tossing leaves into the air
    const pileX = x + pH * 0.38;
    g.ellipse(pileX, baseY - pH * 0.08, pH * 0.56, pH * 0.24).fill({
      color: warnCol,
      alpha: alpha * 0.85,
    });
    g.ellipse(pileX - pH * 0.08, baseY - pH * 0.12, pH * 0.38, pH * 0.18).fill({
      color: accentCol,
      alpha: alpha * 0.88,
    });

    // Person holding rake
    const px = x - pH * 0.36;
    const hipY = baseY - pH * 0.34;
    const shY = hipY - pH * 0.42 + bob * 0.5;
    const rakePull = Math.sin(S.time * 2.8 + seed * 3.3) * pH * 0.14;

    g.moveTo(px, hipY)
      .lineTo(px - pH * 0.18, baseY)
      .moveTo(px, hipY)
      .lineTo(px + pH * 0.2, baseY)
      .moveTo(px, shY + pH * 0.08)
      .lineTo(px + pH * 0.32 + rakePull * 0.4, shY + pH * 0.18)
      .stroke({ width: limbW, color: personCol, alpha: alpha * 0.94, cap: 'round', join: 'round' });
    g.moveTo(px, hipY)
      .lineTo(px + pH * 0.06, shY)
      .stroke({ width: bodyW, color: accentCol, alpha: alpha * 0.94, cap: 'round' });
    g.circle(px + pH * 0.08, shY - headR * 1.15, headR).fill({ color: personCol, alpha: alpha * 0.98 });

    // Rake shaft & prongs
    const rakeEndX = pileX - pH * 0.12 + rakePull;
    g.moveTo(px + pH * 0.14 + rakePull * 0.3, shY + pH * 0.06)
      .lineTo(rakeEndX, baseY - pH * 0.06)
      .stroke({ width: Math.max(1.2, pH * 0.06), color: propCol, alpha: alpha * 0.88, cap: 'round' });

    // 3 tossed leaves arcing softly above the leaf mound
    for (let k = 0; k < 3; k++) {
      const ph = (S.time * 0.75 + k * 0.33 + seed) % 1;
      const lx = pileX + (k - 1) * pH * 0.24 + Math.sin(ph * Math.PI * 2 + k) * pH * 0.14;
      const ly = baseY - pH * 0.22 - Math.sin(ph * Math.PI) * pH * 0.68;
      const lr = Math.max(2, pH * 0.09);
      g.circle(lx, ly, lr).fill({
        color: k === 0 ? accentCol : k === 1 ? warnCol : CI.danger,
        alpha: alpha * Math.sin(ph * Math.PI) * 0.92,
      });
    }
  } else if (season === 'winter') {
    // Classic 2-tier snowman with scarf & carrot nose + person building/patting its head
    const smX = x + pH * 0.32;
    const botR = pH * 0.34;
    const topR = pH * 0.23;
    const botY = baseY - botR * 0.85;
    const topY = botY - botR * 0.88 - topR * 0.7;

    // Snowman body (crisp white)
    g.circle(smX, botY, botR)
      .circle(smX, topY, topR)
      .fill({ color: 0xffffff, alpha: alpha * 0.96 });
    // Snowman subtle outline so it pops on bright snow sky
    g.circle(smX, botY, botR)
      .circle(smX, topY, topR)
      .stroke({ width: Math.max(1, pH * 0.045), color: accentCol, alpha: alpha * 0.45 });

    // Red/accent scarf between head and body
    const neckY = topY + topR * 0.88;
    g.moveTo(smX - topR * 0.9, neckY)
      .lineTo(smX + topR * 0.9, neckY)
      .moveTo(smX + topR * 0.55, neckY)
      .lineTo(smX + topR * 0.85, neckY + pH * 0.26)
      .stroke({ width: Math.max(1.8, pH * 0.11), color: CI.danger, alpha: alpha * 0.92, cap: 'round' });

    // Carrot nose + coal eyes
    g.poly([smX + topR * 0.2, topY - 1.5, smX + topR * 1.15, topY + 0.5, smX + topR * 0.2, topY + 2]).fill({
      color: 0xf97316,
      alpha: alpha * 0.95,
    });
    g.circle(smX - topR * 0.22, topY - topR * 0.22, Math.max(1.2, pH * 0.045))
      .circle(smX + topR * 0.24, topY - topR * 0.22, Math.max(1.2, pH * 0.045))
      .fill({ color: 0x64748b, alpha: alpha * 0.85 });

    // Person standing left of snowman reaching out to pat/build it
    const px = x - pH * 0.42;
    const hipY = baseY - pH * 0.34;
    const shY = hipY - pH * 0.42 + bob * 0.4;
    const pat = Math.sin(S.time * 3.4 + seed * 2.1) * pH * 0.08;

    g.moveTo(px, hipY)
      .lineTo(px - pH * 0.18, baseY)
      .moveTo(px, hipY)
      .lineTo(px + pH * 0.18, baseY)
      .moveTo(px, shY + pH * 0.06)
      .lineTo(smX - topR * 0.95, topY + pat)
      .stroke({ width: limbW, color: personCol, alpha: alpha * 0.94, cap: 'round', join: 'round' });
    g.moveTo(px, hipY)
      .lineTo(px + pH * 0.05, shY)
      .stroke({ width: bodyW, color: accentCol, alpha: alpha * 0.94, cap: 'round' });
    g.circle(px + pH * 0.06, shY - headR * 1.15, headR).fill({ color: personCol, alpha: alpha * 0.98 });
    // Cozy winter beanie pom-pom
    g.circle(px + pH * 0.04, shY - headR * 2.15, headR * 0.42).fill({
      color: CI.danger,
      alpha: alpha * 0.92,
    });
  }
}
