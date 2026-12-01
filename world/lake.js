/**
 * Procedural Lake & Real-Time Water Reflection renderer.
 */

import { clamp } from '../core/math.js';
import { rgbCss, lerpRgbInto } from '../core/colour.js';

const MAX_RIPPLES = 14;
const GLINT_COUNT = 46;

export class LakeLayer {
  constructor() {
    this.reflectionCanvas = document.createElement('canvas');
    this.reflectionCtx = this.reflectionCanvas.getContext('2d', { alpha: false });
    this.cachedW = 0;
    this.cachedH = 0;

    this.ripples = new Array(MAX_RIPPLES);
    for (let i = 0; i < MAX_RIPPLES; i++) {
      this.ripples[i] = {
        active: false,
        x: 0,
        y: 0,
        radius: 1,
        maxRadius: 14,
        age: 0,
        duration: 2.2,
      };
    }

    this.glintSeeds = new Array(GLINT_COUNT);
    for (let i = 0; i < GLINT_COUNT; i++) {
      this.glintSeeds[i] = {
        nx: ((i * 73 + 19) % 100) / 100,
        ny: ((i * 41 + 7) % 100) / 100,
        phase: i * 1.37,
        speed: 1.8 + (i % 5) * 0.55,
      };
    }

    this.nextAmbientRipple = 0.8;
    this._tempRgb = [0, 0, 0];
  }

  ensureBuffer(virtW, virtH) {
    if (this.cachedW !== virtW || this.cachedH !== virtH) {
      this.cachedW = virtW;
      this.cachedH = virtH;
      this.reflectionCanvas.width = virtW;
      this.reflectionCanvas.height = virtH;
      this.reflectionCtx.imageSmoothingEnabled = false;
    }
  }

  spawnRipple(x, y, maxRadius = 12) {
    for (let i = 0; i < MAX_RIPPLES; i++) {
      const r = this.ripples[i];
      if (!r.active) {
        r.active = true;
        r.x = x;
        r.y = y;
        r.radius = 1.5;
        r.maxRadius = maxRadius;
        r.age = 0;
        r.duration = 1.8 + Math.random() * 1.1;
        return;
      }
    }
  }

  update(dt, virtW, virtH, seasonState) {
    const ice = seasonState.lake.iceAmount;
    const lakeTop = virtH * seasonState.lake.topRatio;
    const lakeBottom = virtH * seasonState.lake.bottomRatio;

    if (ice < 0.7) {
      this.nextAmbientRipple -= dt * (0.65 + seasonState.lake.rippleAmp * 0.55);
      if (this.nextAmbientRipple <= 0) {
        this.nextAmbientRipple = 0.7 + Math.random() * 1.4;
        const rx = virtW * (0.28 + Math.random() * 0.48);
        const ry = lakeTop + 6 + Math.random() * Math.max(8, (lakeBottom - lakeTop) * 0.7);
        this.spawnRipple(rx, ry, 8 + Math.random() * 8);
      }
    }

    for (let i = 0; i < MAX_RIPPLES; i++) {
      const r = this.ripples[i];
      if (!r.active) continue;
      r.age += dt;
      if (r.age >= r.duration) {
        r.active = false;
      } else {
        const progress = r.age / r.duration;
        r.radius = 1.5 + progress * r.maxRadius;
      }
    }
  }

  render(sceneCanvas, sceneCtx, virtW, virtH, time, seasonState) {
    this.ensureBuffer(virtW, virtH);
    const lCfg = seasonState.lake;
    const topY = Math.round(virtH * lCfg.topRatio);
    const bottomY = Math.round(virtH * lCfg.bottomRatio);
    const lakeH = Math.max(8, bottomY - topY);

    this.reflectionCtx.drawImage(sceneCanvas, 0, 0, virtW, topY, 0, 0, virtW, topY);

    for (let row = 0; row < lakeH; row++) {
      const t = row / lakeH;
      const y = topY + row;
      if (t < 0.45) {
        lerpRgbInto(lCfg.shallowWater, lCfg.midWater, t / 0.45, this._tempRgb);
      } else {
        lerpRgbInto(lCfg.midWater, lCfg.deepWater, (t - 0.45) / 0.55, this._tempRgb);
      }
      sceneCtx.fillStyle = rgbCss(this._tempRgb);
      sceneCtx.fillRect(0, y, virtW, 1);
    }

    const ice = lCfg.iceAmount;
    const waveScale = lCfg.rippleAmp * (1 - ice * 0.88);
    const rSpeed = lCfg.rippleSpeed;

    sceneCtx.save();
    sceneCtx.globalAlpha = clamp(lCfg.reflectionStrength, 0, 0.95);
    sceneCtx.imageSmoothingEnabled = false;

    for (let row = 0; row < lakeH; row++) {
      const y = topY + row;
      const srcY = Math.max(0, topY - 1 - Math.round(row * 0.88));
      const depthFactor = 0.6 + (row / lakeH) * 1.9;
      const wave1 = Math.sin(row * 0.46 + time * 2.5 * rSpeed) * 1.15;
      const wave2 = Math.cos(row * 0.92 - time * 1.85 * rSpeed) * 0.65;
      const dx = Math.round((wave1 + wave2) * waveScale * depthFactor);

      sceneCtx.drawImage(
        this.reflectionCanvas,
        0, srcY, virtW, 1,
        dx, y, virtW, 1
      );
    }
    sceneCtx.restore();

    for (let row = 0; row < lakeH; row += 2) {
      const y = topY + row;
      const t = row / lakeH;
      const shimmer = Math.sin(row * 0.6 - time * 2.1 * rSpeed);
      if (shimmer > 0.35 && ice < 0.85) {
        const bandAlpha = (shimmer - 0.35) * 0.16 * (1 - ice) * (0.4 + 0.6 * (1 - t));
        sceneCtx.fillStyle = rgbCss(lCfg.shallowWater, bandAlpha);
        sceneCtx.fillRect(0, y, virtW, 1);
      }
    }

    if (ice > 0.02) {
      sceneCtx.fillStyle = rgbCss(lCfg.iceColor, ice * 0.44);
      sceneCtx.fillRect(0, topY, virtW, lakeH);

      sceneCtx.fillStyle = rgbCss(lCfg.iceHighlight, ice * 0.24);
      const streakCount = 7;
      for (let i = 0; i < streakCount; i++) {
        const sy = topY + Math.round(((i + 0.5) / streakCount) * lakeH * 0.85);
        const sx = Math.round(virtW * (0.18 + ((i * 37) % 60) / 100));
        const sw = Math.round(virtW * (0.08 + ((i * 19) % 14) / 100));
        sceneCtx.fillRect(sx, sy, sw, 1);
      }

      if (ice > 0.25) {
        sceneCtx.fillStyle = rgbCss(lCfg.iceHighlight, (ice - 0.25) * 0.42);
        for (let k = 0; k < 5; k++) {
          let cx = Math.round(virtW * (0.24 + k * 0.14));
          let cy = topY + 6 + (k % 3) * 9;
          for (let seg = 0; seg < 14; seg++) {
            sceneCtx.fillRect(cx, cy, 2, 1);
            cx += (seg % 3 === 0 ? -1 : 2) * (k % 2 === 0 ? 1 : -1);
            cy += 1;
            if (cy >= bottomY - 2) break;
          }
        }
      }
    }

    if (ice < 0.85) {
      const rippleVisibility = 1 - ice;
      for (let i = 0; i < MAX_RIPPLES; i++) {
        const r = this.ripples[i];
        if (!r.active) continue;
        const progress = r.age / r.duration;
        const alpha = Math.sin(progress * Math.PI) * 0.36 * rippleVisibility;
        if (alpha <= 0.02) continue;

        const rx = Math.round(r.radius);
        const ry = Math.max(1, Math.round(r.radius * 0.28));
        const cx = Math.round(r.x);
        const cy = Math.round(r.y);

        sceneCtx.fillStyle = rgbCss(lCfg.glintColor, alpha);
        for (let a = -rx; a <= rx; a += 2) {
          const ny = Math.round(ry * Math.sqrt(Math.max(0, 1 - (a / Math.max(1, rx)) ** 2)));
          sceneCtx.fillRect(cx + a, cy + ny, 1, 1);
          sceneCtx.fillRect(cx + a, cy - ny, 1, 1);
        }
      }
    }

    const glintInt = lCfg.glintIntensity;
    if (glintInt > 0.02) {
      const sunX = seasonState.sky.sunPos[0] * virtW;
      for (let i = 0; i < GLINT_COUNT; i++) {
        const g = this.glintSeeds[i];
        const spread = virtW * (0.09 + g.ny * 0.24);
        const gx = Math.round(sunX + (g.nx - 0.5) * 2 * spread + Math.sin(time * 0.9 + g.phase) * 2);
        const gy = Math.round(topY + 2 + g.ny * (lakeH - 6));

        const flicker = Math.sin(time * g.speed + g.phase);
        if (flicker > 0.48) {
          const strength = ((flicker - 0.48) / 0.52) * glintInt;
          sceneCtx.fillStyle = rgbCss(lCfg.glintColor, clamp(strength * 0.92, 0, 1));
          const len = strength > 0.65 ? 3 : strength > 0.35 ? 2 : 1;
          sceneCtx.fillRect(gx - (len >> 1), gy, len, 1);
        }
      }
    }

    sceneCtx.fillStyle = rgbCss(lCfg.deepWater, 0.35);
    sceneCtx.fillRect(0, topY, virtW, 1);
  }
}
