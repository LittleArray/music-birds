import { createPixiRenderer } from './pixiRenderer';
import { drawGameFrame } from './renderer';
import type { SimulationState, ThemeColors } from './types';

export type RendererBackendKind = 'webgl' | 'canvas2d';

export interface GameRenderer {
  readonly backend: RendererBackendKind;
  resize(width: number, height: number, dpr: number): void;
  render(width: number, height: number, state: SimulationState, colors: ThemeColors): void;
  destroy(): void;
}

function createCanvas2DRenderer(
  canvas: HTMLCanvasElement,
  initW: number,
  initH: number,
  initDpr: number,
): GameRenderer | null {
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const applySize = (w: number, h: number, dpr: number): void => {
    canvas.width = Math.max(1, Math.round(w * dpr));
    canvas.height = Math.max(1, Math.round(h * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  applySize(initW, initH, initDpr);

  return {
    backend: 'canvas2d',
    resize(width: number, height: number, dpr: number): void {
      if (!width || !height) return;
      applySize(width, height, dpr);
    },
    render(width: number, height: number, state: SimulationState, colors: ThemeColors): void {
      if (!width || !height) return;
      drawGameFrame(ctx, width, height, state, colors);
    },
    destroy(): void {
      // Canvas 2D context needs no explicit teardown
    },
  };
}

/**
 * Initializes the PixiJS WebGL renderer first for maximum GPU performance and headroom,
 * automatically falling back to Canvas 2D when WebGL is unavailable.
 */
export async function createGameRenderer(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
  dpr: number,
): Promise<GameRenderer | null> {
  try {
    return await createPixiRenderer(canvas, width, height, dpr);
  } catch (err) {
    console.warn('[flying-birds] WebGL renderer unavailable, falling back to Canvas 2D:', err);
    return createCanvas2DRenderer(canvas, width, height, dpr);
  }
}
