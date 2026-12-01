/**
 * Low-resolution offscreen canvas manager & nearest-neighbour pixelation scaler.
 */

export class PixelBuffer {
  constructor(displayCanvas) {
    this.displayCanvas = displayCanvas;
    this.displayCtx = displayCanvas.getContext('2d', { alpha: false });

    this.sceneCanvas = document.createElement('canvas');
    this.sceneCtx = this.sceneCanvas.getContext('2d', { alpha: false });

    this.viewW = 1280;
    this.viewH = 720;
    this.dpr = 1;
    this.pixelSize = 4;
    this.virtW = 320;
    this.virtH = 180;
    this.maxDpr = 2;
  }

  setMaxDpr(maxDpr) {
    if (this.maxDpr !== maxDpr) {
      this.maxDpr = maxDpr;
      this.resize(this.viewW, this.viewH, window.devicePixelRatio || 1);
    }
  }

  setPixelSize(pixelSize) {
    const clamped = Math.max(2, Math.min(10, pixelSize | 0));
    if (this.pixelSize !== clamped) {
      this.pixelSize = clamped;
      this._updateVirtualDimensions();
    }
  }

  resize(viewW, viewH, rawDpr = 1) {
    this.viewW = Math.max(1, viewW | 0);
    this.viewH = Math.max(1, viewH | 0);
    this.dpr = Math.min(Math.max(1, rawDpr), this.maxDpr);

    const backingW = Math.max(1, Math.round(this.viewW * this.dpr));
    const backingH = Math.max(1, Math.round(this.viewH * this.dpr));

    if (this.displayCanvas.width !== backingW || this.displayCanvas.height !== backingH) {
      this.displayCanvas.width = backingW;
      this.displayCanvas.height = backingH;
    }

    this._updateVirtualDimensions();
  }

  _updateVirtualDimensions() {
    const nextW = Math.max(160, Math.round(this.viewW / this.pixelSize));
    const nextH = Math.max(100, Math.round(this.viewH / this.pixelSize));

    if (
      this.virtW !== nextW ||
      this.virtH !== nextH ||
      this.sceneCanvas.width !== nextW ||
      this.sceneCanvas.height !== nextH
    ) {
      this.virtW = nextW;
      this.virtH = nextH;
      this.sceneCanvas.width = nextW;
      this.sceneCanvas.height = nextH;
      this.sceneCtx.imageSmoothingEnabled = false;
    }
  }

  blitToDisplay() {
    const ctx = this.displayCtx;
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(
      this.sceneCanvas,
      0, 0, this.virtW, this.virtH,
      0, 0, this.displayCanvas.width, this.displayCanvas.height
    );
  }
}
