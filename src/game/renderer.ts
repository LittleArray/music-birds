import { getCameraTransform } from "./camera";
import type { SimulationState, ThemeColors } from "./types";
import {
  drawBird,
  drawClicks,
  drawFloatingTexts,
  drawGround,
  drawOrbiter,
  drawParts,
  drawPathGuide,
  drawPipes,
  drawScreenOverlayFX,
  drawShockwaves,
  drawTrail,
} from "./render/canvasGameplay";
import {
  drawClouds,
  drawForegroundClouds,
  drawHills,
  drawPlainsScenery,
  drawSpeedLines,
} from "./render/canvasScenery";
import { drawSky, drawSkyBackdrop } from "./render/canvasSky";
import { drawSeasonPostFx } from "./render/canvasSeasonPostFx";
import { getCameraWorldBounds } from "./render/shared";

export {
  BOOSTED_FIREWORK_SLOTS,
  FESTIVE_FIREWORK_SLOTS,
  FESTIVE_LANTERNS,
  getActiveSceneEffect,
  getCameraWorldBounds,
  getFloatingTextSprite,
  GRAND_FIREWORK_SHELLS,
  quantizeColorKey,
  resolveColor,
  skyNightFactor,
  STAR_FIELD,
  type CameraWorldBounds,
  type FestiveFireworkSlot,
  type FestiveLanternDef,
  type GrandFireworkShellDef,
  type StarDef,
  type TextSprite,
} from "./render/shared";

export function drawGameFrame(
  g: CanvasRenderingContext2D,
  W: number,
  H: number,
  S: SimulationState,
  C: ThemeColors,
): void {
  if (!W || !H) return;

  drawSkyBackdrop(g, W, H, S, C);

  const cam = getCameraTransform(S.camera, W, H);
  const bounds = getCameraWorldBounds(W, H, cam.zoom, cam.tilt, cam.tx, cam.ty);

  g.save();
  // Apply dynamic camera transform around canvas center
  g.translate(W * 0.5 + cam.tx, H * 0.5 + cam.ty);
  g.rotate(cam.tilt);
  g.scale(cam.zoom, cam.zoom);
  g.translate(-W * 0.5, -H * 0.5);

  drawSky(g, W, H, S, C, bounds);
  drawSpeedLines(g, S, C);
  drawClouds(g, H, S, C);
  drawHills(g, H, S, C, bounds);
  drawPlainsScenery(g, H, S, C, bounds);

  if (S.mode !== 'ready' && S.level) {
    drawPipes(g, W, H, S, C, bounds);
    drawGround(g, H, S, C, bounds);
    drawTrail(g, H, S, C);
    drawParts(g, S, C);
    drawShockwaves(g, S, C);
    drawClicks(g, H, S, C, false);
    drawBird(g, W, H, S, C, cam.chromaPx);
    drawOrbiter(g, W, H, S, C);
    drawPathGuide(g, W, H, S, C, bounds);
    drawFloatingTexts(g, H, S, C);
  } else {
    drawGround(g, H, S, C, bounds);
    drawTrail(g, H, S, C);
    drawParts(g, S, C);
    drawShockwaves(g, S, C);
    drawClicks(g, H, S, C, false);
    drawBird(g, W, H, S, C, cam.chromaPx);
  }
  g.restore();

  // High-altitude animated foreground clouds (screen-space depth layer in front of bird)
  drawForegroundClouds(g, W, H, S, C);

  // Seasonal atmospheric post-processing (petals / sunbeams / autumn leaves / snowfall + edge tints)
  drawSeasonPostFx(g, W, H, S, C);

  // Screen-space pointer/touch click ripples (exact tap pixel regardless of camera zoom/tilt)
  drawClicks(g, H, S, C, true);

  // Screen-space flash & rhythmic vignette
  drawScreenOverlayFX(g, W, H, S, C);
}
