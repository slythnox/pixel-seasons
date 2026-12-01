/**
 * Master rendering pipeline coordinator:
 * 1. Exposes low-resolution offscreen canvas for procedural drawing
 * 2. Scales up via nearest-neighbour interpolation
 * 3. Overlays the brightness-responsive circular halftone dot-matrix layer
 */

import { PixelBuffer } from './pixelBuffer.js';
import { HalftoneLayer } from './halftoneLayer.js';

export class Renderer {
  constructor(displayCanvas) {
    this.pixelBuffer = new PixelBuffer(displayCanvas);
    this.halftone = new HalftoneLayer();
    this.viewW = 1280;
    this.viewH = 720;
    this.qualityPreset = 'high';
  }

  get virtW() {
    return this.pixelBuffer.virtW;
  }

  get virtH() {
    return this.pixelBuffer.virtH;
  }

  get sceneCanvas() {
    return this.pixelBuffer.sceneCanvas;
  }

  get sceneCtx() {
    return this.pixelBuffer.sceneCtx;
  }

  setPixelSize(pixelSize) {
    this.pixelBuffer.setPixelSize(pixelSize);
  }

  setHalftoneIntensity(intensity) {
    this.halftone.setIntensity(intensity);
  }

  setHalftoneRadius(radiusScale) {
    this.halftone.setDotRadiusScale(radiusScale);
  }

  setQualityPreset(preset) {
    this.qualityPreset = preset;
    if (preset === 'eco') {
      this.pixelBuffer.setMaxDpr(1);
      this.halftone.setMaxWidth(800);
      this.halftone.setDotSpacing(8);
    } else if (preset === 'balanced') {
      this.pixelBuffer.setMaxDpr(1.5);
      this.halftone.setMaxWidth(1120);
      this.halftone.setDotSpacing(7);
    } else {
      this.pixelBuffer.setMaxDpr(2);
      this.halftone.setMaxWidth(1440);
      this.halftone.setDotSpacing(7);
    }
  }

  resize(viewW, viewH, dpr) {
    this.viewW = viewW;
    this.viewH = viewH;
    this.pixelBuffer.resize(viewW, viewH, dpr);
    this.halftone.resize(viewW, viewH);
  }

  present() {
    const displayCtx = this.pixelBuffer.displayCtx;
    const displayW = this.pixelBuffer.displayCanvas.width;
    const displayH = this.pixelBuffer.displayCanvas.height;

    this.pixelBuffer.blitToDisplay();
    this.halftone.render(this.pixelBuffer.sceneCanvas, displayCtx, displayW, displayH);
  }
}
