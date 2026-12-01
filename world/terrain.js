/**
 * Foreground shoreline terrain, dithered turf/snow slopes, faceted boulder clusters,
 * grass tufts, ferns, shoreline reeds, fallen leaves, and swing ground shadow.
 */

import { clamp, createSeededRandom } from '../core/math.js';
import { rgbCss, bayerThreshold } from '../core/colour.js';

export class TerrainLayer {
  constructor() {
    this.cachedW = 0;
    this.cachedH = 0;
    this.grassTufts = [];
    this.reedClusters = [];
    this.fernClusters = [];
    this.fallenLeaves = [];
  }

  ensureLayout(virtW, virtH) {
    if (this.cachedW === virtW && this.cachedH === virtH) return;
    this.cachedW = virtW;
    this.cachedH = virtH;

    const nextRand = createSeededRandom(918273);

    this.grassTufts = [];
    const tuftCount = Math.max(48, Math.round(virtW * 0.22));
    for (let i = 0; i < tuftCount; i++) {
      const side = i < tuftCount * 0.56 ? 0 : 1;
      const nx = side === 0 ? 0.01 + nextRand() * 0.37 : 0.65 + nextRand() * 0.34;
      const bankTop = this.bankHeightAt(nx, virtW, virtH);
      if (bankTop >= virtH - 2) continue;
      const ny = bankTop + 2 + nextRand() * Math.max(2, (virtH - bankTop) * 0.72);

      this.grassTufts.push({
        x: Math.round(nx * virtW),
        y: Math.round(ny),
        h: 3 + ((nextRand() * 3) | 0),
        blades: 2 + ((nextRand() * 2) | 0),
        tone: (nextRand() * 3) | 0,
        phase: nextRand() * Math.PI * 2,
      });
    }

    this.reedClusters = [];
    const reedZones = [0.36, 0.40, 0.43, 0.66, 0.70, 0.75];
    for (let z = 0; z < reedZones.length; z++) {
      const baseNx = reedZones[z] + (nextRand() - 0.5) * 0.02;
      const count = 3 + ((nextRand() * 3) | 0);
      for (let k = 0; k < count; k++) {
        const nx = baseNx + (nextRand() - 0.5) * 0.025;
        const bankTop = this.bankHeightAt(nx, virtW, virtH);
        this.reedClusters.push({
          x: Math.round(nx * virtW),
          y: Math.round(Math.min(virtH - 2, bankTop + 2 + nextRand() * 4)),
          h: 7 + ((nextRand() * 6) | 0),
          lean: (nx < 0.5 ? 1 : -1) * (0.8 + nextRand() * 1.4),
          tone: (nextRand() * 2) | 0,
          hasCattail: nextRand() < 0.45,
          phase: nextRand() * Math.PI * 2,
        });
      }
    }

    this.fernClusters = [];
    const fernPositions = [0.03, 0.07, 0.11, 0.17, 0.87, 0.92, 0.96];
    for (let f = 0; f < fernPositions.length; f++) {
      const nx = fernPositions[f];
      const bankTop = this.bankHeightAt(nx, virtW, virtH);
      this.fernClusters.push({
        x: Math.round(nx * virtW),
        y: Math.round(Math.min(virtH - 3, bankTop + 7 + nextRand() * 6)),
        size: 3 + ((nextRand() * 3) | 0),
        phase: nextRand() * Math.PI * 2,
      });
    }

    this.fallenLeaves = [];
    for (let i = 0; i < 120; i++) {
      const side = i < 72 ? 0 : 1;
      const nx = side === 0 ? nextRand() * 0.43 : 0.65 + nextRand() * 0.34;
      const bankTop = this.bankHeightAt(nx, virtW, virtH);
      if (bankTop >= virtH - 2) continue;
      const ny = bankTop + 1 + nextRand() * Math.max(2, virtH - bankTop - 2);
      this.fallenLeaves.push({
        x: Math.round(nx * virtW),
        y: Math.round(ny),
        colorIdx: (nextRand() * 4) | 0,
      });
    }
  }

  bankHeightAt(nx, virtW, virtH) {
    const rippleContour = Math.sin(nx * 24 + 0.4) * 1.4 + Math.cos(nx * 46) * 0.7;

    if (nx < 0.46) {
      if (nx < 0.32) {
        const shelfT = nx / 0.32;
        return virtH * (0.745 + shelfT * 0.035) + rippleContour;
      }
      const slopeT = clamp((nx - 0.32) / 0.14, 0, 1);
      return virtH * (0.78 + Math.pow(slopeT, 1.35) * 0.23) + rippleContour;
    }

    if (nx > 0.64) {
      const t = clamp((nx - 0.64) / 0.36, 0, 1);
      return virtH * (0.785 + Math.pow(1 - t, 1.45) * 0.225) + rippleContour;
    }

    return virtH + 2;
  }

  render(ctx, virtW, virtH, time, seasonState, forest, swingPose) {
    this.ensureLayout(virtW, virtH);

    const gCfg = seasonState.ground;
    const snowAmt = gCfg.snowAmount;
    const lightCss = rgbCss(snowAmt > 0.35 ? gCfg.snowColor : gCfg.baseLight);
    const midCss = rgbCss(snowAmt > 0.35 ? gCfg.snowShadow : gCfg.baseMid);
    const darkCss = rgbCss(gCfg.baseDark);
    const wetCss = rgbCss(gCfg.shoreWet);

    // 1. Multi-layered painterly terrain with dithered turf/snow slope & wet shoreline edge
    for (let x = 0; x < virtW; x++) {
      const nx = x / virtW;
      const bankY = Math.round(this.bankHeightAt(nx, virtW, virtH));
      if (bankY >= virtH) continue;

      const depth = virtH - bankY;
      ctx.fillStyle = wetCss;
      ctx.fillRect(x, Math.max(0, bankY - 1), 1, 2);

      const crestH = Math.max(2, Math.round(depth * 0.42));
      const midEnd = Math.max(crestH + 2, Math.round(depth * 0.78));

      for (let dy = 1; dy < depth; dy++) {
        const y = bankY + dy;
        if (dy < crestH) {
          const frac = dy / crestH;
          ctx.fillStyle = (frac > 0.55 && bayerThreshold(x, y) < (frac - 0.45) * 1.5) ? midCss : lightCss;
        } else if (dy < midEnd) {
          const frac = (dy - crestH) / Math.max(1, midEnd - crestH);
          ctx.fillStyle = (frac > 0.45 && bayerThreshold(x, y) < (frac - 0.35) * 1.4) ? darkCss : midCss;
        } else {
          ctx.fillStyle = darkCss;
        }
        ctx.fillRect(x, y, 1, 1);
      }
    }

    // 2. Embed foreground trunk collars seamlessly inside the banks
    forest.renderHeroTrunkBase(ctx, virtW, virtH, seasonState);

    const collarY = Math.round(virtH * 0.84);
    ctx.fillStyle = lightCss;
    ctx.fillRect(Math.round(virtW * 0.03), collarY, Math.round(virtW * 0.085), 2);
    ctx.fillRect(Math.round(virtW * 0.91), collarY + 2, Math.round(virtW * 0.07), 2);

    // 3. Soft swing shadow directly on the walkable meadow below the seat
    if (swingPose) {
      const swCx = Math.round((swingPose.seatLX + swingPose.seatRX) * 0.5);
      const swBankY = Math.round(this.bankHeightAt(swCx / virtW, virtW, virtH));
      if (swBankY < virtH - 4) {
        const swRx = Math.max(6, Math.round((swingPose.seatRX - swingPose.seatLX) * 0.58));
        const swRy = 2;
        const swCy = swBankY + 4;
        ctx.fillStyle = rgbCss(gCfg.baseDark, snowAmt > 0.4 ? 0.55 : 0.42);
        for (let dy = -swRy; dy <= swRy; dy++) {
          const span = Math.round(swRx * Math.sqrt(Math.max(0, 1 - (dy / Math.max(1, swRy)) ** 2)));
          ctx.fillRect(swCx - span, swCy + dy, span * 2 + 1, 1);
        }
      }
    }

    // 4. Faceted boulder clusters along cove edges
    this._drawBoulderCluster(ctx, Math.round(virtW * 0.375), Math.round(this.bankHeightAt(0.375, virtW, virtH)) + 2, virtW, virtH, gCfg, 1);
    this._drawBoulderCluster(ctx, Math.round(virtW * 0.72), Math.round(this.bankHeightAt(0.72, virtW, virtH)) + 2, virtW, virtH, gCfg, -1);

    // 5. Fallen autumn leaf litter
    if (gCfg.fallenLeafCarpet > 0.05) {
      const leafColors = seasonState.particles.leafColors;
      for (let i = 0; i < this.fallenLeaves.length; i++) {
        const fl = this.fallenLeaves[i];
        ctx.fillStyle = rgbCss(leafColors[fl.colorIdx % leafColors.length], gCfg.fallenLeafCarpet * 0.85);
        ctx.fillRect(fl.x, fl.y, (i % 3 === 0) ? 2 : 1, 1);
      }
    }

    // 6. Grass tufts, ferns & curving reeds
    const grassPal = gCfg.grassTips;
    const windSpeed = seasonState.forest.windSpeed;
    for (let i = 0; i < this.grassTufts.length; i++) {
      const t = this.grassTufts[i];
      const sway = Math.sin(time * 1.8 * windSpeed + t.phase + t.x * 0.04) * 0.75;
      ctx.fillStyle = rgbCss(grassPal[t.tone % grassPal.length]);
      for (let b = 0; b < t.blades; b++) {
        const spread = (b - (t.blades - 1) * 0.5) * 1.2;
        for (let seg = 0; seg < t.h; seg++) {
          const frac = seg / t.h;
          const bx = Math.round(t.x + spread * frac + sway * frac * frac);
          ctx.fillRect(bx, t.y - seg, 1, 1);
        }
      }
    }

    if (snowAmt < 0.75) {
      const fernCss = rgbCss(grassPal[1], 1 - snowAmt * 0.85);
      const fernHiCss = rgbCss(grassPal[2], 1 - snowAmt * 0.85);
      for (let i = 0; i < this.fernClusters.length; i++) {
        const f = this.fernClusters[i];
        const sway = Math.sin(time * 1.5 * windSpeed + f.phase) * 0.6;
        ctx.fillStyle = fernCss;
        for (let d = -1; d <= 1; d++) {
          for (let s = 1; s <= f.size; s++) {
            const fx = Math.round(f.x + d * s * 0.9 + sway * (s / f.size));
            const fy = Math.round(f.y - s + (s * s) * 0.08);
            ctx.fillRect(fx, fy, 1, 1);
          }
        }
        ctx.fillStyle = fernHiCss;
        ctx.fillRect(f.x, f.y - f.size, 1, 1);
      }
    }

    const cattailCss = rgbCss(seasonState.forest.trunkMid);
    for (let i = 0; i < this.reedClusters.length; i++) {
      const r = this.reedClusters[i];
      const sway = Math.sin(time * 1.9 * windSpeed + r.phase + r.x * 0.05) * 1.3;
      ctx.fillStyle = rgbCss(grassPal[r.tone % grassPal.length]);
      let tipX = r.x;
      let tipY = r.y;
      for (let seg = 0; seg < r.h; seg++) {
        const frac = seg / r.h;
        tipX = Math.round(r.x + (r.lean + sway) * frac * frac);
        tipY = r.y - seg;
        ctx.fillRect(tipX, tipY, 1, 1);
      }
      if (r.hasCattail) {
        ctx.fillStyle = cattailCss;
        ctx.fillRect(tipX, tipY - 1, 1, 2);
      }
    }
  }

  _drawBoulderCluster(ctx, cx, cy, virtW, virtH, gCfg, sunDir) {
    const scaleX = virtW / 320;
    const scaleY = virtH / 180;
    const stones = [
      { ox: 0, oy: 0, rx: 7 * scaleX, ry: 4 * scaleY },
      { ox: -5 * sunDir * scaleX, oy: 1.5 * scaleY, rx: 4.5 * scaleX, ry: 2.8 * scaleY },
      { ox: 5.5 * sunDir * scaleX, oy: 2 * scaleY, rx: 4 * scaleX, ry: 2.5 * scaleY },
    ];

    const darkCss = rgbCss(gCfg.rockDark);
    const lightCss = rgbCss(gCfg.rockLight);
    const wetCss = rgbCss(gCfg.shoreWet);
    const snowCss = rgbCss(gCfg.snowColor);
    const mossCss = rgbCss(gCfg.baseLight);
    const snowAmt = gCfg.snowAmount;

    for (let s = 0; s < stones.length; s++) {
      const st = stones[s];
      const sx = Math.round(cx + st.ox);
      const sy = Math.round(cy + st.oy);
      const rx = Math.max(2, Math.round(st.rx));
      const ry = Math.max(2, Math.round(st.ry));

      for (let dy = -ry; dy <= ry; dy++) {
        const ny = dy / ry;
        const facet = ny < -0.5 ? 0.72 : 1 - ny * ny * 0.65;
        const span = Math.max(1, Math.round(rx * Math.sqrt(Math.max(0, facet))));

        if (dy === ry) {
          ctx.fillStyle = wetCss;
          ctx.fillRect(sx - span, sy + dy, span * 2 + 1, 1);
          continue;
        }

        ctx.fillStyle = darkCss;
        ctx.fillRect(sx - span, sy + dy, span * 2 + 1, 1);

        if (dy < 0) {
          const litW = Math.max(1, Math.round(span * 1.15));
          const litX = sunDir > 0 ? sx - span + (span * 2 + 1 - litW) : sx - span;
          ctx.fillStyle = lightCss;
          ctx.fillRect(litX, sy + dy, litW, 1);
        }

        if (dy <= -ry + 1) {
          if (snowAmt > 0.2) {
            ctx.fillStyle = snowCss;
            ctx.fillRect(sx - span + 1, sy + dy, Math.max(1, span * 2 - 1), 1);
          } else if (s === 0) {
            ctx.fillStyle = mossCss;
            ctx.fillRect(sx - span + 2, sy + dy, Math.max(1, span), 1);
          }
        }
      }
    }
  }
}
