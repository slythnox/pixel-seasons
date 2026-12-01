/**
 * Shared math, deterministic PRNG, easing, and crisp pixel-art geometry primitives.
 */

export function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function easeInOutCubic(t) {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

/**
 * Deterministic 32-bit PRNG for repeatable procedural tree, rock, and foliage layouts.
 */
export function createSeededRandom(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Crisp 1px pixel-art line using Bresenham's algorithm (no blurry anti-aliased strokes).
 */
export function drawPixelLine(ctx, x0, y0, x1, y1, colorCss) {
  let ix0 = Math.round(x0);
  let iy0 = Math.round(y0);
  const ix1 = Math.round(x1);
  const iy1 = Math.round(y1);

  const dx = Math.abs(ix1 - ix0);
  const dy = Math.abs(iy1 - iy0);
  const sx = ix0 < ix1 ? 1 : -1;
  const sy = iy0 < iy1 ? 1 : -1;
  let err = dx - dy;

  ctx.fillStyle = colorCss;
  while (true) {
    ctx.fillRect(ix0, iy0, 1, 1);
    if (ix0 === ix1 && iy0 === iy1) break;
    const e2 = err << 1;
    if (e2 > -dy) {
      err -= dy;
      ix0 += sx;
    }
    if (e2 < dx) {
      err += dx;
      iy0 += sy;
    }
  }
}

/**
 * Pixel-art leafy cluster with optional organic edge ruffling.
 */
export function drawPixelCluster(ctx, cx, cy, rx, ry, seed = 0) {
  const x0 = Math.round(cx);
  const y0 = Math.round(cy);
  const rxi = Math.max(1, Math.round(rx));
  const ryi = Math.max(1, Math.round(ry));

  for (let dy = -ryi; dy <= ryi; dy++) {
    const ny = dy / ryi;
    const ruffle = seed !== 0 ? Math.sin((dy + seed) * 1.45) * 0.12 : 0;
    const span = Math.round(rxi * Math.max(0, Math.sqrt(Math.max(0, 1 - ny * ny)) + ruffle));
    if (span > 0) {
      ctx.fillRect(x0 - span, y0 + dy, span * 2 + 1, 1);
    }
  }
}
