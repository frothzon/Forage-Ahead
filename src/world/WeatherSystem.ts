import Phaser from 'phaser';
import { onSettingsChange, settingsStore, type WeatherDetail } from '../core/GameSettings';
import { isMobileTouchDevice } from '../core/Platform';
import type { BiomeKind } from '../data/islands';
import type { WeatherLightModifier } from './LightingSystem';
import { setGlobalWind } from './WindShader';
import {
  WEATHER_LABELS,
  getCompassLabel,
  periodicPerlinFbm2D,
  rollWeatherForBiome,
  rollWindForDay,
  type WeatherKind,
  type WindState,
} from './weatherRules';

export {
  WEATHER_LABELS,
  getCompassLabel,
  rollWeatherForBiome,
  rollWindForDay,
  type WeatherKind,
  type WindState,
};

interface WeatherParticle {
  x: number;
  y: number;
  speed: number;
  len: number;
  size: number;
  phase: number;
  alpha: number;
}

const CLOUD_SHADOW_TEX_KEY = '_perlin_cloud_shadows';

/**
 * Biome-aware Weather & Wind System:
 * - Invisible clouds casting seamless 2D Gradient Perlin Noise FBM ground shadows
 * - Day-to-day wind strength & direction driving foliage wind shader + ocean waves
 * - Rain streaks, snowflakes, persistent desert haze, and light desert sandstorms
 */
export class WeatherSystem {
  private readonly isMobile: boolean;
  private scene: Phaser.Scene;
  private cloudTile: Phaser.GameObjects.TileSprite;
  private hazeRect: Phaser.GameObjects.Rectangle;
  private precipGfx: Phaser.GameObjects.Graphics;

  public currentBiome: BiomeKind = 'grass';
  public currentDay = 1;
  public weather: WeatherKind = 'sunny';
  public wind: WindState = rollWindForDay(1);

  private manualOverride: WeatherKind | null = null;
  private hazeAlpha = 0;
  private hazeColor = 0xe6ba78;
  private hazeVw = 0;
  private hazeVh = 0;
  private cloudOpacity = 0.20;
  private cloudDriftX = 0;
  private cloudDriftY = 0;
  private lastCamScrollX: number | null = null;
  private lastCamScrollY: number | null = null;
  private particles: WeatherParticle[] = [];
  private precipDirty = false;
  private weatherDetail: WeatherDetail = 'full';
  private unsubSettings?: () => void;
  private destroyed = false;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.isMobile = isMobileTouchDevice();
    this.ensurePerlinCloudTexture();

    const vw = Math.max(320, scene.scale.width);
    const vh = Math.max(200, scene.scale.height);

    // Seamless Perlin-noise cloud shadows drifted across the world (world-space locked)
    this.cloudTile = scene.add
      .tileSprite(0, 0, vw, vh, CLOUD_SHADOW_TEX_KEY)
      .setOrigin(0, 0)
      .setDepth(8800)
      .setAlpha(this.cloudOpacity);

    // Desert / heat atmospheric haze overlay
    this.hazeVw = vw;
    this.hazeVh = vh;
    this.hazeRect = scene.add
      .rectangle(vw / 2, vh / 2, vw, vh, this.hazeColor, 1)
      .setScrollFactor(0)
      .setDepth(8840)
      .setVisible(false);

    // Rain / snow / sandstorm grains
    this.precipGfx = scene.add
      .graphics()
      .setScrollFactor(0)
      .setDepth(8860);

    this.initParticles();
    this.applyWindToWorld();

    this.setWeatherDetail(settingsStore.get().graphics.weatherEffects);
    this.unsubSettings = onSettingsChange((s) => {
      this.setWeatherDetail(s.graphics.weatherEffects);
    });
    scene.events?.once(Phaser.Scenes.Events.SHUTDOWN, this.cleanupSettingsSub, this);
    scene.events?.once(Phaser.Scenes.Events.DESTROY, this.cleanupSettingsSub, this);
  }

  private cleanupSettingsSub(): void {
    if (this.unsubSettings) {
      this.unsubSettings();
      this.unsubSettings = undefined;
    }
  }

  public setWeatherDetail(detail: WeatherDetail): void {
    this.weatherDetail = detail;
    if (this.destroyed) return;
    if (detail === 'off') {
      this.cloudTile.setVisible(false);
      this.hazeRect.setVisible(false);
      this.precipGfx.clear();
      this.precipGfx.setVisible(false);
      this.precipDirty = false;
    } else if (detail === 'reduced') {
      this.cloudTile.setVisible(false);
      this.precipGfx.setVisible(true);
    } else {
      this.cloudTile.setVisible(true);
      this.precipGfx.setVisible(true);
    }
  }

  private ensurePerlinCloudTexture(): void {
    if (this.scene.textures.exists(CLOUD_SHADOW_TEX_KEY)) return;
    const size = 256;
    const tex = this.scene.textures.createCanvas(CLOUD_SHADOW_TEX_KEY, size, size);
    if (!tex) return;
    const ctx = tex.getContext();
    const img = ctx.createImageData(size, size);
    const data = img.data;

    for (let y = 0; y < size; y++) {
      const vNorm = y / size;
      for (let x = 0; x < size; x++) {
        const uNorm = x / size;
        const n = periodicPerlinFbm2D(uNorm, vNorm, 4, 73);
        // Smoothstep threshold into soft organic cloud shadow billows
        const t = Math.max(0, Math.min(1, (n + 0.04) / 0.34));
        const smooth = t * t * (3 - 2 * t);
        const alpha = Math.round(smooth * 96); // up to ~38% shadow opacity when tile alpha = 1
        const i = (y * size + x) * 4;
        data[i] = 10;
        data[i + 1] = 20;
        data[i + 2] = 40;
        data[i + 3] = alpha;
      }
    }

    ctx.putImageData(img, 0, 0);
    tex.refresh();
  }

  private initParticles(): void {
    this.particles = [];
    for (let i = 0; i < 110; i++) {
      this.particles.push({
        x: Math.random() * 1400,
        y: Math.random() * 820,
        speed: 0.75 + Math.random() * 0.6,
        len: 8 + Math.random() * 8,
        size: 1.5 + Math.random() * 2,
        phase: Math.random() * Math.PI * 2,
        alpha: 0.45 + Math.random() * 0.45,
      });
    }
  }

  public applyWindToWorld(): void {
    setGlobalWind(this.wind.strength, this.wind.dirX);
  }

  public setDay(dayNumber: number): void {
    this.currentDay = Math.max(1, dayNumber);
    this.wind = rollWindForDay(this.currentDay);
    this.applyWindToWorld();
    if (!this.manualOverride) {
      this.weather = rollWeatherForBiome(this.currentBiome, this.currentDay);
    }
  }

  public setBiome(biome: BiomeKind): void {
    if (this.currentBiome === biome) return;
    this.currentBiome = biome;
    if (!this.manualOverride) {
      this.weather = rollWeatherForBiome(biome, this.currentDay);
    }
  }

  public setDebugWeather(kind: WeatherKind | 'auto'): void {
    if (kind === 'auto') {
      this.manualOverride = null;
      this.weather = rollWeatherForBiome(this.currentBiome, this.currentDay);
    } else {
      this.manualOverride = kind;
      this.weather = kind;
    }
  }

  public bumpWind(strength?: number): void {
    this.wind = rollWindForDay(this.currentDay + Math.floor(Math.random() * 97) + 1, strength);
    this.applyWindToWorld();
  }

  public getLightModifier(): WeatherLightModifier {
    switch (this.weather) {
      case 'cloudy':
        return { tint: 0xd9e4f2, darknessBoost: 0.14 };
      case 'rain':
        return { tint: 0xb5cae3, darknessBoost: 0.25 };
      case 'snow':
        return { tint: 0xe6f1fc, darknessBoost: 0.12 };
      case 'sandstorm':
        return { tint: 0xedd29f, darknessBoost: 0.16 };
      case 'sunny':
      default:
        return { tint: 0xffffff, darknessBoost: 0 };
    }
  }

  public getStatusLabel(): string {
    const hazeTag = this.currentBiome === 'autumn' && this.weather !== 'sandstorm' ? ' • Hazy' : '';
    const windTier =
      this.wind.strength >= 1.45 ? 'Gale' : this.wind.strength >= 1.05 ? 'Gusty' : this.wind.strength >= 0.7 ? 'Breeze' : 'Calm';
    return `${WEATHER_LABELS[this.weather]}${hazeTag} • Wind ${windTier} ${this.wind.compass}`;
  }

  public update(dtMs: number, nightFactor = 0): void {
    if (this.weatherDetail === 'off') {
      return;
    }

    const dt = Math.min(0.05, dtMs / 1000);
    const vw = Math.max(320, this.scene.scale.width);
    const vh = Math.max(200, this.scene.scale.height);
    const cam = this.scene.cameras.main;
    const camDx = this.lastCamScrollX === null ? 0 : (cam.scrollX - this.lastCamScrollX) * cam.zoom;
    const camDy = this.lastCamScrollY === null ? 0 : (cam.scrollY - this.lastCamScrollY) * cam.zoom;
    this.lastCamScrollX = cam.scrollX;
    this.lastCamScrollY = cam.scrollY;

    // 1. Perlin-Noise Cloud Shadows drifting in world coordinates with wind
    if (this.weatherDetail === 'full') {
      const baseCloudAlpha =
        this.weather === 'cloudy'
          ? 0.72
          : this.weather === 'rain' || this.weather === 'snow' || this.weather === 'sandstorm'
            ? 0.52
            : 0.20;
      const targetCloudAlpha = baseCloudAlpha * (1 - Math.max(0, Math.min(1, nightFactor)) * 0.78);
      this.cloudOpacity += (targetCloudAlpha - this.cloudOpacity) * Math.min(1, dt * 2.5);

      const driftSpeed = 16 * Math.max(0.45, this.wind.strength);
      this.cloudDriftX -= this.wind.dirX * driftSpeed * dt;
      this.cloudDriftY -= this.wind.dirY * driftSpeed * dt;

      const viewW = Math.max(320, Math.ceil(cam.worldView.width) + 8);
      const viewH = Math.max(200, Math.ceil(cam.worldView.height) + 8);
      const vx = cam.worldView.x - 4;
      const vy = cam.worldView.y - 4;

      this.cloudTile.setPosition(vx, vy);
      if (this.cloudTile.width !== viewW || this.cloudTile.height !== viewH) {
        this.cloudTile.setSize(viewW, viewH);
      }
      const worldScale = 1.65;
      this.cloudTile.setTileScale(worldScale, worldScale);
      this.cloudTile.tilePositionX = (vx + this.cloudDriftX) / worldScale;
      this.cloudTile.tilePositionY = (vy + this.cloudDriftY) / worldScale;
      this.cloudTile.setAlpha(this.cloudOpacity);
      if (!this.cloudTile.visible) {
        this.cloudTile.setVisible(true);
      }
    } else if (this.cloudTile.visible) {
      this.cloudTile.setVisible(false);
    }

    // 2. Desert / Volcanic Atmospheric Haze
    let targetHazeAlpha = 0;
    let targetHazeColor = 0xe6ba78;
    if (this.currentBiome === 'autumn') {
      targetHazeColor = 0xe8c382;
      targetHazeAlpha = this.weather === 'sandstorm' ? 0.24 : 0.12;
    } else if (this.currentBiome === 'infernal') {
      targetHazeColor = 0xc95d3e;
      targetHazeAlpha = this.weather === 'sandstorm' ? 0.2 : 0.08;
    } else if (this.weather === 'sandstorm') {
      targetHazeColor = 0xe2bc7e;
      targetHazeAlpha = 0.22;
    }
    const hazeLerp = Math.min(1, dt * 2.5);
    this.hazeAlpha += (targetHazeAlpha - this.hazeAlpha) * hazeLerp;
    if (this.hazeColor !== targetHazeColor) {
      const r1 = (this.hazeColor >> 16) & 0xff;
      const g1 = (this.hazeColor >> 8) & 0xff;
      const b1 = this.hazeColor & 0xff;
      const r2 = (targetHazeColor >> 16) & 0xff;
      const g2 = (targetHazeColor >> 8) & 0xff;
      const b2 = targetHazeColor & 0xff;
      const nr = Math.round(r1 + (r2 - r1) * hazeLerp);
      const ng = Math.round(g1 + (g2 - g1) * hazeLerp);
      const nb = Math.round(b1 + (b2 - b1) * hazeLerp);
      this.hazeColor = (nr << 16) | (ng << 8) | nb;
    }
    if (this.hazeAlpha > 0.01) {
      if (this.hazeVw !== vw || this.hazeVh !== vh) {
        this.hazeVw = vw;
        this.hazeVh = vh;
        this.hazeRect.setSize(vw, vh);
      }
      const shimmer = 1 + Math.sin(this.scene.time.now * 0.0022) * 0.08;
      this.hazeRect
        .setPosition(vw / 2, vh / 2)
        .setScale(1 / cam.zoom)
        .setFillStyle(this.hazeColor, this.hazeAlpha * shimmer)
        .setVisible(true);
    } else if (this.hazeRect.visible) {
      this.hazeRect.setVisible(false);
    }

    // 3. Precipitation (Rain, Snow, Light Sandstorm Grains)
    if (this.weather !== 'rain' && this.weather !== 'snow' && this.weather !== 'sandstorm') {
      if (this.precipDirty) {
        this.precipGfx.clear();
        this.precipDirty = false;
      }
      return;
    }

    this.precipGfx.setPosition(vw / 2, vh / 2).setScale(1 / cam.zoom);
    this.precipGfx.clear();
    this.precipDirty = true;

    const baseCount = this.isMobile
      ? this.weather === 'rain' ? 60 : this.weather === 'sandstorm' ? 50 : 45
      : this.weather === 'rain' ? 105 : this.weather === 'sandstorm' ? 85 : 75;
    const count = this.weatherDetail === 'reduced' ? Math.max(1, Math.floor(baseCount * 0.5)) : baseCount;
    const tSec = this.scene.time.now * 0.001;

    for (let i = 0; i < count; i++) {
      const p = this.particles[i];
      if (this.weather === 'rain') {
        const vx = this.wind.dirX * 150 * this.wind.strength;
        const vy = 440 * p.speed;
        p.x = (((p.x + vx * dt - camDx * 0.85) % vw) + vw) % vw;
        p.y = (((p.y + vy * dt - camDy * 0.85) % vh) + vh) % vh;

        const norm = Math.hypot(vx, vy) || 1;
        const px = p.x - vw / 2;
        const py = p.y - vh / 2;
        const sx = px - (vx / norm) * p.len;
        const sy = py - (vy / norm) * p.len;
        this.precipGfx.lineStyle(1.3, 0xa8d8ff, p.alpha * 0.72);
        this.precipGfx.lineBetween(sx, sy, px, py);
      } else if (this.weather === 'snow') {
        const vx = (this.wind.dirX * 52 * this.wind.strength) + Math.sin(tSec * 2 + p.phase) * 18;
        const vy = 48 * p.speed;
        p.x = (((p.x + vx * dt - camDx * 0.7) % vw) + vw) % vw;
        p.y = (((p.y + vy * dt - camDy * 0.7) % vh) + vh) % vh;
        const s = p.size * 1.7;
        this.precipGfx.fillStyle(0xf5f9ff, p.alpha * 0.88);
        this.precipGfx.fillRect(p.x - vw / 2 - s * 0.5, p.y - vh / 2 - s * 0.5, s, s);
      } else {
        const wx = this.wind.dirX || 0.9;
        const wy = this.wind.dirY * 0.45 + 0.15;
        const spd = 240 * p.speed * Math.max(0.9, this.wind.strength);
        p.x = (((p.x + wx * spd * dt - camDx * 0.8) % vw) + vw) % vw;
        p.y = (((p.y + wy * spd * dt - camDy * 0.8) % vh) + vh) % vh;

        const px = p.x - vw / 2;
        const py = p.y - vh / 2;
        this.precipGfx.lineStyle(1.4, 0xf2d194, p.alpha * 0.55);
        this.precipGfx.lineBetween(px - wx * p.len * 1.4, py - wy * p.len * 1.4, px, py);
        this.precipGfx.fillStyle(0xf7dfb0, p.alpha * 0.75);
        this.precipGfx.fillRect(px - 1.1, py - 1.1, 2.2, 2.2);
      }
    }
  }

  public destroy(): void {
    this.destroyed = true;
    this.cleanupSettingsSub();
    this.scene.events?.off(Phaser.Scenes.Events.SHUTDOWN, this.cleanupSettingsSub, this);
    this.scene.events?.off(Phaser.Scenes.Events.DESTROY, this.cleanupSettingsSub, this);
    this.cloudTile.destroy();
    this.hazeRect.destroy();
    this.precipGfx.destroy();
  }
}
