/**
 * Procedural Halftone / LED Dot-Matrix rendering layer.
 *
 * - Uniformly distributed circular dots on a consistent grid (`dotSpacing`)
 * - Dot radius modulated continuously by underlying scene brightness
 * - Precomputed 32-level anti-aliased circular sprite masks stamped into a reusable Uint32Array
 */

const LEVELS = 32;

export class HalftoneLayer {
  constructor() {
    this.htCanvas = document.createElement('canvas');
    this.htCtx = this.htCanvas.getContext('2d', { alpha: false });

    this.sampleCanvas = document.createElement('canvas');
    this.sampleCtx = this.sampleCanvas.getContext('2d', { willReadFrequently: true });

    this.htW = 0;
    this.htH = 0;
    this.cols = 0;
    this.rows = 0;

    this.dotSpacing = 7;
    this.dotRadiusScale = 0.82;
    this.intensity = 0.58;
    this.maxWidth = 1440;

    this.htImageData = null;
    this.htBuf32 = null;
    this.dotMasks = new Array(LEVELS);

    this.isLittleEndian = this._detectLittleEndian();
    this._rebuildDotMasks();
  }

  _detectLittleEndian() {
    const buf = new ArrayBuffer(4);
    new Uint32Array(buf)[0] = 0x0a0b0c0d;
    return new Uint8Array(buf)[0] === 0x0d;
  }

  setIntensity(value) {
    this.intensity = Math.max(0, Math.min(1, value));
  }

  setDotRadiusScale(value) {
    const clamped = Math.max(0.35, Math.min(1.05, value));
    if (Math.abs(this.dotRadiusScale - clamped) > 0.005) {
      this.dotRadiusScale = clamped;
      this._rebuildDotMasks();
    }
  }

  setDotSpacing(spacing) {
    const clamped = Math.max(4, Math.min(14, spacing | 0));
    if (this.dotSpacing !== clamped) {
      this.dotSpacing = clamped;
      this._rebuildDotMasks();
      this._updateGridDimensions();
    }
  }

  setMaxWidth(maxWidth) {
    if (this.maxWidth !== maxWidth) {
      this.maxWidth = maxWidth;
      if (this.viewW && this.viewH) {
        this.resize(this.viewW, this.viewH);
      }
    }
  }

  resize(viewW, viewH) {
    this.viewW = Math.max(1, viewW | 0);
    this.viewH = Math.max(1, viewH | 0);

    const scale = this.viewW > this.maxWidth ? this.maxWidth / this.viewW : 1;
    const nextW = Math.max(160, Math.round(this.viewW * scale));
    const nextH = Math.max(100, Math.round(this.viewH * scale));

    if (this.htW !== nextW || this.htH !== nextH) {
      this.htW = nextW;
      this.htH = nextH;
      this.htCanvas.width = nextW;
      this.htCanvas.height = nextH;
      this.htImageData = this.htCtx.createImageData(nextW, nextH);
      this.htBuf32 = new Uint32Array(this.htImageData.data.buffer);
      this._updateGridDimensions();
    }
  }

  _updateGridDimensions() {
    if (!this.htW || !this.htH) return;
    this.cols = Math.ceil(this.htW / this.dotSpacing);
    this.rows = Math.ceil(this.htH / this.dotSpacing);
    this.sampleCanvas.width = this.cols;
    this.sampleCanvas.height = this.rows;
  }

  _rebuildDotMasks() {
    const s = this.dotSpacing;
    const center = (s - 1) * 0.5;
    const halfCell = s * 0.5;

    for (let lvl = 0; lvl < LEVELS; lvl++) {
      const t = lvl / (LEVELS - 1);
      const minR = halfCell * 0.24 * this.dotRadiusScale;
      const maxR = halfCell * 1.04 * this.dotRadiusScale;
      const radius = minR + (maxR - minR) * Math.pow(t, 0.78);
      const mask = new Uint8Array(s * s);

      for (let dy = 0; dy < s; dy++) {
        for (let dx = 0; dx < s; dx++) {
          const distX = dx - center;
          const distY = dy - center;
          const dist = Math.sqrt(distX * distX + distY * distY);

          const edge = Math.max(0, Math.min(1, (radius + 0.55 - dist) / 1.1));
          const coreBoost = dist < radius ? 0.85 + 0.25 * (1 - dist / Math.max(0.5, radius)) : 0;
          mask[dy * s + dx] = Math.min(255, Math.round(edge * coreBoost * 255));
        }
      }

      this.dotMasks[lvl] = mask;
    }
  }

  render(sceneCanvas, displayCtx, displayW, displayH) {
    if (this.intensity <= 0.005 || !this.htBuf32 || !this.cols || !this.rows) {
      return;
    }

    const s = this.dotSpacing;
    const cols = this.cols;
    const rows = this.rows;
    const htW = this.htW;
    const htH = this.htH;

    this.sampleCtx.imageSmoothingEnabled = true;
    this.sampleCtx.drawImage(sceneCanvas, 0, 0, cols, rows);
    const sampleData = this.sampleCtx.getImageData(0, 0, cols, rows).data;

    const buf32 = this.htBuf32;
    const masks = this.dotMasks;
    const littleEndian = this.isLittleEndian;

    for (let cy = 0; cy < rows; cy++) {
      const basePy = cy * s;
      const maxDy = Math.min(s, htH - basePy);
      const rowSampleOffset = cy * cols;

      for (let cx = 0; cx < cols; cx++) {
        const si = (rowSampleOffset + cx) << 2;
        const r = sampleData[si];
        const g = sampleData[si + 1];
        const b = sampleData[si + 2];

        const lum = (77 * r + 150 * g + 29 * b) >> 8;
        const lvl = (lum * (LEVELS - 1)) >> 8;
        const mask = masks[lvl];

        const basePx = cx * s;
        const maxDx = Math.min(s, htW - basePx);

        for (let dy = 0; dy < maxDy; dy++) {
          const pyOffset = (basePy + dy) * htW + basePx;
          const maskRow = dy * s;

          for (let dx = 0; dx < maxDx; dx++) {
            const m = mask[maskRow + dx];
            const gain = 26 + ((m * 268) >> 8);
            let rr = (r * gain) >> 8;
            let gg = (g * gain) >> 8;
            let bb = (b * gain) >> 8;
            if (rr > 255) rr = 255;
            if (gg > 255) gg = 255;
            if (bb > 255) bb = 255;

            buf32[pyOffset + dx] = littleEndian
              ? (0xFF000000 | (bb << 16) | (gg << 8) | rr)
              : ((rr << 24) | (gg << 16) | (bb << 8) | 0xFF);
          }
        }
      }
    }

    this.htCtx.putImageData(this.htImageData, 0, 0);

    displayCtx.save();
    displayCtx.imageSmoothingEnabled = true;
    displayCtx.globalAlpha = this.intensity;
    displayCtx.globalCompositeOperation = 'source-over';
    displayCtx.drawImage(this.htCanvas, 0, 0, htW, htH, 0, 0, displayW, displayH);
    displayCtx.restore();
  }
}
