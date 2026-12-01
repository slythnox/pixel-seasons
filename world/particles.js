/**
 * Object-pooled environmental particle system (falling leaves, summer sparkles,
 * depth-layered winter snowflakes, and atmospheric motes).
 */

import { clamp } from '../core/math.js';
import { rgbCss } from '../core/colour.js';

const MAX_POOL = 380;

const KIND_LEAF = 0;
const KIND_SPARKLE = 1;
const KIND_SNOW = 2;
const KIND_MOTE = 3;

export class ParticlePool {
  constructor() {
    this.pool = new Array(MAX_POOL);
    for (let i = 0; i < MAX_POOL; i++) {
      this.pool[i] = {
        active: false,
        kind: KIND_MOTE,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        depth: 0.5,
        size: 1,
        rot: 0,
        rotSpeed: 0,
        phase: 0,
        flutterFreq: 2,
        flutterAmp: 10,
        life: 0,
        maxLife: 10,
        colorIdx: 0,
        alpha: 1,
      };
    }

    this.activeLimit = MAX_POOL;
    this.spawnAccumulator = 0;
    this.onWaterImpact = null;
  }

  setActiveLimit(limit) {
    this.activeLimit = clamp(limit | 0, 60, MAX_POOL);
  }

  prewarm(virtW, virtH, seasonState) {
    for (let i = 0; i < MAX_POOL; i++) {
      this.pool[i].active = false;
    }
    const target = Math.min(this.activeLimit, Math.round(seasonState.particles.density * (virtW * virtH) / 480));
    for (let i = 0; i < target; i++) {
      this._initParticle(this.pool[i], virtW, virtH, seasonState, true);
    }
  }

  update(dt, time, virtW, virtH, seasonState, windFn) {
    const pCfg = seasonState.particles;
    const totalWeight = pCfg.leafWeight + pCfg.sparkleWeight + pCfg.snowWeight + pCfg.moteWeight;

    const areaScale = clamp((virtW * virtH) / (320 * 180), 0.65, 1.85);
    const desiredCount = Math.min(this.activeLimit, Math.round(pCfg.density * areaScale * 115));

    let activeCount = 0;
    const waterTop = virtH * seasonState.lake.topRatio;
    const waterBottom = virtH * seasonState.lake.bottomRatio;

    for (let i = 0; i < this.activeLimit; i++) {
      const p = this.pool[i];
      if (!p.active) continue;

      p.life += dt;
      if (p.life >= p.maxLife || p.x < -16 || p.x > virtW + 16 || p.y > virtH + 10 || p.y < -20) {
        p.active = false;
        continue;
      }

      activeCount++;
      const wind = windFn(p.x, p.y, time) * pCfg.windInfluence;

      if (p.kind === KIND_LEAF) {
        const flutter = Math.sin(time * p.flutterFreq + p.phase);
        const glide = Math.cos(time * (p.flutterFreq * 0.55) + p.phase) * 0.5;
        p.x += (p.vx + wind * (1.2 + p.depth * 0.8) + flutter * p.flutterAmp) * dt;
        p.y += (p.vy + glide * 4.5) * dt;
        p.rot += (p.rotSpeed + wind * 0.08) * dt;

        if (p.depth > 0.45 && p.y >= waterTop + 8 && p.y <= waterBottom - 4) {
          const centerDist = Math.abs(p.x - virtW * 0.52) / (virtW * 0.36);
          if (centerDist < 1 && Math.abs(p.y - (waterTop + (p.phase % 28))) < 0.7) {
            if (this.onWaterImpact && seasonState.lake.iceAmount < 0.55) {
              this.onWaterImpact(p.x, p.y);
            }
            p.life = p.maxLife;
          }
        }
      } else if (p.kind === KIND_SPARKLE) {
        const driftX = Math.sin(time * 0.9 + p.phase) * 5.5;
        const driftY = Math.cos(time * 1.15 + p.phase * 1.3) * 4.0;
        p.x += (p.vx + wind * 0.35 + driftX) * dt;
        p.y += (p.vy + driftY) * dt;
      } else if (p.kind === KIND_SNOW) {
        const speedScale = 0.45 + p.depth * 0.95;
        const sway = Math.sin(time * (1.1 + p.depth * 1.2) + p.phase) * (5 + p.depth * 7);
        p.x += (p.vx * speedScale + wind * (0.7 + p.depth * 1.1) + sway) * dt;
        p.y += p.vy * speedScale * dt;
      } else {
        p.x += (p.vx + wind * 0.4 + Math.sin(time * 0.8 + p.phase) * 3) * dt;
        p.y += (p.vy + Math.cos(time * 0.7 + p.phase) * 2) * dt;
      }
    }

    if (totalWeight > 0.001 && activeCount < desiredCount) {
      const deficit = desiredCount - activeCount;
      this.spawnAccumulator += Math.min(deficit, 18) * dt * 5.5;
      let toSpawn = this.spawnAccumulator | 0;
      this.spawnAccumulator -= toSpawn;

      for (let i = 0; i < this.activeLimit && toSpawn > 0; i++) {
        if (!this.pool[i].active) {
          this._initParticle(this.pool[i], virtW, virtH, seasonState, false);
          toSpawn--;
        }
      }
    }
  }

  _pickKind(pCfg) {
    const w0 = pCfg.leafWeight;
    const w1 = w0 + pCfg.sparkleWeight;
    const w2 = w1 + pCfg.snowWeight;
    const total = w2 + pCfg.moteWeight;
    if (total <= 0) return KIND_MOTE;

    const r = Math.random() * total;
    if (r < w0) return KIND_LEAF;
    if (r < w1) return KIND_SPARKLE;
    if (r < w2) return KIND_SNOW;
    return KIND_MOTE;
  }

  _initParticle(p, virtW, virtH, seasonState, scatterY) {
    const pCfg = seasonState.particles;
    const kind = this._pickKind(pCfg);
    const depth = 0.22 + Math.random() * 0.78;

    p.active = true;
    p.kind = kind;
    p.depth = depth;
    p.life = 0;
    p.phase = Math.random() * Math.PI * 2;
    p.colorIdx = (Math.random() * 4) | 0;

    if (kind === KIND_LEAF) {
      p.x = Math.random() * (virtW + 24) - 12;
      p.y = scatterY ? Math.random() * (virtH * 0.85) : -4 - Math.random() * 14;
      p.vx = -2 + Math.random() * 8;
      p.vy = 9 + Math.random() * 10 + depth * 6;
      p.size = depth > 0.72 ? 3 : depth > 0.42 ? 2 : 1;
      p.rot = Math.random() * Math.PI * 2;
      p.rotSpeed = (Math.random() < 0.5 ? -1 : 1) * (1.5 + Math.random() * 3.0);
      p.flutterFreq = 1.6 + Math.random() * 2.2;
      p.flutterAmp = 8 + Math.random() * 12;
      p.maxLife = 9 + Math.random() * 7;
      p.alpha = 0.65 + depth * 0.35;
    } else if (kind === KIND_SPARKLE) {
      p.x = Math.random() * virtW;
      p.y = scatterY
        ? virtH * (0.15 + Math.random() * 0.72)
        : virtH * (0.35 + Math.random() * 0.5);
      p.vx = -1.5 + Math.random() * 3;
      p.vy = -1.2 - Math.random() * 2.8;
      p.size = depth > 0.75 ? 2 : 1;
      p.rot = 0;
      p.rotSpeed = 0;
      p.flutterFreq = 2.0 + Math.random() * 2.5;
      p.flutterAmp = 4;
      p.maxLife = 4.5 + Math.random() * 5.0;
      p.alpha = 0.55 + depth * 0.45;
    } else if (kind === KIND_SNOW) {
      p.x = Math.random() * (virtW + 30) - 15;
      p.y = scatterY ? Math.random() * virtH : -3 - Math.random() * 10;
      p.vx = 1 + Math.random() * 4;
      p.vy = 14 + Math.random() * 12;
      p.size = depth > 0.78 ? 2 : 1;
      p.rot = 0;
      p.rotSpeed = 0;
      p.flutterFreq = 1.5;
      p.flutterAmp = 6;
      p.maxLife = 10 + Math.random() * 7;
      p.alpha = 0.4 + depth * 0.58;
    } else {
      p.x = Math.random() * virtW;
      p.y = Math.random() * virtH * 0.85;
      p.vx = -1 + Math.random() * 2;
      p.vy = -0.8 + Math.random() * 1.6;
      p.size = 1;
      p.rot = 0;
      p.rotSpeed = 0;
      p.flutterFreq = 1;
      p.flutterAmp = 2;
      p.maxLife = 5 + Math.random() * 5;
      p.alpha = 0.3 + Math.random() * 0.35;
    }
  }

  render(ctx, time, seasonState, minDepth = 0, maxDepth = 1.01) {
    const pCfg = seasonState.particles;
    const leafColors = pCfg.leafColors;
    const sparkleColor = pCfg.sparkleColor;
    const snowColor = pCfg.snowColor;

    for (let i = 0; i < this.activeLimit; i++) {
      const p = this.pool[i];
      if (!p.active || p.depth < minDepth || p.depth >= maxDepth) continue;

      const lifeRatio = p.life / p.maxLife;
      const fade = lifeRatio < 0.12
        ? lifeRatio / 0.12
        : lifeRatio > 0.82
          ? (1 - lifeRatio) / 0.18
          : 1;
      if (fade <= 0.02) continue;

      const px = Math.round(p.x);
      const py = Math.round(p.y);

      if (p.kind === KIND_LEAF) {
        const rgb = leafColors[p.colorIdx % leafColors.length];
        ctx.fillStyle = rgbCss(rgb, p.alpha * fade);

        const flip = Math.cos(p.rot);
        const tilt = Math.sin(p.rot);
        if (p.size === 1) {
          ctx.fillRect(px, py, 1, 1);
        } else if (p.size === 2) {
          const w = Math.abs(flip) > 0.4 ? 2 : 1;
          const h = Math.abs(tilt) > 0.55 ? 2 : 1;
          ctx.fillRect(px, py, w, h);
        } else {
          const w = Math.abs(flip) > 0.45 ? 3 : 2;
          ctx.fillRect(px, py, w, 1);
          ctx.fillRect(px + (tilt > 0 ? 1 : 0), py + 1, 2, 1);
        }
      } else if (p.kind === KIND_SPARKLE) {
        const twinkle = 0.45 + 0.55 * Math.sin(time * p.flutterFreq + p.phase);
        const alpha = p.alpha * fade * twinkle;
        ctx.fillStyle = rgbCss(sparkleColor, alpha);
        ctx.fillRect(px, py, 1, 1);
        if (p.size > 1 && twinkle > 0.72) {
          ctx.fillStyle = rgbCss(sparkleColor, alpha * 0.38);
          ctx.fillRect(px - 1, py, 3, 1);
          ctx.fillRect(px, py - 1, 1, 3);
        }
      } else if (p.kind === KIND_SNOW) {
        const alpha = p.alpha * fade;
        ctx.fillStyle = rgbCss(snowColor, alpha);
        if (p.size === 1) {
          ctx.fillRect(px, py, 1, 1);
        } else {
          ctx.fillRect(px, py, 2, 2);
          if (p.depth > 0.9) {
            ctx.fillStyle = rgbCss(snowColor, alpha * 0.4);
            ctx.fillRect(px - 1, py, 1, 1);
            ctx.fillRect(px + 2, py + 1, 1, 1);
          }
        }
      } else {
        ctx.fillStyle = rgbCss(sparkleColor, p.alpha * fade * 0.55);
        ctx.fillRect(px, py, 1, 1);
      }
    }
  }
}
