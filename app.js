/**
 * Application bootstrap: wires renderer, season manager, particle pool,
 * world landscape, UI controls, and requestAnimationFrame loop.
 */

import { AnimationLoop } from './core/animationLoop.js';
import { Renderer } from './render/renderer.js';
import { SeasonManager } from './seasons/seasonManager.js';
import { ParticlePool } from './world/particles.js';
import { LandscapeScene } from './world/landscape.js';
import { initControls } from './ui/controls.js';

function bootstrap() {
  const displayCanvas = document.getElementById('display-canvas');
  const renderer = new Renderer(displayCanvas);
  const seasonManager = new SeasonManager('autumn', 2.4);
  const particles = new ParticlePool();
  const landscape = new LandscapeScene(particles);

  function handleResize() {
    renderer.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio || 1);
  }

  handleResize();
  window.addEventListener('resize', handleResize);
  window.addEventListener('orientationchange', () => setTimeout(handleResize, 80));

  particles.prewarm(renderer.virtW, renderer.virtH, seasonManager.activeState);

  let needsStaticRedraw = true;

  const loop = new AnimationLoop((dt, elapsedTime, rawDt) => {
    if (dt > 0 && seasonManager.update(rawDt)) {
      needsStaticRedraw = true;
    }

    if (dt > 0 || needsStaticRedraw) {
      landscape.update(dt, elapsedTime, renderer.virtW, renderer.virtH, seasonManager.activeState);
      landscape.render(
        renderer.sceneCanvas,
        renderer.sceneCtx,
        renderer.virtW,
        renderer.virtH,
        elapsedTime,
        seasonManager.activeState
      );
      renderer.present();
      needsStaticRedraw = false;
    }
  });

  initControls({
    onSeasonChange: (seasonId) => {
      if (seasonManager.transitionTo(seasonId)) {
        needsStaticRedraw = true;
      }
    },
    onPauseChange: (paused) => {
      loop.setPaused(paused);
    },
    onSpeedChange: (speed) => {
      loop.setSpeed(speed);
    },
    onPixelSizeChange: (pixelSize) => {
      renderer.setPixelSize(pixelSize);
      needsStaticRedraw = true;
    },
    onHalftoneChange: (intensity) => {
      renderer.setHalftoneIntensity(intensity);
      needsStaticRedraw = true;
    },
    onDotRadiusChange: (radius) => {
      renderer.setHalftoneRadius(radius);
      needsStaticRedraw = true;
    },
    onQualityChange: (preset) => {
      renderer.setQualityPreset(preset);
      particles.setActiveLimit(preset === 'eco' ? 140 : preset === 'balanced' ? 240 : 380);
      needsStaticRedraw = true;
    },
  });

  window.__SEASONAL_LANDSCAPE__ = {
    setSeason: (id) => seasonManager.transitionTo(id),
    getState: () => ({
      season: seasonManager.currentId,
      transitioning: seasonManager.transitioning,
      virtW: renderer.virtW,
      virtH: renderer.virtH,
      pixelSize: renderer.pixelBuffer.pixelSize,
      halftoneIntensity: renderer.halftone.intensity,
    }),
  };

  loop.start();
}

bootstrap();
