/**
 * Colour processing, palette interpolation, ordered dithering, and season state cloning.
 */

import { clamp } from './math.js';

/** 4x4 Bayer threshold matrix normalized to [0, 1) for crisp pixel-art dithering. */
export const BAYER_4X4 = new Float32Array([
   0 / 16,  8 / 16,  2 / 16, 10 / 16,
  12 / 16,  4 / 16, 14 / 16,  6 / 16,
   3 / 16, 11 / 16,  1 / 16,  9 / 16,
  15 / 16,  7 / 16, 13 / 16,  5 / 16,
]);

export function hexToRgb(hex) {
  const clean = hex.charCodeAt(0) === 35 ? hex.slice(1) : hex;
  const num = parseInt(clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

/**
 * Linearly interpolate between two [r, g, b] arrays in place (zero allocations).
 */
export function lerpRgbInto(c1, c2, t, out) {
  out[0] = (c1[0] + (c2[0] - c1[0]) * t + 0.5) | 0;
  out[1] = (c1[1] + (c2[1] - c1[1]) * t + 0.5) | 0;
  out[2] = (c1[2] + (c2[2] - c1[2]) * t + 0.5) | 0;
  return out;
}

export function rgbCss(rgb, alpha = 1) {
  const r = clamp(rgb[0] | 0, 0, 255);
  const g = clamp(rgb[1] | 0, 0, 255);
  const b = clamp(rgb[2] | 0, 0, 255);
  if (alpha >= 0.999) {
    return `rgb(${r},${g},${b})`;
  }
  return `rgba(${r},${g},${b},${alpha.toFixed(3)})`;
}

export function cloneSeasonState(src) {
  if (Array.isArray(src)) {
    return src.map((item) => cloneSeasonState(item));
  }
  if (src && typeof src === 'object') {
    const copy = {};
    for (const key of Object.keys(src)) {
      copy[key] = cloneSeasonState(src[key]);
    }
    return copy;
  }
  return src;
}

/**
 * Recursively interpolate between two season state objects `from` and `to` into `target`
 * in place so zero per-frame allocations occur during transitions.
 */
export function interpolateSeasonState(from, to, t, target) {
  for (const key of Object.keys(to)) {
    const a = from[key];
    const b = to[key];
    const dst = target[key];

    if (typeof b === 'number') {
      target[key] = a + (b - a) * t;
    } else if (Array.isArray(b)) {
      if (typeof b[0] === 'number') {
        for (let i = 0; i < b.length; i++) {
          dst[i] = (a[i] + (b[i] - a[i]) * t + 0.5) | 0;
        }
      } else {
        for (let i = 0; i < b.length; i++) {
          lerpRgbInto(a[i], b[i], t, dst[i]);
        }
      }
    } else if (b && typeof b === 'object') {
      interpolateSeasonState(a, b, t, dst);
    }
  }
}

export function bayerThreshold(x, y) {
  return BAYER_4X4[((y & 3) << 2) | (x & 3)];
}
