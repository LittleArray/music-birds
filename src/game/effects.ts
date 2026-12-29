import type { Element, HitJudgment } from './types';

export type JudgmentKind = HitJudgment;

export type ParticleKind = 'spark' | 'feather' | 'dot' | 'confetti';

export interface RichParticle {
  kind: ParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  rot: number;
  vrot: number;
  drag: number;
  gravity: number;
  color: 'accent' | 'warning' | 'success' | 'danger' | 'onAccent' | 'fire' | 'ice';
}

export interface ShockwaveRing {
  x: number;
  y: number;
  r0: number;
  r1: number;
  life: number;
  max: number;
  lineWidth: number;
  color: 'accent' | 'warning' | 'success' | 'danger' | 'fire' | 'ice';
}

export interface FloatingText {
  text: string;
  x: number;
  y: number;
  vy: number;
  life: number;
  max: number;
  scale: number;
  color: 'accent' | 'warning' | 'success' | 'danger' | 'text';
  subText?: string;
  subColor?: 'accent' | 'warning' | 'success' | 'danger' | 'text';
  subScale?: number;
}

export interface TrailPoint {
  x: number;
  y: number;
  rot: number;
  life: number;
  max: number;
}

export interface OrbiterTrailPoint {
  x: number;
  y: number;
  life: number;
  max: number;
  fire: boolean;
}

export interface SpeedLine {
  x: number;
  y: number;
  len: number;
  speed: number;
  alpha: number;
}

export interface EffectsState {
  particles: RichParticle[];
  rings: ShockwaveRing[];
  texts: FloatingText[];
  trail: TrailPoint[];
  orbiterTrail: OrbiterTrailPoint[];
  speedLines: SpeedLine[];
  beatPulse: number;
  hitstopTimer: number;
  birdFreezeTimer: number;
  impactFlashTimer: number;
  squashX: number;
  squashY: number;
  squashVelX: number;
  squashVelY: number;
  trailSpawn: number;
  orbiterTrailSpawn: number;
  speedLineSpawn: number;
  combo: number;
  maxCombo: number;
}

export function createEffectsState(): EffectsState {
  return {
    particles: [],
    rings: [],
    texts: [],
    trail: [],
    orbiterTrail: [],
    speedLines: [],
    beatPulse: 0,
    hitstopTimer: 0,
    birdFreezeTimer: 0,
    impactFlashTimer: 0,
    squashX: 1,
    squashY: 1,
    squashVelX: 0,
    squashVelY: 0,
    trailSpawn: 0,
    orbiterTrailSpawn: 0,
    speedLineSpawn: 0,
    combo: 0,
    maxCombo: 0,
  };
}

export function resetEffects(fx: EffectsState): void {
  fx.particles = [];
  fx.rings = [];
  fx.texts = [];
  fx.trail = [];
  fx.orbiterTrail = [];
  fx.speedLines = [];
  fx.beatPulse = 0;
  fx.hitstopTimer = 0;
  fx.birdFreezeTimer = 0;
  fx.impactFlashTimer = 0;
  fx.squashX = 1;
  fx.squashY = 1;
  fx.squashVelX = 0;
  fx.squashVelY = 0;
  fx.trailSpawn = 0;
  fx.orbiterTrailSpawn = 0;
  fx.speedLineSpawn = 0;
  fx.combo = 0;
  fx.maxCombo = 0;
}

export function triggerBirdSquash(fx: EffectsState, sx: number, sy: number): void {
  fx.squashX = sx;
  fx.squashY = sy;
  fx.squashVelX = 0;
  fx.squashVelY = 0;
}

export function spawnFlapBurst(
  fx: EffectsState,
  x: number,
  y: number,
  birdR: number,
  golden: boolean,
  judgment?: HitJudgment,
  element?: Element,
): void {
  const isPerfect = judgment === 'PERFECT';
  const count = isPerfect ? 12 : 7;
  const mainColor: RichParticle['color'] = golden ? 'warning' : (element ?? 'accent');

  for (let i = 0; i < count; i++) {
    const angle = Math.PI * 0.55 + (Math.random() - 0.5) * Math.PI * 1.15;
    const speed = birdR * (5.5 + Math.random() * (isPerfect ? 10 : 6.5));
    const isFeather = i % 3 === 0;
    fx.particles.push({
      kind: isFeather ? 'feather' : 'spark',
      x: x - birdR * 0.3 + (Math.random() - 0.5) * birdR * 0.6,
      y: y + birdR * 0.25 + (Math.random() - 0.5) * birdR * 0.5,
      vx: Math.cos(angle) * speed - birdR * 2.5,
      vy: Math.sin(angle) * speed + birdR * 1.2,
      life: isFeather ? 0.58 : 0.34,
      max: isFeather ? 0.58 : 0.34,
      size: birdR * (isFeather ? 0.34 : 0.16 + Math.random() * 0.12),
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 10,
      drag: isFeather ? 3.5 : 4.5,
      gravity: isFeather ? birdR * 5 : birdR * 10,
      color: isPerfect && i % 2 === 0 ? 'warning' : mainColor,
    });
  }

  // Shockwave ring on flap / beat hit
  fx.rings.push({
    x,
    y,
    r0: birdR * 0.85,
    r1: birdR * (isPerfect ? 3.4 : 2.5),
    life: isPerfect ? 0.34 : 0.26,
    max: isPerfect ? 0.34 : 0.26,
    lineWidth: Math.max(1.5, birdR * (isPerfect ? 0.22 : 0.14)),
    color: isPerfect ? 'warning' : mainColor,
  });

  if (isPerfect) {
    fx.rings.push({
      x,
      y,
      r0: birdR * 0.4,
      r1: birdR * 2.2,
      life: 0.24,
      max: 0.24,
      lineWidth: Math.max(1.5, birdR * 0.15),
      color: 'accent',
    });
  }

  if (fx.particles.length > 160) {
    fx.particles.splice(0, fx.particles.length - 160);
  }
}

export function spawnPipeClearBurst(
  fx: EffectsState,
  x: number,
  y: number,
  birdR: number,
): void {
  for (let i = 0; i < 10; i++) {
    const angle = (Math.PI * 2 * i) / 10 + (Math.random() - 0.5) * 0.3;
    const speed = birdR * (4.5 + Math.random() * 6.5);
    fx.particles.push({
      kind: 'spark',
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: 0.42,
      max: 0.42,
      size: birdR * (0.15 + Math.random() * 0.1),
      rot: angle,
      vrot: 0,
      drag: 3.8,
      gravity: birdR * 3,
      color: i % 2 === 0 ? 'success' : 'warning',
    });
  }

  fx.rings.push({
    x,
    y,
    r0: birdR * 0.7,
    r1: birdR * 3.1,
    life: 0.36,
    max: 0.36,
    lineWidth: Math.max(1.5, birdR * 0.16),
    color: 'success',
  });
}

export function spawnCrashBurst(
  fx: EffectsState,
  x: number,
  y: number,
  birdR: number,
  golden: boolean,
): void {
  for (let i = 0; i < 24; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = birdR * (5 + Math.random() * 14);
    const isFeather = i < 10;
    fx.particles.push({
      kind: isFeather ? 'feather' : 'spark',
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - birdR * 3,
      life: isFeather ? 0.9 : 0.52,
      max: isFeather ? 0.9 : 0.52,
      size: birdR * (isFeather ? 0.42 : 0.2 + Math.random() * 0.15),
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 14,
      drag: isFeather ? 2.4 : 3.2,
      gravity: isFeather ? birdR * 7 : birdR * 15,
      color: i % 3 === 0 ? 'danger' : golden ? 'warning' : 'accent',
    });
  }

  fx.rings.push({
    x,
    y,
    r0: birdR * 0.6,
    r1: birdR * 4.8,
    life: 0.42,
    max: 0.42,
    lineWidth: Math.max(2, birdR * 0.28),
    color: 'danger',
  });
}

export function spawnCelebrationBurst(
  fx: EffectsState,
  x: number,
  y: number,
  birdR: number,
): void {
  const palette: RichParticle['color'][] = ['warning', 'accent', 'success', 'danger'];
  for (let i = 0; i < 32; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = birdR * (6 + Math.random() * 14);
    fx.particles.push({
      kind: 'confetti',
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - birdR * 5,
      life: 0.9 + Math.random() * 0.4,
      max: 1.3,
      size: birdR * (0.28 + Math.random() * 0.18),
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 16,
      drag: 2.2,
      gravity: birdR * 10,
      color: palette[i % palette.length],
    });
  }

  fx.rings.push({
    x,
    y,
    r0: birdR * 0.8,
    r1: birdR * 5.6,
    life: 0.55,
    max: 0.55,
    lineWidth: Math.max(2, birdR * 0.26),
    color: 'warning',
  });
}

export function spawnCheckpointBurst(
  fx: EffectsState,
  x: number,
  y: number,
  birdR: number,
): void {
  for (let i = 0; i < 16; i++) {
    const angle = (Math.PI * 2 * i) / 16 + (Math.random() - 0.5) * 0.25;
    const speed = birdR * (5 + Math.random() * 9);
    fx.particles.push({
      kind: 'confetti',
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - birdR * 3.5,
      life: 0.75 + Math.random() * 0.25,
      max: 1.0,
      size: birdR * (0.24 + Math.random() * 0.14),
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 14,
      drag: 2.4,
      gravity: birdR * 8,
      color: i % 2 === 0 ? 'success' : 'warning',
    });
  }

  fx.rings.push({
    x,
    y,
    r0: birdR * 0.8,
    r1: birdR * 5,
    life: 0.52,
    max: 0.52,
    lineWidth: Math.max(2, birdR * 0.24),
    color: 'success',
  });

  if (fx.particles.length > 160) {
    fx.particles.splice(0, fx.particles.length - 160);
  }
}

export function spawnFloatingText(
  fx: EffectsState,
  text: string,
  x: number,
  y: number,
  color: FloatingText['color'],
  scale = 1,
  subText?: string,
  subColor?: FloatingText['color'],
  subScale = 1,
): void {
  fx.texts.push({
    text,
    x,
    y,
    vy: -42,
    life: 0.62,
    max: 0.62,
    scale,
    color,
    subText,
    subColor,
    subScale,
  });
  if (fx.texts.length > 8) fx.texts.shift();
}

export function updateEffects(
  fx: EffectsState,
  dt: number,
  width: number,
  height: number,
  scrollSpeedPx: number,
  birdX: number,
  birdY: number,
  birdRot: number,
  isPlaying: boolean,
  reducedMotion: boolean,
  orbiter?: { x: number; y: number; fire: boolean } | null,
): void {
  fx.beatPulse = Math.max(0, fx.beatPulse - dt * 3.6);
  fx.birdFreezeTimer = Math.max(0, fx.birdFreezeTimer - dt);
  fx.impactFlashTimer = Math.max(0, fx.impactFlashTimer - dt);

  // Squash & stretch spring (paused briefly during birdFreezeTimer for crisp visual hitstop!)
  if (fx.birdFreezeTimer <= 0) {
    const k = 280;
    const d = 16;
    fx.squashVelX += ((1 - fx.squashX) * k - fx.squashVelX * d) * dt;
    fx.squashVelY += ((1 - fx.squashY) * k - fx.squashVelY * d) * dt;
    fx.squashX = Math.max(0.6, Math.min(1.45, fx.squashX + fx.squashVelX * dt));
    fx.squashY = Math.max(0.6, Math.min(1.45, fx.squashY + fx.squashVelY * dt));
  }

  // Update particles (O(1) swap-and-pop removal for unordered particles)
  const particles = fx.particles;
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= dt;
    if (p.life <= 0) {
      const last = particles.length - 1;
      if (i !== last) particles[i] = particles[last];
      particles.pop();
      continue;
    }
    const drag = Math.exp(-p.drag * dt);
    p.vx *= drag;
    p.vy = p.vy * drag + p.gravity * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.rot += p.vrot * dt;
  }

  // Update shockwave rings (O(1) swap-and-pop for unordered rings)
  const rings = fx.rings;
  for (let i = rings.length - 1; i >= 0; i--) {
    rings[i].life -= dt;
    if (rings[i].life <= 0) {
      const last = rings.length - 1;
      if (i !== last) rings[i] = rings[last];
      rings.pop();
    }
  }

  // Update floating judgment texts
  if (fx.texts.length) {
    const textDrag = Math.exp(-3.5 * dt);
    for (let i = fx.texts.length - 1; i >= 0; i--) {
      const tx = fx.texts[i];
      tx.life -= dt;
      tx.y += tx.vy * dt;
      tx.vy *= textDrag;
      if (tx.life <= 0) fx.texts.splice(i, 1);
    }
  }

  // Bird motion trail (afterimage / ribbon)
  if (isPlaying && !reducedMotion) {
    fx.trailSpawn -= dt;
    if (fx.trailSpawn <= 0) {
      fx.trailSpawn = 0.018;
      fx.trail.push({
        x: birdX,
        y: birdY,
        rot: birdRot,
        life: 0.24,
        max: 0.24,
      });
      if (fx.trail.length > 18) fx.trail.shift();
    }
  }
  for (let i = fx.trail.length - 1; i >= 0; i--) {
    const tp = fx.trail[i];
    tp.life -= dt;
    tp.x -= scrollSpeedPx * dt;
    if (tp.life <= 0) fx.trail.splice(i, 1);
  }

  // Dynamic motion trail for the orbiting companion bird (only spawned while moving)
  if (isPlaying && !reducedMotion && orbiter) {
    fx.orbiterTrailSpawn -= dt;
    if (fx.orbiterTrailSpawn <= 0) {
      fx.orbiterTrailSpawn = 0.012;
      const last = fx.orbiterTrail[fx.orbiterTrail.length - 1];
      const moved =
        !last ||
        last.fire !== orbiter.fire ||
        Math.hypot(orbiter.x - last.x, orbiter.y - last.y) > 1.5;
      if (moved) {
        fx.orbiterTrail.push({
          x: orbiter.x,
          y: orbiter.y,
          life: 0.2,
          max: 0.2,
          fire: orbiter.fire,
        });
        if (fx.orbiterTrail.length > 22) fx.orbiterTrail.shift();
      }
    }
  }
  for (let i = fx.orbiterTrail.length - 1; i >= 0; i--) {
    const tp = fx.orbiterTrail[i];
    tp.life -= dt;
    tp.x -= scrollSpeedPx * dt;
    if (tp.life <= 0) fx.orbiterTrail.splice(i, 1);
  }

  // Speed lines during high combo / energetic play
  if (isPlaying && !reducedMotion && fx.combo >= 6) {
    fx.speedLineSpawn -= dt;
    const rate = Math.max(0.025, 0.09 - fx.combo * 0.002);
    if (fx.speedLineSpawn <= 0) {
      fx.speedLineSpawn = rate;
      fx.speedLines.push({
        x: width + 20,
        y: Math.random() * height * 0.88,
        len: width * (0.12 + Math.random() * 0.2),
        speed: width * (1.8 + Math.random() * 1.4),
        alpha: Math.min(0.22, 0.06 + fx.combo * 0.004),
      });
      if (fx.speedLines.length > 24) fx.speedLines.shift();
    }
  }
  const speedLines = fx.speedLines;
  for (let i = speedLines.length - 1; i >= 0; i--) {
    const sl = speedLines[i];
    sl.x -= sl.speed * dt;
    if (sl.x + sl.len < -20) {
      const last = speedLines.length - 1;
      if (i !== last) speedLines[i] = speedLines[last];
      speedLines.pop();
    }
  }
}

export function scaleEffectsOnResize(fx: EffectsState, sx: number, sy: number): void {
  for (const p of fx.particles) {
    p.x *= sx;
    p.y *= sy;
    p.vx *= sx;
    p.vy *= sy;
    p.size *= sy;
  }
  for (const r of fx.rings) {
    r.x *= sx;
    r.y *= sy;
    r.r0 *= sy;
    r.r1 *= sy;
  }
  for (const tx of fx.texts) {
    tx.x *= sx;
    tx.y *= sy;
  }
  for (const tp of fx.trail) {
    tp.x *= sx;
    tp.y *= sy;
  }
  for (const tp of fx.orbiterTrail) {
    tp.x *= sx;
    tp.y *= sy;
  }
  for (const sl of fx.speedLines) {
    sl.x *= sx;
    sl.y *= sy;
    sl.len *= sx;
    sl.speed *= sx;
  }
}
