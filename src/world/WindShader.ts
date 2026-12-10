import Phaser from 'phaser';
import { onSettingsChange, settingsStore } from '../core/GameSettings';

interface WindConfig {
  swayPixels: number;
  phase: number;
}

const windConfigs = new WeakMap<Phaser.GameObjects.GameObject, WindConfig>();

let globalWindStrength = 1.0;
let globalWindDirX = 0.8;
let windSwayEnabled = settingsStore.get().graphics.windSway;

onSettingsChange((s) => {
  windSwayEnabled = s.graphics.windSway;
});

export function setWindSwayEnabled(enabled: boolean): void {
  windSwayEnabled = enabled;
}

export function isWindSwayEnabled(): boolean {
  return windSwayEnabled;
}

/**
 * Sets global daily wind parameters applied to every foliage wind shader instance.
 */
export function setGlobalWind(strength: number, dirX: number): void {
  globalWindStrength = Math.max(0.2, Math.min(2.4, strength));
  globalWindDirX = Math.max(-1, Math.min(1, dirX));
}

export const WIND_PIPELINE_KEY = 'WindSwayPipeline';

/**
 * Batched MultiPipeline subclass that applies foliage wind sway directly to the
 * top two vertices of each quad, avoiding per-sprite PostFX FBO binds/blits.
 */
export class WindSwayPipeline extends Phaser.Renderer.WebGL.Pipelines.MultiPipeline {
  constructor(game: Phaser.Game) {
    super({
      game,
      name: WIND_PIPELINE_KEY,
    });
  }

  public override batchQuad(
    gameObject: Phaser.GameObjects.GameObject | null,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    x3: number,
    y3: number,
    u0: number,
    v0: number,
    u1: number,
    v1: number,
    tintTL: number,
    tintTR: number,
    tintBL: number,
    tintBR: number,
    tintEffect: number | boolean,
    texture?: Phaser.Renderer.WebGL.Wrappers.WebGLTextureWrapper,
    unit?: number,
  ): boolean {
    if (windSwayEnabled && gameObject) {
      const cfg = windConfigs.get(gameObject);
      if (cfg) {
        const t = this.game.loop.time * 0.001;
        const gust =
          Math.sin(t * 2.1 + cfg.phase) * 0.72 +
          Math.sin(t * 3.8 + cfg.phase * 1.35) * 0.28 +
          globalWindDirX * 0.35;
        const zoom = gameObject.scene?.cameras?.main?.zoom ?? 1;
        const swayDx = gust * cfg.swayPixels * globalWindStrength * zoom;
        x0 += swayDx;
        x3 += swayDx;
      }
    }

    return super.batchQuad(
      gameObject,
      x0,
      y0,
      x1,
      y1,
      x2,
      y2,
      x3,
      y3,
      u0,
      v0,
      u1,
      v1,
      tintTL,
      tintTR,
      tintBL,
      tintBR,
      tintEffect,
      texture,
      unit,
    );
  }
}

const hookedPipelines = new WeakSet<object>();

export function ensureWindPipelineRegistered(scene: Phaser.Scene): boolean {
  const renderer = scene.game.renderer;
  if (!(renderer instanceof Phaser.Renderer.WebGL.WebGLRenderer)) return false;
  const multi = renderer.pipelines.MULTI_PIPELINE;
  if (multi && !hookedPipelines.has(multi)) {
    hookedPipelines.add(multi);
    const origBatchQuad = multi.batchQuad.bind(multi);
    multi.batchQuad = function (
      gameObject: Phaser.GameObjects.GameObject | null,
      x0: number,
      y0: number,
      x1: number,
      y1: number,
      x2: number,
      y2: number,
      x3: number,
      y3: number,
      u0: number,
      v0: number,
      u1: number,
      v1: number,
      tintTL: number,
      tintTR: number,
      tintBL: number,
      tintBR: number,
      tintEffect: number | boolean,
      texture?: Phaser.Renderer.WebGL.Wrappers.WebGLTextureWrapper,
      unit?: number,
    ): boolean {
      if (windSwayEnabled && gameObject) {
        const cfg = (gameObject as unknown as { _windCfg?: WindConfig })._windCfg;
        if (cfg) {
          const t = this.game.loop.time * 0.001;
          const gust =
            Math.sin(t * 2.1 + cfg.phase) * 0.72 +
            Math.sin(t * 3.8 + cfg.phase * 1.35) * 0.28 +
            globalWindDirX * 0.35;
          const zoom = gameObject.scene?.cameras?.main?.zoom ?? 1;
          const swayDx = gust * cfg.swayPixels * globalWindStrength * zoom;
          x0 += swayDx;
          x3 += swayDx;
        }
      }
      return origBatchQuad(
        gameObject,
        x0,
        y0,
        x1,
        y1,
        x2,
        y2,
        x3,
        y3,
        u0,
        v0,
        u1,
        v1,
        tintTL,
        tintTR,
        tintBL,
        tintBR,
        tintEffect,
        texture,
        unit,
      );
    };
  }
  return true;
}

/**
 * Applies batched WebGL wind sway directly inside Phaser's default MultiPipeline
 * so swaying foliage shares the exact same WebGL batch as terrain, rocks, and characters
 * with zero pipeline switches or batch flushes.
 */
export function applyWindShader(
  target: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite,
  swayPixels: number,
  phase: number,
): void {
  if (!ensureWindPipelineRegistered(target.scene)) return;
  const cfg: WindConfig = { swayPixels, phase };
  windConfigs.set(target, cfg);
  (target as unknown as { _windCfg?: WindConfig })._windCfg = cfg;
}
