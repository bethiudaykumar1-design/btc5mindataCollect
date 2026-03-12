import { logger } from '../config/logger.js';
import { WindowState } from './windowState.js';

/**
 * Orchestrates the continuous poll → track → store cycle.
 *
 * Each iteration:
 *  1. Fetch a price snapshot from Polymarket
 *  2. Ingest into the active WindowState (updates running minimums)
 *  3. If the window has expired → finalise → INSERT → reset
 *  4. Sleep for pollIntervalSecs and repeat forever
 */
export class MarketTracker {
  /**
   * @param {import('../config/config.js').loadConfig} config
   * @param {import('../polymarket/client.js').PolymarketClient} client
   * @param {import('../db/database.js').Database} db
   */
  constructor(config, client, db) {
    this.config = config;
    this.client = client;
    this.db = db;
    this._running = false;
  }

  /** Start the tracker — runs indefinitely until stop() is called. */
  async run() {
    this._running = true;
    const windowMs = this.config.windowDurationSecs * 1000;
    const pollMs = this.config.pollIntervalSecs * 1000;

    logger.info('MarketTracker started', {
      window_secs: this.config.windowDurationSecs,
      poll_secs: this.config.pollIntervalSecs,
    });

    let window = new WindowState(windowMs);

    while (this._running) {
      // ── 1. Fetch price snapshot ────────────────────────────────────────────
      try {
        const snapshot = await this.client.fetchSnapshot();
        window.ingest(snapshot);

        logger.info('Snapshot ingested', {
          up: snapshot.upPrice,
          down: snapshot.downPrice,
          min_up: window.lowestUp,
          min_down: window.lowestDown,
          samples: window.sampleCount,
          remaining_secs: window.remainingSecs(),
        });
      } catch (err) {
        // Non-fatal — log and keep the window alive
        logger.warn('Failed to fetch snapshot; will retry', { error: err.message });
      }

      // ── 2. Check for window expiry ─────────────────────────────────────────
      if (window.isExpired()) {
        logger.info('Window expired — finalising', { samples: window.sampleCount });

        const result = window.finalise();

        if (result) {
          logger.info('Window result computed', {
            lowest_up: result.lowestUpPrice,
            lowest_down: result.lowestDownPrice,
            result: result.result,
            eu_time: result.euTime.toISOString(),
          });

          try {
            await this.db.insertWindowResult(result);
          } catch (err) {
            // Non-fatal — log and still reset so we never get stuck
            logger.error('Failed to persist window result', { error: err.message });
          }
        } else {
          logger.warn('Window expired with zero samples — nothing stored');
        }

        // ── 3. Reset for next window ───────────────────────────────────────
        window = new WindowState(windowMs);
        logger.info('New window started');
      }

      // ── 4. Wait before next poll ───────────────────────────────────────────
      await sleep(pollMs);
    }

    logger.info('MarketTracker stopped');
  }

  /** Signal the loop to exit after the current iteration. */
  stop() {
    this._running = false;
  }
}

/** @param {number} ms */
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
