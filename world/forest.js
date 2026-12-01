/**
 * Procedural multi-layer forest & hero overhanging tree generator/renderer.
 */

import { clamp, createSeededRandom, drawPixelCluster } from '../core/math.js';
import { rgbCss } from '../core/colour.js';

function drawTaperedBranch(ctx, pts, startWidth, endWidth, darkCss, midCss, lightCss, snowAmount, snowCss) {
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const steps = Math.max(4, Math.ceil(Math.hypot(p1.x - p0.x, p1.y - p0.y)));
    for (let s = 0; s <= steps; s++) {
      const segT = s / steps;
      const globalT = (i + segT) / (pts.length - 1);
      const w = Math.max(1, Math.round(startWidth + (endWidth - startWidth) * globalT));
      const x = Math.round(p0.x + (p1.x - p0.x) * segT);
      const y = Math.round(p0.y + (p1.y - p0.y) * segT);
      const half = (w / 2) | 0;

      ctx.fillStyle = darkCss;
      ctx.fillRect(x - half, y - half, w, w);

      if (w >= 3) {
        ctx.fillStyle = midCss;
        ctx.fillRect(x - half, y - half, Math.max(1, w - 1), Math.max(1, w - 1));
      }

      if (w >= 2) {
        ctx.fillStyle = lightCss;
        ctx.fillRect(x - half, y - half, Math.max(1, w - 1), 1);
      }

      if (snowAmount > 0.08 && w >= 2) {
        const snowH = snowAmount > 0.6 && w >= 5 ? 2 : 1;
        ctx.fillStyle = snowCss;
        ctx.fillRect(x - half + 1, y - half - 1, Math.max(1, w - 1), snowH);
      }
    }
  }
}

export class ForestLayer {
  constructor() {
    this.cachedVirtW = 0;
    this.cachedVirtH = 0;
    this.farRidgePts = [];
    this.midFarTrees = [];
    this.midShoreTrees = [];
    this.canopyClustersLeft = [];
    this.canopyClustersRight = [];
  }

  ensureLayout(virtW, virtH) {
    if (this.cachedVirtW === virtW && this.cachedVirtH === virtH) return;
    this.cachedVirtW = virtW;
    this.cachedVirtH = virtH;

    const rand = createSeededRandom(133742);
    const horizonY = Math.round(virtH * 0.56);

    this.farRidgePts = [];
    const ridgeStep = 4;
    for (let x = 0; x <= virtW + ridgeStep; x += ridgeStep) {
      const nx = x / virtW;
      const valleyDip = Math.exp(-Math.pow((nx - 0.56) / 0.24, 2)) * (virtH * 0.065);
      const h =
        Math.sin(nx * 9.5 + 0.4) * (virtH * 0.032) +
        Math.sin(nx * 23.0 + 1.8) * (virtH * 0.015) +
        (rand() - 0.5) * 3;
      this.farRidgePts.push({
        x,
        y: Math.round(horizonY - virtH * 0.095 + valleyDip + h),
      });
    }

    this.midFarTrees = [];
    const farCount = Math.max(26, Math.round(virtW / 9));
    for (let i = 0; i < farCount; i++) {
      const nx = (i + 0.15 + rand() * 0.7) / farCount;
      const coveClear = Math.exp(-Math.pow((nx - 0.56) / 0.14, 2));
      const scale = 1 - coveClear * 0.45;
      this.midFarTrees.push({
        nx,
        baseYRatio: 0.565 + rand() * 0.025,
        height: (12 + rand() * 18) * scale * (virtH / 180),
        width: (6 + rand() * 8) * (virtW / 320),
        isPine: rand() < 0.46,
        toneIdx: (rand() * 3) | 0,
        phase: rand() * Math.PI * 2,
      });
    }

    this.midShoreTrees = [];
    const midCount = Math.max(18, Math.round(virtW / 18));
    for (let i = 0; i < midCount; i++) {
      const nx = (i + 0.2 + rand() * 0.6) / midCount;
      if (nx > 0.41 && nx < 0.70 && rand() < 0.78) continue;

      const isEdge = nx < 0.28 || nx > 0.78;
      const height = (isEdge ? 28 + rand() * 24 : 18 + rand() * 16) * (virtH / 180);
      const width = (isEdge ? 14 + rand() * 11 : 10 + rand() * 8) * (virtW / 320);

      const clusters = [];
      const clusterCount = 4 + ((rand() * 4) | 0);
      for (let c = 0; c < clusterCount; c++) {
        clusters.push({
          ox: (rand() - 0.5) * width * 0.9,
          oy: -height * (0.48 + rand() * 0.45),
          rx: width * (0.35 + rand() * 0.26),
          ry: height * (0.18 + rand() * 0.16),
          tone: 1 + ((rand() * 3) | 0),
        });
      }

      this.midShoreTrees.push({
        nx,
        baseYRatio: 0.58 + (isEdge ? 0.03 + rand() * 0.04 : rand() * 0.02),
        height,
        width,
        isPine: rand() < 0.42,
        clusters,
        phase: rand() * Math.PI * 2,
      });
    }

    this.canopyClustersLeft = [];
    for (let i = 0; i < 62; i++) {
      const t = i / 62;
      const nx = -0.02 + t * 0.54 + (rand() - 0.5) * 0.08;
      const ny = (rand() < 0.55 ? 0.01 + rand() * 0.15 : 0.04 + Math.pow(t, 1.15) * 0.24) + (rand() - 0.5) * 0.06;
      this.canopyClustersLeft.push({
        nx,
        ny: clamp(ny, -0.02, 0.31),
        rx: (8 + rand() * 11) * (virtW / 320),
        ry: (5 + rand() * 7) * (virtH / 180),
        tone: 1 + ((rand() * 3) | 0),
        densityGate: rand() * 0.92,
        phase: rand() * Math.PI * 2,
      });
    }

    this.canopyClustersRight = [];
    for (let i = 0; i < 40; i++) {
      const t = i / 40;
      const nx = 0.66 + t * 0.36 + (rand() - 0.5) * 0.06;
      const ny = 0.01 + (1 - t) * 0.19 + (rand() - 0.5) * 0.08;
      this.canopyClustersRight.push({
        nx,
        ny: clamp(ny, -0.02, 0.28),
        rx: (7 + rand() * 10) * (virtW / 320),
        ry: (5 + rand() * 7) * (virtH / 180),
        tone: 1 + ((rand() * 3) | 0),
        densityGate: rand() * 0.92,
        phase: rand() * Math.PI * 2,
      });
    }
  }

  getSwingAnchors(virtW, virtH, time, seasonState) {
    const swayAmp = seasonState.forest.swayAmp;
    const wSpeed = seasonState.forest.windSpeed;
    const branchSwayX = Math.sin(time * 0.85 * wSpeed) * 0.65 * swayAmp;
    const branchSwayY = Math.cos(time * 1.15 * wSpeed) * 0.4 * swayAmp;

    const leftX = virtW * 0.232 + branchSwayX * 0.65;
    const leftY = virtH * 0.252 + branchSwayY * 0.65;

    const rightX = virtW * 0.295 + branchSwayX * 0.8;
    const rightY = virtH * 0.252 + branchSwayY * 0.8;

    return {
      left: { x: leftX, y: leftY },
      right: { x: rightX, y: rightY },
      branchSwayX,
      branchSwayY,
    };
  }

  renderBackgroundForest(ctx, virtW, virtH, time, seasonState) {
    this.ensureLayout(virtW, virtH);
    const fCfg = seasonState.forest;
    const horizonY = Math.round(virtH * 0.62);

    ctx.fillStyle = rgbCss(fCfg.farRidge);
    ctx.beginPath();
    ctx.moveTo(0, horizonY);
    for (let i = 0; i < this.farRidgePts.length; i++) {
      ctx.lineTo(this.farRidgePts[i].x, this.farRidgePts[i].y);
    }
    ctx.lineTo(virtW, horizonY);
    ctx.closePath();
    ctx.fill();

    const farColors = fCfg.midFarTrees;
    for (let i = 0; i < this.midFarTrees.length; i++) {
      const t = this.midFarTrees[i];
      const sway = Math.sin(time * fCfg.windSpeed + t.phase) * 0.45 * fCfg.swayAmp;
      const x = Math.round(t.nx * virtW + sway);
      const baseY = Math.round(t.baseYRatio * virtH);
      const h = Math.max(6, Math.round(t.height));
      const w = Math.max(4, Math.round(t.width));

      ctx.fillStyle = rgbCss(farColors[t.toneIdx % farColors.length]);
      if (t.isPine) {
        const tiers = 3;
        for (let k = 0; k < tiers; k++) {
          const ty = baseY - Math.round((h * (k + 1)) / tiers);
          const th = Math.round(h / tiers) + 2;
          const tw = Math.round(w * (1 - k * 0.24));
          for (let row = 0; row < th; row++) {
            const span = Math.max(1, Math.round((tw * row) / th));
            ctx.fillRect(x - (span >> 1), ty + row, span, 1);
          }
        }
      } else {
        drawPixelCluster(ctx, x, baseY - h * 0.55, w * 0.55, h * 0.5, i);
      }
    }

    const midPal = fCfg.midShoreTrees;
    const shadowCss = rgbCss(midPal[0]);
    const trunkCss = rgbCss(fCfg.trunkDark);
    const snowAmt = seasonState.ground.snowAmount;
    const snowCss = rgbCss(seasonState.ground.snowColor);
    const sunX = seasonState.sky.sunPos[0] * virtW;

    for (let i = 0; i < this.midShoreTrees.length; i++) {
      const tree = this.midShoreTrees[i];
      const sway = Math.sin(time * 0.95 * fCfg.windSpeed + tree.phase) * 0.7 * fCfg.swayAmp;
      const bx = Math.round(tree.nx * virtW);
      const by = Math.round(tree.baseYRatio * virtH);
      const h = Math.round(tree.height);
      const w = Math.round(tree.width);
      const towardSun = bx < sunX ? 1 : -1;

      const trunkW = Math.max(2, Math.round(w * 0.16));
      ctx.fillStyle = trunkCss;
      ctx.fillRect(bx - (trunkW >> 1), by - Math.round(h * 0.65), trunkW, Math.round(h * 0.68));

      if (tree.isPine) {
        const tiers = 4;
        for (let k = 0; k < tiers; k++) {
          const frac = k / tiers;
          const topY = by - Math.round(h * (0.35 + frac * 0.65));
          const tierH = Math.max(4, Math.round(h * 0.28));
          const tierW = Math.max(4, Math.round(w * (1.1 - frac * 0.65)));

          for (let row = 0; row < tierH; row++) {
            const span = Math.max(1, Math.round((tierW * row) / tierH));
            const lx = bx - (span >> 1) + Math.round(sway * (0.3 + frac * 0.7));
            ctx.fillStyle = shadowCss;
            ctx.fillRect(lx, topY + row, span, 1);

            const litSpan = Math.max(1, Math.round(span * 0.65));
            const litX = towardSun > 0 ? lx + (span - litSpan) : lx;
            ctx.fillStyle = rgbCss(midPal[1 + (k % 2)]);
            ctx.fillRect(litX, topY + row, litSpan, 1);

            if (snowAmt > 0.12 && row < Math.max(1, Math.round(tierH * 0.38 * snowAmt))) {
              ctx.fillStyle = snowCss;
              ctx.fillRect(lx, topY + row, Math.max(1, Math.round(span * 0.85)), 1);
            }
          }
        }
      } else {
        for (let c = 0; c < tree.clusters.length; c++) {
          const cl = tree.clusters[c];
          const cx = bx + cl.ox + sway;
          const cy = by + cl.oy;

          ctx.fillStyle = shadowCss;
          drawPixelCluster(ctx, cx - towardSun * 1.2, cy + 1.5, cl.rx, cl.ry, c + 1);

          const toneIdx = clamp(Math.round(cl.tone), 1, midPal.length - 1);
          ctx.fillStyle = rgbCss(midPal[toneIdx]);
          drawPixelCluster(ctx, cx, cy, cl.rx * 0.92, cl.ry * 0.88, c + 1);

          const hiIdx = clamp(toneIdx + 1, 2, midPal.length - 1);
          ctx.fillStyle = rgbCss(midPal[hiIdx]);
          drawPixelCluster(ctx, cx + towardSun * 1.5, cy - 1.5, cl.rx * 0.56, cl.ry * 0.5, c + 1);

          if (snowAmt > 0.15) {
            ctx.fillStyle = rgbCss(seasonState.ground.snowShadow);
            drawPixelCluster(ctx, cx, cy - cl.ry * 0.38, cl.rx * 0.62 * snowAmt, Math.max(1, cl.ry * 0.26 * snowAmt), c + 1);
            ctx.fillStyle = snowCss;
            drawPixelCluster(ctx, cx + towardSun * 0.6, cy - cl.ry * 0.48, cl.rx * 0.46 * snowAmt, Math.max(1, cl.ry * 0.18 * snowAmt), c + 1);
          }
        }
      }
    }
  }

  renderHeroTrunkBase(ctx, virtW, virtH, seasonState) {
    const fCfg = seasonState.forest;
    const darkBark = rgbCss(fCfg.trunkDark);
    const midBark = rgbCss(fCfg.trunkMid);
    const lightBark = rgbCss(fCfg.trunkLight);
    const baseThick = Math.max(9, Math.round(virtW * 0.048));

    const topY = Math.round(virtH * 0.60);
    const groundY = Math.round(virtH * 0.845);
    const trunkSpan = Math.max(1, groundY - topY);

    for (let y = topY; y <= groundY; y++) {
      const t = (y - topY) / trunkSpan;
      const flare = Math.pow(t, 2.0) * 0.34;
      const cx = Math.round(virtW * (0.079 - t * 0.011));
      const w = Math.max(4, Math.round(baseThick * (0.85 + flare)));
      const lx = cx - (w >> 1);

      ctx.fillStyle = darkBark;
      ctx.fillRect(lx, y, w, 1);

      const midW = Math.max(2, Math.round(w * 0.56));
      ctx.fillStyle = midBark;
      ctx.fillRect(lx + Math.max(1, w - midW - 1), y, midW, 1);

      ctx.fillStyle = lightBark;
      ctx.fillRect(lx + w - 2, y, 1, 1);
      if (w >= 8 && ((y + 1) % 3 !== 0)) {
        ctx.fillRect(lx + Math.round(w * 0.48), y, 1, 1);
      }
    }

    const rTopY = Math.round(virtH * 0.60);
    const rGroundY = Math.round(virtH * 0.86);
    const rSpan = Math.max(1, rGroundY - rTopY);
    const rBaseThick = Math.max(6, Math.round(virtW * 0.034));

    for (let y = rTopY; y <= rGroundY; y++) {
      const t = (y - rTopY) / rSpan;
      const flare = Math.pow(t, 2.0) * 0.28;
      const cx = Math.round(virtW * (0.942 + t * 0.006));
      const w = Math.max(4, Math.round(rBaseThick * (0.85 + flare)));
      const lx = cx - (w >> 1);

      ctx.fillStyle = darkBark;
      ctx.fillRect(lx, y, w, 1);
      ctx.fillStyle = midBark;
      ctx.fillRect(lx + 1, y, Math.max(2, Math.round(w * 0.52)), 1);
      ctx.fillStyle = lightBark;
      ctx.fillRect(lx + 1, y, 1, 1);
    }
  }

  renderForegroundTrees(ctx, virtW, virtH, time, seasonState) {
    this.ensureLayout(virtW, virtH);
    const fCfg = seasonState.forest;
    const darkBark = rgbCss(fCfg.trunkDark);
    const midBark = rgbCss(fCfg.trunkMid);
    const lightBark = rgbCss(fCfg.trunkLight);
    const snowAmt = seasonState.ground.snowAmount;
    const snowCss = rgbCss(seasonState.ground.snowColor);

    const { branchSwayX, branchSwayY } = this.getSwingAnchors(virtW, virtH, time, seasonState);

    const trunkPts = [
      { x: virtW * 0.068, y: virtH * 0.86 },
      { x: virtW * 0.075, y: virtH * 0.68 },
      { x: virtW * 0.088, y: virtH * 0.46 },
      { x: virtW * 0.095 + branchSwayX * 0.25, y: virtH * 0.22 },
      { x: virtW * 0.075 + branchSwayX * 0.35, y: -4 },
    ];
    const baseThick = Math.max(9, Math.round(virtW * 0.048));
    drawTaperedBranch(ctx, trunkPts, baseThick, Math.max(5, Math.round(baseThick * 0.52)),
      darkBark, midBark, lightBark, 0, snowCss);

    const heroBranchPts = [
      { x: virtW * 0.088, y: virtH * 0.32 },
      { x: virtW * 0.165 + branchSwayX * 0.35, y: virtH * 0.265 + branchSwayY * 0.3 },
      { x: virtW * 0.260 + branchSwayX * 0.65, y: virtH * 0.248 + branchSwayY * 0.65 },
      { x: virtW * 0.355 + branchSwayX * 0.92, y: virtH * 0.258 + branchSwayY * 0.92 },
      { x: virtW * 0.445 + branchSwayX * 1.15, y: virtH * 0.235 + branchSwayY * 1.15 },
    ];
    const branchThick = Math.max(5, Math.round(virtW * 0.024));
    drawTaperedBranch(ctx, heroBranchPts, branchThick, Math.max(2, Math.round(branchThick * 0.28)),
      darkBark, midBark, lightBark, snowAmt, snowCss);

    const subTwigPts = [
      { x: virtW * 0.21 + branchSwayX * 0.5, y: virtH * 0.255 + branchSwayY * 0.5 },
      { x: virtW * 0.27 + branchSwayX * 0.7, y: virtH * 0.18 + branchSwayY * 0.7 },
      { x: virtW * 0.33 + branchSwayX * 0.85, y: virtH * 0.14 + branchSwayY * 0.85 },
    ];
    drawTaperedBranch(ctx, subTwigPts, Math.max(3, Math.round(branchThick * 0.45)), 1,
      darkBark, midBark, lightBark, snowAmt, snowCss);

    const rightTrunkPts = [
      { x: virtW * 0.948, y: virtH * 0.88 },
      { x: virtW * 0.942, y: virtH * 0.62 },
      { x: virtW * 0.930, y: virtH * 0.30 },
      { x: virtW * 0.945, y: -4 },
    ];
    drawTaperedBranch(ctx, rightTrunkPts, Math.max(6, Math.round(virtW * 0.034)), Math.max(4, Math.round(virtW * 0.02)),
      darkBark, midBark, lightBark, 0, snowCss);

    const rightBranchPts = [
      { x: virtW * 0.932, y: virtH * 0.30 },
      { x: virtW * 0.865 - branchSwayX * 0.4, y: virtH * 0.22 + branchSwayY * 0.4 },
      { x: virtW * 0.795 - branchSwayX * 0.7, y: virtH * 0.17 + branchSwayY * 0.6 },
    ];
    drawTaperedBranch(ctx, rightBranchPts, Math.max(4, Math.round(virtW * 0.016)), 1,
      darkBark, midBark, lightBark, snowAmt, snowCss);

    this._renderCanopyGroup(ctx, this.canopyClustersLeft, virtW, virtH, time, seasonState, 1);
    this._renderCanopyGroup(ctx, this.canopyClustersRight, virtW, virtH, time, seasonState, -1);
  }

  _renderCanopyGroup(ctx, clusters, virtW, virtH, time, seasonState, sunSide) {
    const fCfg = seasonState.forest;
    const nearPal = fCfg.nearFoliage;
    const shadowCss = rgbCss(nearPal[0]);
    const snowAmt = seasonState.ground.snowAmount;
    const snowCss = rgbCss(seasonState.ground.snowColor);
    const density = fCfg.foliageDensity;

    for (let i = 0; i < clusters.length; i++) {
      const cl = clusters[i];
      if (cl.densityGate > density) continue;

      const swayX = Math.sin(time * 1.15 * fCfg.windSpeed + cl.phase) * 1.2 * fCfg.swayAmp;
      const swayY = Math.cos(time * 0.85 * fCfg.windSpeed + cl.phase) * 0.5 * fCfg.swayAmp;
      const cx = cl.nx * virtW + swayX;
      const cy = cl.ny * virtH + swayY;
      const sizeScale = 0.7 + 0.3 * density;
      const rx = cl.rx * sizeScale;
      const ry = cl.ry * sizeScale;

      ctx.fillStyle = shadowCss;
      drawPixelCluster(ctx, cx - sunSide * 1.5, cy + 2, rx, ry, i + 1);

      const toneIdx = clamp(cl.tone, 1, nearPal.length - 1);
      ctx.fillStyle = rgbCss(nearPal[toneIdx]);
      drawPixelCluster(ctx, cx, cy, rx * 0.9, ry * 0.88, i + 1);

      const hiIdx = clamp(toneIdx + 1, 2, nearPal.length - 1);
      ctx.fillStyle = rgbCss(nearPal[hiIdx]);
      drawPixelCluster(ctx, cx + sunSide * 1.5, cy - 1.5, rx * 0.52, ry * 0.45, i + 1);

      if (snowAmt > 0.14) {
        ctx.fillStyle = snowCss;
        drawPixelCluster(ctx, cx, cy - ry * 0.45, rx * 0.68 * snowAmt, Math.max(1, ry * 0.34 * snowAmt), i + 1);
      }
    }
  }
}
