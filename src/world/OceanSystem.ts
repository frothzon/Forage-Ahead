import Phaser from 'phaser';
import type { WindState } from './WeatherSystem';

const OCEAN_RT_KEY = '_ocean_rt';

const OCEAN_FRAG_SHADER = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif

uniform vec2 resolution;
uniform float uTime;
uniform vec2 uCamPos;
uniform vec2 uCamSize;
uniform vec2 uWindDir;
uniform vec2 uWindPerp;
uniform float uWindSpeed;
uniform float uNightFactor;
uniform float uDayVis;

void main() {
  vec2 screenUv = vec2(gl_FragCoord.x / max(1.0, resolution.x), 1.0 - gl_FragCoord.y / max(1.0, resolution.y));
  vec2 worldPos = uCamPos + screenUv * uCamSize;

  // Subtle low-frequency swell tinting behind the cellular water pattern
  float swell = sin(dot(worldPos, uWindDir) * 0.022 - uTime * (0.65 + uWindSpeed * 0.45)) * 0.5
              + cos(dot(worldPos, uWindPerp) * 0.018 + uTime * 0.4) * 0.5;
  vec3 baseWater = vec3(0.19215686, 0.66274510, 0.93333333);
  vec3 deepWater = vec3(0.125, 0.505, 0.785);
  vec3 col = mix(deepWater, baseWater, smoothstep(-0.85, 0.85, swell));

  // Shadertoy cellular water wave/foam network (world-locked so it doesn't swim with camera)
  mat3 m = mat3(
    vec3(-2.0, -1.0, 0.0),
    vec3(3.0, -1.0, 1.0),
    vec3(1.0, -1.0, -1.0)
  );
  vec2 waterUv = (worldPos + uWindDir * (uTime * 4.5 * uWindSpeed)) / 180.0;
  vec4 k = vec4(uTime * 0.8);
  k.xy = waterUv * 7.0;
  float val1 = length(0.5 - fract(k.xyw *= m * 0.5));
  float val2 = length(0.5 - fract(k.xyw *= m * 0.2));
  float val3 = length(0.5 - fract(k.xyw *= m * 0.5));
  float cellMin = min(min(val1, val2), val3);
  float c2 = cellMin * cellMin;
  float surfaceNet = (c2 * c2 * c2 * cellMin) * 3.0;

  // Additional deeper underwater caustics layer
  vec2 subUv = (worldPos - uWindPerp * (uTime * 3.0)) / 135.0;
  vec4 k2 = vec4(uTime * 0.52 + 3.7);
  k2.xy = subUv * 5.5;
  float s1 = length(0.5 - fract(k2.xyw *= m * 0.5));
  float s2 = length(0.5 - fract(k2.xyw *= m * 0.2));
  float subMin = min(s1, s2);
  float subPow = subMin * subMin * subMin * subMin * subMin;
  float extraCaustic = subPow * 1.4;

  // Combine deeper cyan caustics + bright surface cellular highlights, dimmed softly at night
  col += vec3(0.14, 0.44, 0.56) * extraCaustic * uDayVis;
  col += vec3(surfaceNet) * (0.95 - uNightFactor * 0.35);

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

interface WaterRipple {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
  ageMs: number;
  lifeMs: number;
}

interface SplashDroplet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  z: number;
  vz: number;
  color: number;
  size: number;
  ageMs: number;
  lifeMs: number;
}

/**
 * Renders dynamic ocean wave patterns aligned with the active wind vector,
 * animated underwater caustics, specular wave glints, and fishing splash effects.
 */
export class OceanSystem {
  private scene: Phaser.Scene;
  private shaderObj?: Phaser.GameObjects.Shader;
  private oceanImg?: Phaser.GameObjects.Image;
  private fallbackGfx?: Phaser.GameObjects.Graphics;
  private rippleGfx: Phaser.GameObjects.Graphics;
  private splashGfx: Phaser.GameObjects.Graphics;

  private ripples: WaterRipple[] = [];
  private droplets: SplashDroplet[] = [];
  private ripplesDirty = false;
  private dropletsDirty = false;

  private lastRtW = -1;
  private lastRtH = -1;
  private lastFallbackW = -1;
  private lastFallbackH = -1;
  private lastCamSizeX = -1;
  private lastCamSizeY = -1;
  private lastWindX = NaN;
  private lastWindY = NaN;
  private lastWindSpeed = NaN;
  private lastNightFactor = NaN;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;

    const w = Math.max(320, scene.scale.width);
    const h = Math.max(200, scene.scale.height);

    if (scene.game.renderer instanceof Phaser.Renderer.WebGL.WebGLRenderer) {
      const rtW = Math.max(160, Math.ceil(w * 0.5));
      const rtH = Math.max(100, Math.ceil(h * 0.5));
      this.createShaderTarget(rtW, rtH);
      this.oceanImg = scene.add
        .image(w / 2, h / 2, OCEAN_RT_KEY)
        .setOrigin(0.5, 0.5)
        .setFlipY(true)
        .setScrollFactor(0)
        .setDepth(0.35);
    } else {
      this.fallbackGfx = scene.add.graphics().setScrollFactor(0).setDepth(0.35);
    }

    this.rippleGfx = scene.add.graphics().setDepth(0.85);
    this.splashGfx = scene.add.graphics().setDepth(5200);
  }

  private createShaderTarget(rtW: number, rtH: number): void {
    this.shaderObj?.destroy();
    if (this.scene.textures.exists(OCEAN_RT_KEY)) {
      this.scene.textures.remove(OCEAN_RT_KEY);
    }
    const baseShader = new Phaser.Display.BaseShader('ocean_waves', OCEAN_FRAG_SHADER, undefined, {
      uTime: { type: '1f', value: 0 },
      uCamPos: { type: '2f', value: { x: 0, y: 0 } },
      uCamSize: { type: '2f', value: { x: 512, y: 288 } },
      uWindDir: { type: '2f', value: { x: 0.9701, y: 0.2425 } },
      uWindPerp: { type: '2f', value: { x: -0.2425, y: 0.9701 } },
      uWindSpeed: { type: '1f', value: 1 },
      uNightFactor: { type: '1f', value: 0 },
      uDayVis: { type: '1f', value: 1 },
    });
    this.shaderObj = this.scene.add
      .shader(baseShader, rtW / 2, rtH / 2, rtW, rtH)
      .setOrigin(0.5, 0.5);
    this.shaderObj.setUniform('resolution.value.x', rtW);
    this.shaderObj.setUniform('resolution.value.y', rtH);
    this.shaderObj.setRenderToTexture(OCEAN_RT_KEY);
    const rtTex = this.scene.textures.get(OCEAN_RT_KEY);
    rtTex?.setFilter(Phaser.Textures.FilterMode.LINEAR);
    this.lastRtW = rtW;
    this.lastRtH = rtH;
    this.lastCamSizeX = -1;
    this.lastCamSizeY = -1;
    this.lastWindX = NaN;
    this.lastWindY = NaN;
    this.lastWindSpeed = NaN;
    this.lastNightFactor = NaN;
  }

  public spawnRipple(x: number, y: number, maxRadius = 10, alpha = 0.5): void {
    if (this.ripples.length > 64) return;
    this.ripples.push({
      x,
      y,
      radius: 2,
      maxRadius,
      alpha,
      ageMs: 0,
      lifeMs: 780,
    });
  }

  public spawnSplash(x: number, y: number, intensity = 1): void {
    const ringCount = intensity >= 1.2 ? 3 : 2;
    for (let i = 0; i < ringCount; i++) {
      this.ripples.push({
        x,
        y,
        radius: 2 + i * 2.5,
        maxRadius: (11 + i * 4.5) * Math.max(0.75, intensity),
        alpha: 0.85 - i * 0.16,
        ageMs: -i * 110,
        lifeMs: 680 + i * 140,
      });
    }

    const drops = Math.round(7 * intensity);
    for (let i = 0; i < drops; i++) {
      const ang = (Math.PI * 2 * i) / drops + (Math.random() - 0.5) * 0.45;
      const hSpd = 12 + Math.random() * 24 * intensity;
      this.droplets.push({
        x,
        y,
        vx: Math.cos(ang) * hSpd,
        vy: Math.sin(ang) * hSpd * 0.55,
        z: 1,
        vz: 48 + Math.random() * 36 * intensity,
        color: i % 2 === 0 ? 0xe0f7ff : 0x8be4ff,
        size: intensity >= 1.2 ? 1.8 : 1.35,
        ageMs: 0,
        lifeMs: 360 + Math.random() * 180,
      });
    }
  }

  public update(dtMs: number, wind: WindState, nightFactor: number): void {
    const dt = Math.min(0.05, dtMs / 1000);
    const tSec = this.scene.time.now * 0.001;
    const cam = this.scene.cameras.main;
    const vw = Math.max(320, this.scene.scale.width);
    const vh = Math.max(200, this.scene.scale.height);

    if (this.shaderObj && this.oceanImg) {
      const rtW = Math.max(160, Math.ceil(vw * 0.5));
      const rtH = Math.max(100, Math.ceil(vh * 0.5));
      if (rtW !== this.lastRtW || rtH !== this.lastRtH) {
        this.createShaderTarget(rtW, rtH);
        this.oceanImg.setTexture(OCEAN_RT_KEY);
      }
      this.oceanImg
        .setPosition(vw / 2, vh / 2)
        .setScale(vw / (rtW * cam.zoom), vh / (rtH * cam.zoom));

      this.shaderObj.setUniform('uTime.value', tSec);
      this.shaderObj.setUniform('uCamPos.value.x', cam.worldView.x);
      this.shaderObj.setUniform('uCamPos.value.y', cam.worldView.y);
      if (cam.worldView.width !== this.lastCamSizeX) {
        this.lastCamSizeX = cam.worldView.width;
        this.shaderObj.setUniform('uCamSize.value.x', cam.worldView.width);
      }
      if (cam.worldView.height !== this.lastCamSizeY) {
        this.lastCamSizeY = cam.worldView.height;
        this.shaderObj.setUniform('uCamSize.value.y', cam.worldView.height);
      }
      if (wind.dirX !== this.lastWindX || wind.dirY !== this.lastWindY) {
        this.lastWindX = wind.dirX;
        this.lastWindY = wind.dirY;
        const len = Math.hypot(wind.dirX, wind.dirY);
        const nx = len > 0.001 ? wind.dirX / len : 0.9701425;
        const ny = len > 0.001 ? wind.dirY / len : 0.2425356;
        this.shaderObj.setUniform('uWindDir.value.x', nx);
        this.shaderObj.setUniform('uWindDir.value.y', ny);
        this.shaderObj.setUniform('uWindPerp.value.x', -ny);
        this.shaderObj.setUniform('uWindPerp.value.y', nx);
      }
      if (wind.strength !== this.lastWindSpeed) {
        this.lastWindSpeed = wind.strength;
        this.shaderObj.setUniform('uWindSpeed.value', wind.strength);
      }
      if (nightFactor !== this.lastNightFactor) {
        this.lastNightFactor = nightFactor;
        this.shaderObj.setUniform('uNightFactor.value', nightFactor);
        this.shaderObj.setUniform('uDayVis.value', 1.0 - nightFactor * 0.42);
      }
    } else if (this.fallbackGfx) {
      if (vw !== this.lastFallbackW || vh !== this.lastFallbackH) {
        this.lastFallbackW = vw;
        this.lastFallbackH = vh;
        this.fallbackGfx.clear();
        this.fallbackGfx.fillStyle(0x2d7798, 1);
        this.fallbackGfx.fillRect(0, 0, vw, vh);
      }
    }

    if (this.ripples.length > 0 || this.ripplesDirty) {
      this.rippleGfx.clear();
      this.ripplesDirty = this.ripples.length > 0;
      for (let i = this.ripples.length - 1; i >= 0; i--) {
        const rp = this.ripples[i];
        rp.ageMs += dtMs;
        if (rp.ageMs < 0) continue;
        if (rp.ageMs >= rp.lifeMs) {
          this.ripples.splice(i, 1);
          continue;
        }
        const p = rp.ageMs / rp.lifeMs;
        const curR = rp.radius + (rp.maxRadius - rp.radius) * p;
        const a = rp.alpha * (1 - p);
        this.rippleGfx.lineStyle(1.2, 0xcff7ff, a);
        this.rippleGfx.strokeEllipse(rp.x, rp.y, curR * 2, curR * 1.15);
      }
      if (this.ripples.length > 0) this.ripplesDirty = true;
    }

    if (this.droplets.length > 0 || this.dropletsDirty) {
      this.splashGfx.clear();
      this.dropletsDirty = this.droplets.length > 0;
      for (let i = this.droplets.length - 1; i >= 0; i--) {
        const d = this.droplets[i];
        d.ageMs += dtMs;
        if (d.ageMs >= d.lifeMs) {
          this.droplets.splice(i, 1);
          continue;
        }
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        d.vz -= 165 * dt;
        d.z = Math.max(0, d.z + d.vz * dt);
        const a = 1 - d.ageMs / d.lifeMs;
        this.splashGfx.fillStyle(d.color, a);
        this.splashGfx.fillCircle(d.x, d.y - d.z, d.size);
      }
      if (this.droplets.length > 0) this.dropletsDirty = true;
    }
  }

  public destroy(): void {
    this.oceanImg?.destroy();
    this.shaderObj?.destroy();
    if (this.scene.textures.exists(OCEAN_RT_KEY)) {
      this.scene.textures.remove(OCEAN_RT_KEY);
    }
    this.fallbackGfx?.destroy();
    this.rippleGfx.destroy();
    this.splashGfx.destroy();
  }
}
