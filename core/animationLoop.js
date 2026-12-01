/**
 * Central requestAnimationFrame loop with delta-time clamping, speed scaling,
 * pause/resume support, and automatic background-tab throttling.
 */

export class AnimationLoop {
  constructor(onTick) {
    this.onTick = onTick;
    this.rafId = 0;
    this.lastTimestamp = 0;
    this.elapsedTime = 0;
    this.speed = 1.0;
    this.paused = false;
    this.tabHidden = document.hidden;

    this._boundFrame = this._frame.bind(this);
    this._boundVisibility = this._handleVisibilityChange.bind(this);
  }

  start() {
    document.addEventListener('visibilitychange', this._boundVisibility);
    this.lastTimestamp = performance.now();
    this.rafId = requestAnimationFrame(this._boundFrame);
  }

  stop() {
    document.removeEventListener('visibilitychange', this._boundVisibility);
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  setPaused(paused) {
    this.paused = Boolean(paused);
    if (!this.paused && !this.tabHidden && !this.rafId) {
      this.lastTimestamp = performance.now();
      this.rafId = requestAnimationFrame(this._boundFrame);
    }
  }

  setSpeed(speed) {
    this.speed = Math.max(0.1, Math.min(3.0, speed));
  }

  _handleVisibilityChange() {
    this.tabHidden = document.hidden;
    if (this.tabHidden) {
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = 0;
      }
    } else {
      this.lastTimestamp = performance.now();
      if (!this.rafId) {
        this.rafId = requestAnimationFrame(this._boundFrame);
      }
    }
  }

  _frame(now) {
    this.rafId = 0;
    if (this.tabHidden) return;

    const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastTimestamp) / 1000));
    this.lastTimestamp = now;

    const dt = this.paused ? 0 : rawDt * this.speed;
    this.elapsedTime += dt;

    this.onTick(dt, this.elapsedTime, rawDt);

    this.rafId = requestAnimationFrame(this._boundFrame);
  }
}
