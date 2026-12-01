/**
 * World composition orchestrator: updates wind, lake, and particle simulation,
 * and composites sky, forest, water reflections, foreground terrain, swing, and lighting.
 */

import { SkyLayer } from './sky.js';
import { ForestLayer } from './forest.js';
import { LakeLayer } from './lake.js';
import { TerrainLayer } from './terrain.js';
import { SwingLayer } from './swing.js';

export class LandscapeScene {
  constructor(particles) {
    this.particles = particles;
    this.sky = new SkyLayer();
    this.forest = new ForestLayer();
    this.lake = new LakeLayer();
    this.terrain = new TerrainLayer();
    this.swing = new SwingLayer();

    this.particles.onWaterImpact = (x, y) => {
      this.lake.spawnRipple(x, y, 7 + Math.random() * 5);
    };
  }

  windAt(x, y, time) {
    return (
      Math.sin(time * 0.72 + x * 0.015 + y * 0.008) * 6.5 +
      Math.sin(time * 1.65 - x * 0.024) * 3.2
    );
  }

  update(dt, time, virtW, virtH, seasonState) {
    this.terrain.ensureLayout(virtW, virtH);
    this.lake.update(dt, virtW, virtH, seasonState);
    this.particles.update(
      dt,
      time,
      virtW,
      virtH,
      seasonState,
      (x, y, t) => this.windAt(x, y, t)
    );
  }

  render(sceneCanvas, ctx, virtW, virtH, time, seasonState) {
    const windFn = (x, y, t) => this.windAt(x, y, t);

    this.sky.renderSky(ctx, virtW, virtH, time, seasonState);
    this.forest.renderBackgroundForest(ctx, virtW, virtH, time, seasonState);
    this.sky.renderShoreMist(ctx, virtW, virtH, time, seasonState);
    this.particles.render(ctx, time, seasonState, 0, 0.56);
    this.forest.renderForegroundTrees(ctx, virtW, virtH, time, seasonState);

    const anchors = this.forest.getSwingAnchors(virtW, virtH, time, seasonState);
    const swingPose = this.swing.computePose(anchors, virtW, virtH, time, seasonState, windFn);
    this.swing.render(ctx, anchors, virtW, virtH, time, seasonState, windFn);

    this.lake.render(sceneCanvas, ctx, virtW, virtH, time, seasonState);
    this.terrain.render(ctx, virtW, virtH, time, seasonState, this.forest, swingPose);
    this.swing.render(ctx, anchors, virtW, virtH, time, seasonState, windFn);

    this.sky.renderAtmosphericLighting(ctx, virtW, virtH, time, seasonState);
    this.particles.render(ctx, time, seasonState, 0.56, 1.05);
    this.sky.renderVignette(ctx, virtW, virtH, seasonState);
  }
}
