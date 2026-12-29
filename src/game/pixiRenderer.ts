import { Container, Graphics, Sprite, Texture, WebGLRenderer } from "pixi.js";
import { getCameraTransform } from "./camera";
import { createPixiGameplayLayer } from "./pixi/gameplayLayer";
import { createPixiSceneryLayer } from "./pixi/sceneryLayer";
import { createPixiSeasonPostFx } from "./pixi/seasonPostFx";
import { createPixiSkyLayer } from "./pixi/skyLayer";
import {
  createProceduralTextures,
  parseColorInt,
  resolveColorInt,
  SpritePool,
  type PixiTextEntry,
  type ThemeInts,
} from "./pixi/textures";
import {
  getCameraWorldBounds,
  getFloatingTextSprite,
  quantizeColorKey,
  skyNightFactor,
} from "./render/shared";
import type { GameRenderer } from "./renderBackend";
import type { SimulationState, ThemeColors } from "./types";

// ---------- PixiJS WebGL Renderer Implementation ----------
export async function createPixiRenderer(
  canvas: HTMLCanvasElement,
  initW: number,
  initH: number,
  initDpr: number,
): Promise<GameRenderer> {
  const renderer = new WebGLRenderer();
  await renderer.init({
    canvas,
    width: Math.max(1, Math.round(initW)),
    height: Math.max(1, Math.round(initH)),
    resolution: initDpr,
    autoDensity: false,
    antialias: true,
    powerPreference: 'high-performance',
    backgroundColor: 0xffffff,
    backgroundAlpha: 1,
    clearBeforeRender: true,
  });

  const tex = createProceduralTextures();
  const textTexCache = new Map<string, PixiTextEntry>();
  const usedTextKeysThisFrame = new Set<string>();

  function getPixiTextTexture(
    text: string,
    fillCss: string,
    strokeCss: string,
    baseFont: number,
  ): PixiTextEntry | null {
    const qFill = quantizeColorKey(fillCss);
    const qStroke = quantizeColorKey(strokeCss);
    const key = `${baseFont}|${qFill}|${qStroke}|${text}`;
    usedTextKeysThisFrame.add(key);

    const existing = textTexCache.get(key);
    if (existing) {
      // Refresh LRU order
      textTexCache.delete(key);
      textTexCache.set(key, existing);
      return existing;
    }

    const sprite = getFloatingTextSprite(text, fillCss, strokeCss, baseFont);
    if (!sprite) return null;

    if (textTexCache.size >= 128) {
      for (const [oldKey, oldEntry] of textTexCache) {
        if (usedTextKeysThisFrame.has(oldKey)) continue;
        floatingTextPool.detachTexture(oldEntry.texture);
        oldEntry.texture.destroy(true);
        textTexCache.delete(oldKey);
        break;
      }
    }

    const entry: PixiTextEntry = {
      texture: Texture.from(sprite.canvas),
      w: sprite.w,
      h: sprite.h,
    };
    textTexCache.set(key, entry);
    return entry;
  }

  // ---------- Scene graph ----------
  const stage = new Container();

  // Screen-space sky backdrop
  const skyBgSprite = new Sprite(Texture.WHITE);
  const festiveHorizonSprite = new Sprite(tex.altGradient);
  festiveHorizonSprite.visible = false;
  const altGradSprite = new Sprite(tex.altGradient);
  stage.addChild(skyBgSprite, festiveHorizonSprite, altGradSprite);

  // World-space container (GPU camera transform!)
  const world = new Container();
  stage.addChild(world);

  const starPool = new SpritePool();
  const skyGfx = new Graphics();
  const speedLinesGfx = new Graphics();
  const cloudPool = new SpritePool();
  const hillsGfx = new Graphics();
  const plainsGlowPool = new SpritePool();
  const plainsGfx = new Graphics();
  const pipesGfx = new Graphics();
  const groundGfx = new Graphics();
  const trailGfx = new Graphics();
  const fxGfx = new Graphics();
  const pathGfx = new Graphics();
  const beatRingPool = new SpritePool();
  const pathEmblemGfx = new Graphics();

  // Persistent GPU-transformed bird hierarchy (white geometry tinted on GPU: zero re-tessellation on theme changes!)
  const birdLayer = new Container();
  const chromaRedGfx = new Graphics();
  const chromaBlueGfx = new Graphics();
  const birdContainer = new Container();
  const birdBodyGfx = new Graphics();
  const birdBellyGfx = new Graphics();
  const birdEyeWhiteGfx = new Graphics();
  const birdPupilGfx = new Graphics();
  const birdBeakGfx = new Graphics();
  const birdWingGfx = new Graphics();
  const birdFlashGfx = new Graphics();
  birdContainer.addChild(
    birdBodyGfx,
    birdBellyGfx,
    birdWingGfx,
    birdEyeWhiteGfx,
    birdPupilGfx,
    birdBeakGfx,
    birdFlashGfx,
  );
  birdLayer.addChild(chromaRedGfx, chromaBlueGfx, birdContainer);

  const orbiterGfx = new Graphics();
  const floatingTextPool = new SpritePool();

  // Pre-warm sprite pools once at init so hard-cutting into night/cyber scenes never allocates
  // hundreds of Sprites + addChild() calls on a single frame.
  starPool.prewarm(290, tex.circle);
  cloudPool.prewarm(16, tex.bgCloud);
  plainsGlowPool.prewarm(48, tex.softGlow);
  beatRingPool.prewarm(48, tex.dashedRing);
  floatingTextPool.prewarm(16, Texture.WHITE);

  world.addChild(
    starPool.container,
    skyGfx,
    speedLinesGfx,
    cloudPool.container,
    hillsGfx,
    plainsGlowPool.container,
    plainsGfx,
    pipesGfx,
    groundGfx,
    trailGfx,
    fxGfx,
    birdLayer,
    orbiterGfx,
    pathGfx,
    beatRingPool.container,
    pathEmblemGfx,
    floatingTextPool.container,
  );

  // Screen-space foreground & post overlays
  const fgCloudPool = new SpritePool();
  fgCloudPool.prewarm(20, tex.fgCloud);
  const fgCloudGfx = new Graphics();
  const screenClicksGfx = new Graphics();
  const seasonPostFx = createPixiSeasonPostFx(tex);
  const flashSprite = new Sprite(Texture.WHITE);
  const vignetteSprite = new Sprite(tex.vignette);
  stage.addChild(
    fgCloudPool.container,
    fgCloudGfx,
    seasonPostFx.container,
    screenClicksGfx,
    flashSprite,
    vignetteSprite,
  );


  const { renderSky } = createPixiSkyLayer({ tex, starPool, skyGfx });
  const {
    renderSpeedLines,
    renderClouds,
    renderHills,
    renderPlainsScenery,
    renderForegroundClouds,
  } = createPixiSceneryLayer({
    tex,
    speedLinesGfx,
    cloudPool,
    hillsGfx,
    plainsGlowPool,
    plainsGfx,
    fgCloudPool,
    fgCloudGfx,
  });
  const {
    renderPipes,
    renderGround,
    renderTrail,
    renderWorldFx,
    renderBird,
    renderOrbiter,
    renderPathGuide,
    renderFloatingTexts,
    renderScreenClicks,
  } = createPixiGameplayLayer({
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
  });

  let destroyed = false;
  let lastThemeRef: ThemeColors | null = null;
  let cachedNight = 0;
  const cachedCI: ThemeInts = {
    sky: 0,
    bg: 0,
    accent: 0,
    onAccent: 0,
    text: 0,
    text2: 0,
    border: 0,
    success: 0,
    warning: 0,
    danger: 0,
  };

  return {
    backend: 'webgl',

    resize(width: number, height: number, dpr: number): void {
      if (destroyed || !width || !height) return;
      renderer.resize(width, height, dpr);
    },

    render(W: number, H: number, S: SimulationState, C: ThemeColors): void {
      if (destroyed || !W || !H) return;

      if (C !== lastThemeRef) {
        lastThemeRef = C;
        cachedCI.sky = parseColorInt(C.sky);
        cachedCI.bg = parseColorInt(C.bg);
        cachedCI.accent = parseColorInt(C.accent);
        cachedCI.onAccent = parseColorInt(C.onAccent);
        cachedCI.text = parseColorInt(C.text);
        cachedCI.text2 = parseColorInt(C.text2);
        cachedCI.border = parseColorInt(C.border);
        cachedCI.success = parseColorInt(C.success);
        cachedCI.warning = parseColorInt(C.warning);
        cachedCI.danger = parseColorInt(C.danger);
        cachedNight = skyNightFactor(C.sky);
      }
      const CI = cachedCI;

      // Begin sprite pools
      usedTextKeysThisFrame.clear();
      starPool.beginFrame();
      cloudPool.beginFrame();
      plainsGlowPool.beginFrame();
      beatRingPool.beginFrame();
      floatingTextPool.beginFrame();
      fgCloudPool.beginFrame();

      const festive = C.festive ?? 0;

      // Screen-space sky backdrop
      skyBgSprite.position.set(-2, -2);
      skyBgSprite.width = W + 4;
      skyBgSprite.height = H + 4;
      skyBgSprite.tint = CI.sky;

      if (festive > 0.01) {
        festiveHorizonSprite.visible = true;
        festiveHorizonSprite.position.set(-2, H + 2);
        festiveHorizonSprite.scale.set((W + 4) / 4, -(H * 0.58 + 4) / 128);
        festiveHorizonSprite.tint = CI.accent;
        festiveHorizonSprite.alpha = festive * 0.18;
      } else {
        festiveHorizonSprite.visible = false;
      }

      if (S.altitudeRatio > 0.05) {
        altGradSprite.visible = true;
        altGradSprite.position.set(-2, -2);
        altGradSprite.width = W + 4;
        altGradSprite.height = H * 0.78 + 4;
        altGradSprite.tint = CI.accent;
        altGradSprite.alpha = S.altitudeRatio * 0.16;
      } else {
        altGradSprite.visible = false;
      }

      // GPU camera transform
      const cam = getCameraTransform(S.camera, W, H);
      const bounds = getCameraWorldBounds(W, H, cam.zoom, cam.tilt, cam.tx, cam.ty);
      world.position.set(W * 0.5 + cam.tx, H * 0.5 + cam.ty);
      world.pivot.set(W * 0.5, H * 0.5);
      world.rotation = cam.tilt;
      world.scale.set(cam.zoom);

      const night = cachedNight;

      renderSky(W, H, S, CI, night, festive, bounds);
      renderSpeedLines(S, CI);
      renderClouds(H, S, CI);
      renderHills(H, S, CI, bounds);
      renderPlainsScenery(H, S, CI, night, bounds, C.season);

      if (S.mode !== 'ready' && S.level) {
        renderPipes(W, H, S, CI, bounds);
        renderGround(H, S, CI, bounds, C.season);
        renderTrail(H, S, CI);
        renderWorldFx(H, S, CI);
        renderBird(W, H, S, CI, cam.chromaPx);
        renderOrbiter(W, H, S, CI);
        renderPathGuide(W, H, S, CI, bounds);
        renderFloatingTexts(H, S, C);
      } else {
        pipesGfx.clear();
        pathGfx.clear();
        pathEmblemGfx.clear();
        orbiterGfx.clear();
        renderGround(H, S, CI, bounds, C.season);
        renderTrail(H, S, CI);
        renderWorldFx(H, S, CI);
        renderBird(W, H, S, CI, cam.chromaPx);
      }

      // Screen-space overlays & seasonal post-processing
      renderForegroundClouds(W, H, S, CI, night);
      seasonPostFx.renderSeasonPostFx(W, H, S, CI, C.season);
      renderScreenClicks(H, S, CI);

      // Impact / milestone flash
      if (S.camera.flash > 0.01) {
        flashSprite.visible = true;
        flashSprite.position.set(-2, -2);
        flashSprite.width = W + 4;
        flashSprite.height = H + 4;
        flashSprite.tint = resolveColorInt(S.camera.flashColor, CI);
        flashSprite.alpha = Math.min(0.45, S.camera.flash * 0.42);
      } else {
        flashSprite.visible = false;
      }

      // Rhythmic vignette
      if (S.mode === 'play' && (S.fx.beatPulse > 0.02 || S.golden)) {
        vignetteSprite.visible = true;
        vignetteSprite.position.set(-2, -2);
        vignetteSprite.width = W + 4;
        vignetteSprite.height = H + 4;
        vignetteSprite.tint = S.golden ? CI.warning : CI.accent;
        vignetteSprite.alpha = S.fx.beatPulse * 0.14 + (S.golden ? 0.08 : 0);
      } else {
        vignetteSprite.visible = false;
      }

      // Hide unused pooled sprites
      starPool.endFrame();
      cloudPool.endFrame();
      plainsGlowPool.endFrame();
      beatRingPool.endFrame();
      floatingTextPool.endFrame();
      fgCloudPool.endFrame();

      renderer.render(stage);
    },

    destroy(): void {
      if (destroyed) return;
      destroyed = true;
      for (const entry of textTexCache.values()) {
        entry.texture.destroy(true);
      }
      textTexCache.clear();
      tex.circle.destroy(true);
      tex.softGlow.destroy(true);
      tex.dashedRing.destroy(true);
      tex.solidRing.destroy(true);
      tex.altGradient.destroy(true);
      tex.vignette.destroy(true);
      tex.bgCloud.destroy(true);
      tex.fgCloud.destroy(true);
      tex.fgCloudRim.destroy(true);
      tex.checkpointFill.destroy(true);
      tex.checkpointRim.destroy(true);
      stage.destroy({ children: true });
      renderer.destroy();
    },
  };
}
