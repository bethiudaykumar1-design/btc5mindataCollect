import { resolveResult } from '../models/marketData.js';

/**
 * Tracks minimum UP and DOWN prices over a single 5-minute window.
 * Immutable duration; reset by creating a new instance.
 */
export class WindowState {
  /** @param {number} durationMs - Window length in milliseconds */
  constructor(durationMs) {
    this.durationMs = durationMs;
    this.startedAt = Date.now();
    this.lowestUp = null;
    this.lowestDown = null;
    this.sampleCount = 0;
  }

  /**
   * Ingest a price snapshot; update running minimums.
   * @param {import('../models/marketData.js').PriceSnapshot} snapshot
   */
  ingest(snapshot) {
    this.sampleCount += 1;
    this.lowestUp =
      this.lowestUp === null ? snapshot.upPrice : Math.min(this.lowestUp, snapshot.upPrice);
    this.lowestDown =
      this.lowestDown === null
        ? snapshot.downPrice
        : Math.min(this.lowestDown, snapshot.downPrice);
  }

  /** @returns {boolean} True if the window's time has elapsed */
  isExpired() {
    return Date.now() - this.startedAt >= this.durationMs;
  }

  /** @returns {number} Seconds remaining in this window */
  remainingSecs() {
    const elapsed = (Date.now() - this.startedAt) / 1000;
    return Math.max(0, this.durationMs / 1000 - elapsed).toFixed(1);
  }

  /**
   * Build the final window result.
   * @returns {import('../models/marketData.js').MarketWindowResult | null}
   *   null if no data was collected
   */
  finalise() {
    if (this.lowestUp === null || this.lowestDown === null) return null;

    return {
      euTime: new Date(),
      lowestUpPrice: this.lowestUp,
      lowestDownPrice: this.lowestDown,
      result: resolveResult(this.lowestUp, this.lowestDown),
    };
  }
}
