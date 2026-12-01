/**
 * Atmospheric sky, glowing sun/moon disc, drifting clouds, shore mist,
 * diagonal volumetric light rays, and subtle edge vignette.
 */

import { clamp } from '../core/math.js';
import { rgbCss, lerpRgbInto, bayerThreshold } from '../core/colour.js';

export class SkyLayer {
  constructor() {
    this.clouds = [
      { nx: 0.16, ny: 0.16, w: 34, h: 6, speed: 0.008 },
      { nx: 0.48, ny: 0.12, w: 46, h: 7, speed: 0.0055 },
      { nx: 0.78, ny: 0.20, w: 30, h: 5, speed: 0.009 },
    ];
    this._rgbA = [0, 0, 0];
    this._rgbB = [0, 0, 0];
  }

  renderSky(ctx, virtW, virtH, time, seasonState) {
    const sky = seasonState.sky;
    const stops = sky.stops;
    const skyH = Math.round(virtH * seasonState.lake.topRatio) + 2;
    const bandSize = 2;

    for (let y = 0; y < skyH; y += bandSize) {
      const t = clamp(y / skyH, 0, 0.999);
      const scaled = t * (stops.length - 1);
      const idx = scaled | 0;
      const localT = scaled - idx;

      const c0 = stops[idx];
      const c1 = stops[Math.min(stops.length - 1, idx + 1)];

      const quantSteps = 5;
      const q = localT * quantSteps;
      const qIdx = q | 0;
      const frac = q - qIdx;

      lerpRgbInto(c0, c1, qIdx / quantSteps, this._rgbA);
      lerpRgbInto(c0, c1, Math.min(1, (qIdx + 1) / quantSteps), this._rgbB);

      if (frac > 0.22 && frac < 0.78) {
        ctx.fillStyle = rgbCss(this._rgbA);
        ctx.fillRect(0, y, virtW, bandSize);
        ctx.fillStyle = rgbCss(this._rgbB);
        const stepX = frac > 0.5 ? 2 : 3;
        for (let x = (y & 2); x < virtW; x += stepX) {
          if (bayerThreshold(x, y) < frac) {
            ctx.fillRect(x, y, 1, bandSize);
          }
        }
      } else {
        ctx.fillStyle = rgbCss(frac >= 0.5 ? this._rgbB : this._rgbA);
        ctx.fillRect(0, y, virtW, bandSize);
      }
    }

    const sunX = Math.round(sky.sunPos[0] * virtW);
    const sunY = Math.round(sky.sunPos[1] * virtH);
    const baseR = Math.round(sky.sunRadius * (virtH / 180));

    const haloRadii = [baseR * 2.7, baseR * 1.85, baseR * 1.25];
    const haloAlphas = [0.10, 0.18, 0.34];
    for (let h = 0; h < haloRadii.length; h++) {
      const r = Math.max(2, Math.round(haloRadii[h]));
      ctx.fillStyle = rgbCss(sky.sunGlow, haloAlphas[h]);
      for (let dy = -r; dy <= r; dy++) {
        const span = Math.round(Math.sqrt(Math.max(0, r * r - dy * dy)));
        ctx.fillRect(sunX - span, sunY + dy, span * 2 + 1, 1);
      }
    }

    const coreR = Math.max(2, Math.round(baseR * 0.65));
    ctx.fillStyle = rgbCss(sky.sunCore);
    for (let dy = -coreR; dy <= coreR; dy++) {
      const span = Math.round(Math.sqrt(Math.max(0, coreR * coreR - dy * dy)));
      ctx.fillRect(sunX - span, sunY + dy, span * 2 + 1, 1);
    }

    ctx.fillStyle = rgbCss(sky.cloudColor, sky.cloudAlpha);
    for (let i = 0; i < this.clouds.length; i++) {
      const c = this.clouds[i];
      const cx = Math.round((((c.nx + time * c.speed) % 1.25) - 0.12) * virtW);
      const cy = Math.round(c.ny * virtH);
      const w = Math.round(c.w * (virtW / 320));
      const h = Math.max(2, Math.round(c.h * (virtH / 180)));

      ctx.fillRect(cx - (w >> 1), cy, w, Math.max(1, h >> 1));
      ctx.fillRect(cx - (w >> 2), cy - Math.max(1, h >> 1), Math.round(w * 0.56), Math.max(1, h >> 1));
      ctx.fillRect(cx - Math.round(w * 0.1), cy - h + 1, Math.round(w * 0.28), 2);
    }
  }

  renderShoreMist(ctx, virtW, virtH, time, seasonState) {
    const sky = seasonState.sky;
    if (sky.mistAlpha <= 0.01) return;
    const topY = Math.round(virtH * seasonState.lake.topRatio) - 5;

    for (let band = 0; band < 4; band++) {
      const y = topY + band * 2;
      const shift = Math.sin(time * 0.35 + band * 1.4) * 6;
      const alpha = sky.mistAlpha * (1 - band * 0.2);
      ctx.fillStyle = rgbCss(sky.mistColor, alpha);
      ctx.fillRect(Math.round(virtW * 0.12 + shift), y, Math.round(virtW * 0.76), 2);
    }
  }

  renderAtmosphericLighting(ctx, virtW, virtH, time, seasonState) {
    const sky = seasonState.sky;
    const strength = sky.rayStrength;
    if (strength <= 0.02) return;

    const sunX = sky.sunPos[0] * virtW;
    const sunY = sky.sunPos[1] * virtH;

    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const rayAngles = [-0.48, -0.18, 0.14, 0.42];
    for (let i = 0; i < rayAngles.length; i++) {
      const pulse = 0.72 + 0.28 * Math.sin(time * 0.6 + i * 1.7);
      const alpha = strength * 0.13 * pulse;
      ctx.fillStyle = rgbCss(sky.sunGlow, alpha);

      const spread = virtW * 0.12;
      const targetX = sunX + rayAngles[i] * virtW * 0.65;
      const targetY = virtH * 0.84;

      ctx.beginPath();
      ctx.moveTo(sunX - 2, sunY);
      ctx.lineTo(sunX + 2, sunY);
      ctx.lineTo(targetX + spread, targetY);
      ctx.lineTo(targetX - spread * 0.7, targetY);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  renderVignette(ctx, virtW, virtH, seasonState) {
    const v = seasonState.lighting.vignetteStrength;
    if (v <= 0.01) return;

    ctx.fillStyle = `rgba(4, 6, 10, ${(v * 0.32).toFixed(3)})`;
    ctx.fillRect(0, 0, virtW, 3);
    ctx.fillRect(0, virtH - 4, virtW, 4);
    ctx.fillRect(0, 0, 3, virtH);
    ctx.fillRect(virtW - 3, 0, 3, virtH);
  }
}
