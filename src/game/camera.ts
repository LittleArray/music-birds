import type { CameraEasing, CameraEvent } from './types';

export interface CameraState {
  zoom: number;
  zoomTarget: number;
  zoomVel: number;
  baseFov: number;
  tilt: number;
  tiltTarget: number;
  tiltVel: number;
  panX: number;
  panY: number;
  kickX: number;
  kickY: number;
  trauma: number;
  shakeTime: number;
  chroma: number;
  flash: number;
  flashColor: 'accent' | 'warning' | 'danger' | 'white';
  // Scripted beatmap camera track
  scriptZoom: number;
  scriptRotateDeg: number;
  scriptPanX: number;
  scriptPanY: number;
}

export interface CameraTransform {
  zoom: number;
  tilt: number;
  tx: number;
  ty: number;
  chromaPx: number;
}

export function createCameraState(): CameraState {
  return {
    zoom: 1,
    zoomTarget: 1,
    zoomVel: 0,
    baseFov: 100,
    tilt: 0,
    tiltTarget: 0,
    tiltVel: 0,
    panX: 0,
    panY: 0,
    kickX: 0,
    kickY: 0,
    trauma: 0,
    shakeTime: 0,
    chroma: 0,
    flash: 0,
    flashColor: 'white',
    scriptZoom: 1,
    scriptRotateDeg: 0,
    scriptPanX: 0,
    scriptPanY: 0,
  };
}

export function resetCamera(cam: CameraState, startZoom = 1): void {
  cam.zoom = startZoom;
  cam.zoomTarget = 1;
  cam.zoomVel = 0;
  cam.tilt = 0;
  cam.tiltTarget = 0;
  cam.tiltVel = 0;
  cam.panX = 0;
  cam.panY = 0;
  cam.kickX = 0;
  cam.kickY = 0;
  cam.trauma = 0;
  cam.chroma = 0;
  cam.flash = 0;
  cam.scriptZoom = 1;
  cam.scriptRotateDeg = 0;
  cam.scriptPanX = 0;
  cam.scriptPanY = 0;
}

function evalEasing(u: number, easing: CameraEasing = 'easeInOut'): number {
  const x = Math.max(0, Math.min(1, u));
  if (easing === 'linear') return x;
  if (easing === 'easeIn') return x * x * x;
  if (easing === 'easeOut') return 1 - (1 - x) ** 3;
  if (easing === 'backOut') {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * (x - 1) ** 3 + c1 * (x - 1) ** 2;
  }
  if (easing === 'elastic') {
    if (x === 0 || x === 1) return x;
    return 2 ** (-10 * x) * Math.sin((x * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1;
  }
  // easeInOut (cubic)
  return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
}

/**
 * Evaluates all beatmap-scripted camera keyframe properties (zoom, rotate, panX, panY)
 * at the given song timestamp so transitions remain 100% deterministic.
 */
export function evaluateScriptedCamera(
  cam: CameraState,
  events: CameraEvent[],
  songTime: number,
  reducedMotion: boolean,
): void {
  if (reducedMotion || !events.length) {
    cam.scriptZoom = 1;
    cam.scriptRotateDeg = 0;
    cam.scriptPanX = 0;
    cam.scriptPanY = 0;
    return;
  }

  let curZoom = 1;
  let curRot = 0;
  let curPanX = 0;
  let curPanY = 0;

  for (const ev of events) {
    if (songTime < ev.t) break;
    const dur = Math.max(0, ev.duration ?? 0.4);
    const k = dur <= 1e-6 ? 1 : evalEasing((songTime - ev.t) / dur, ev.easing);

    if (typeof ev.zoom === 'number') {
      curZoom = curZoom + (ev.zoom - curZoom) * k;
    }
    if (typeof ev.rotate === 'number') {
      curRot = curRot + (ev.rotate - curRot) * k;
    }
    if (typeof ev.panX === 'number') {
      curPanX = curPanX + (ev.panX - curPanX) * k;
    }
    if (typeof ev.panY === 'number') {
      curPanY = curPanY + (ev.panY - curPanY) * k;
    }
  }

  cam.scriptZoom = Math.max(0.35, Math.min(3.0, curZoom));
  cam.scriptRotateDeg = curRot;
  cam.scriptPanX = Math.max(-0.5, Math.min(0.5, curPanX));
  cam.scriptPanY = Math.max(-0.5, Math.min(0.5, curPanY));
}

export function punchZoom(cam: CameraState, impulse: number): void {
  cam.zoomVel += impulse;
}

export function punchTilt(cam: CameraState, impulse: number): void {
  cam.tiltVel += impulse;
}

export function punchKick(cam: CameraState, dx: number, dy: number): void {
  cam.kickX += dx;
  cam.kickY += dy;
}

export function addTrauma(cam: CameraState, amount: number): void {
  cam.trauma = Math.min(1, cam.trauma + amount);
}

export function triggerFlash(
  cam: CameraState,
  intensity: number,
  color: CameraState['flashColor'] = 'white',
): void {
  cam.flash = Math.max(cam.flash, intensity);
  cam.flashColor = color;
}

export function triggerChroma(cam: CameraState, amount: number): void {
  cam.chroma = Math.max(cam.chroma, amount);
}

export function updateCamera(
  cam: CameraState,
  dt: number,
  birdY: number,
  birdVy: number,
  combo: number,
  isPlaying: boolean,
  reducedMotion: boolean,
): void {
  if (reducedMotion) {
    cam.zoom = 1;
    cam.tilt = 0;
    cam.panX = 0;
    cam.panY = 0;
    cam.kickX = 0;
    cam.kickY = 0;
    cam.trauma = Math.max(0, cam.trauma - dt * 3);
    cam.chroma = 0;
    cam.flash = Math.max(0, cam.flash - dt * 4);
    return;
  }

  cam.shakeTime += dt;

  // Dynamic zoom target: subtle combo lean-in during active play
  const comboLean = isPlaying ? Math.min(0.04, combo * 0.0014) : 0;
  cam.zoomTarget = 1 + comboLean;

  // Spring-damper for zoom
  const zoomStiffness = 190;
  const zoomDamping = 17;
  const zoomForce = (cam.zoomTarget - cam.zoom) * zoomStiffness;
  cam.zoomVel += (zoomForce - cam.zoomVel * zoomDamping) * dt;
  cam.zoom = Math.max(0.94, Math.min(1.16, cam.zoom + cam.zoomVel * dt));

  // Subtle banking tilt from bird vertical velocity
  cam.tiltTarget = isPlaying ? Math.max(-0.028, Math.min(0.028, birdVy * 0.018)) : 0;
  const tiltStiffness = 150;
  const tiltDamping = 15;
  const tiltForce = (cam.tiltTarget - cam.tilt) * tiltStiffness;
  cam.tiltVel += (tiltForce - cam.tiltVel * tiltDamping) * dt;
  cam.tilt = Math.max(-0.09, Math.min(0.09, cam.tilt + cam.tiltVel * dt));

  // Gentle vertical follow so camera breathes with altitude
  const targetPanY = isPlaying ? (0.48 - birdY) * 20 : 0;
  const followLerp = Math.min(1, dt * 6);
  cam.panY += (targetPanY - cam.panY) * followLerp;
  cam.panX += (0 - cam.panX) * followLerp;

  // Exponential decay on directional recoil kick
  const kickDecay = Math.exp(-16 * dt);
  cam.kickX *= kickDecay;
  cam.kickY *= kickDecay;

  // Quadratic trauma decay
  cam.trauma = Math.max(0, cam.trauma - dt * 1.9);

  // Chromatic aberration & flash decay
  cam.chroma = Math.max(0, cam.chroma - dt * 3.4);
  cam.flash = Math.max(0, cam.flash - dt * 3.8);
}

export function getCameraTransform(
  cam: CameraState,
  width: number,
  height: number,
): CameraTransform {
  const shake = cam.trauma * cam.trauma;
  const t = cam.shakeTime;

  // Smooth multi-frequency pseudo-noise for crisp tactile shake
  const nx = Math.sin(t * 73.1) * 0.6 + Math.cos(t * 131.7) * 0.4;
  const ny = Math.cos(t * 89.3) * 0.6 + Math.sin(t * 149.9) * 0.4;
  const nr = Math.sin(t * 61.7 + 1.3) * 0.7 + Math.cos(t * 113.3) * 0.3;

  const maxOffset = Math.min(width, height) * 0.026;
  const shakeX = nx * shake * maxOffset;
  const shakeY = ny * shake * maxOffset;
  const shakeRot = nr * shake * 0.048;

  const aspect = width / Math.max(1, height);
  // 竖屏/窄屏（移动端）自动拉远镜头并略微前移视野，确保有足够的读谱提前量
  const viewZoom = aspect < 1.1 ? Math.max(0.56, aspect / 1.1) : 1;
  const aheadShiftX = viewZoom < 1 ? -(1 - viewZoom) * width * 0.34 : 0;
  const baseFov = Number.isFinite(cam.baseFov) ? Math.max(70, Math.min(160, cam.baseFov)) : 100;
  const fovZoom = 100 / baseFov;

  return {
    zoom: Math.max(0.28, cam.zoom * cam.scriptZoom * viewZoom * fovZoom),
    tilt: cam.tilt + (cam.scriptRotateDeg * Math.PI) / 180 + shakeRot,
    tx: cam.panX + cam.scriptPanX * height + cam.kickX + shakeX + aheadShiftX,
    ty: cam.panY + cam.scriptPanY * height + cam.kickY + shakeY,
    chromaPx: cam.chroma * Math.min(width, height) * 0.014,
  };
}
