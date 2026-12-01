/**
 * Manages seasonal configurations and smooth eased transitions between seasons.
 */

import { easeInOutCubic } from '../core/math.js';
import { cloneSeasonState, interpolateSeasonState } from '../core/colour.js';
import { createAutumnSeason } from './autumn.js';
import { createSummerSeason } from './summer.js';
import { createWinterSeason } from './winter.js';

export class SeasonManager {
  constructor(initialSeason = 'autumn', transitionDuration = 2.4) {
    this.seasons = {
      autumn: createAutumnSeason(),
      summer: createSummerSeason(),
      winter: createWinterSeason(),
    };

    this.transitionDuration = transitionDuration;
    this.currentId = this.seasons[initialSeason] ? initialSeason : 'autumn';
    this.fromState = cloneSeasonState(this.seasons[this.currentId]);
    this.targetState = this.seasons[this.currentId];
    this.activeState = cloneSeasonState(this.seasons[this.currentId]);

    this.transitioning = false;
    this.transitionElapsed = 0;
  }

  transitionTo(seasonId) {
    if (!this.seasons[seasonId] || (seasonId === this.currentId && !this.transitioning)) {
      return false;
    }
    this.currentId = seasonId;
    this.fromState = cloneSeasonState(this.activeState);
    this.targetState = this.seasons[seasonId];
    this.transitioning = true;
    this.transitionElapsed = 0;
    return true;
  }

  update(rawDt) {
    if (!this.transitioning) return false;
    this.transitionElapsed += rawDt;
    const progress = Math.min(1, this.transitionElapsed / this.transitionDuration);
    interpolateSeasonState(this.fromState, this.targetState, easeInOutCubic(progress), this.activeState);
    if (progress >= 1) {
      this.transitioning = false;
    }
    return true;
  }
}
