/**
 * Procedural hanging wooden swing attached to the overhanging tree branch.
 */

import { drawPixelLine } from '../core/math.js';
import { rgbCss } from '../core/colour.js';

export class SwingLayer {
  constructor() {
    this.ropeDark = [82, 58, 40];
    this.ropeLight = [138, 104, 74];
    this.woodTop = [148, 96, 56];
    this.woodFront = [98, 60, 34];
    this.woodShadow = [52, 31, 18];
  }

  computePose(anchors, virtW, virtH, time, seasonState, windFn) {
    const restSeatY = virtH * 0.665;
    const ropeLenL = Math.max(36, restSeatY - anchors.left.y);
    const ropeLenR = Math.max(36, restSeatY - anchors.right.y);
    const windSpeed = seasonState.forest.windSpeed;
    const gust = windFn(anchors.left.x, anchors.left.y, time);

    const theta =
      0.085 * Math.sin(time * 1.38) +
      0.025 * Math.sin(time * 0.58 + 1.2) +
      gust * 0.018 * windSpeed;

    const depthShift = Math.cos(time * 1.38) * 0.035;
    const effLenL = ropeLenL * (1 + depthShift * 0.16);
    const effLenR = ropeLenR * (1 - depthShift * 0.14);

    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);

    return {
      theta,
      seatLX: anchors.left.x + sinT * effLenL + 1,
      seatLY: anchors.left.y + cosT * effLenL,
      seatRX: anchors.right.x + sinT * effLenR - 1,
      seatRY: anchors.right.y + cosT * effLenR,
      ropeLen: (ropeLenL + ropeLenR) * 0.5,
    };
  }

  render(ctx, anchors, virtW, virtH, time, seasonState, windFn) {
    const pose = this.computePose(anchors, virtW, virtH, time, seasonState, windFn);
    const snowAmt = seasonState.ground.snowAmount;
    const snowCss = rgbCss(seasonState.ground.snowColor);

    const ropeDarkCss = rgbCss(this.ropeDark);
    const ropeLightCss = rgbCss(this.ropeLight);

    ctx.fillStyle = ropeLightCss;
    ctx.fillRect(Math.round(anchors.left.x) - 1, Math.round(anchors.left.y) - 1, 3, 2);
    ctx.fillRect(Math.round(anchors.right.x) - 1, Math.round(anchors.right.y) - 1, 3, 2);

    drawPixelLine(ctx, anchors.left.x, anchors.left.y, pose.seatLX, pose.seatLY, ropeDarkCss);
    drawPixelLine(ctx, anchors.left.x + 0.5, anchors.left.y, pose.seatLX + 0.5, pose.seatLY, ropeLightCss);

    drawPixelLine(ctx, anchors.right.x, anchors.right.y, pose.seatRX, pose.seatRY, ropeDarkCss);
    drawPixelLine(ctx, anchors.right.x + 0.5, anchors.right.y, pose.seatRX + 0.5, pose.seatRY, ropeLightCss);

    const lx = Math.round(pose.seatLX) - 3;
    const ly = Math.round(pose.seatLY);
    const rx = Math.round(pose.seatRX) + 3;
    const ry = Math.round(pose.seatRY);

    const spanX = Math.max(8, rx - lx);
    const plankTopCss = rgbCss(this.woodTop);
    const plankFrontCss = rgbCss(this.woodFront);
    const plankShadowCss = rgbCss(this.woodShadow);

    for (let i = 0; i <= spanX; i++) {
      const t = i / spanX;
      const px = lx + i;
      const py = Math.round(ly + (ry - ly) * t);

      ctx.fillStyle = plankTopCss;
      ctx.fillRect(px, py - 1, 1, 1);

      ctx.fillStyle = plankFrontCss;
      ctx.fillRect(px, py, 1, 2);

      ctx.fillStyle = plankShadowCss;
      ctx.fillRect(px, py + 2, 1, 1);

      if (snowAmt > 0.2 && i > 1 && i < spanX - 1) {
        ctx.fillStyle = snowCss;
        ctx.fillRect(px, py - 2, 1, 1);
      }
    }

    ctx.fillStyle = ropeLightCss;
    ctx.fillRect(Math.round(pose.seatLX), ly - 1, 2, 3);
    ctx.fillRect(Math.round(pose.seatRX) - 1, ry - 1, 2, 3);
  }
}
