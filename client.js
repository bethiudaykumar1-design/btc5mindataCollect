import axios from 'axios';
import { logger } from '../config/logger.js';

/**
 * Thin client for the Polymarket CLOB REST API.
 *
 * Price source priority (most → least preferred):
 *   1. /last-trade-price  — most recent actual trade
 *   2. /book best-ask     — cheapest live offer
 *   3. /midpoint          — (best-bid + best-ask) / 2
 */
export class PolymarketClient {
  /**
   * @param {string} baseUrl
   * @param {string} upTokenId
   * @param {string} downTokenId
   */
  constructor(baseUrl, upTokenId, downTokenId) {
    this.upTokenId = upTokenId;
    this.downTokenId = downTokenId;

    this.http = axios.create({
      baseURL: baseUrl.replace(/\/$/, ''),
      timeout: 10_000,
      headers: { 'User-Agent': 'polymarket-btc-tracker/1.0' },
    });
  }

  /**
   * Fetch a single UP + DOWN price snapshot.
   * @returns {Promise<import('../models/marketData.js').PriceSnapshot>}
   */
  async fetchSnapshot() {
    const [upPrice, downPrice] = await Promise.all([
      this.#fetchTokenPrice(this.upTokenId, 'UP'),
      this.#fetchTokenPrice(this.downTokenId, 'DOWN'),
    ]);

    const snapshot = { upPrice, downPrice, fetchedAt: new Date() };
    logger.debug('Snapshot fetched', { upPrice, downPrice });
    return snapshot;
  }

  // ── Private helpers ────────────────────────────────────────────────────────

  async #fetchTokenPrice(tokenId, label) {
    // 1. Last trade price
    try {
      const price = await this.#lastTradePrice(tokenId);
      if (price > 0) return price;
      logger.warn(`${label}: last-trade price is 0, falling back`);
    } catch (err) {
      logger.warn(`${label}: last-trade price failed — ${err.message}`);
    }

    // 2. Best ask from order book
    try {
      const price = await this.#bestAsk(tokenId);
      if (price > 0) return price;
      logger.warn(`${label}: best-ask is 0, falling back`);
    } catch (err) {
      logger.warn(`${label}: order-book failed — ${err.message}`);
    }

    // 3. Midpoint
    const price = await this.#midpoint(tokenId);
    return price;
  }

  async #lastTradePrice(tokenId) {
    const { data } = await this.http.get('/last-trade-price', {
      params: { token_id: tokenId },
    });
    const price = parseFloat(data.price);
    if (isNaN(price)) throw new Error(`Non-numeric price: ${data.price}`);
    return price;
  }

  async #bestAsk(tokenId) {
    const { data } = await this.http.get('/book', {
      params: { token_id: tokenId },
    });
    const asks = (data.asks ?? [])
      .map((e) => parseFloat(e.price))
      .filter((p) => !isNaN(p) && p > 0);

    if (asks.length === 0) throw new Error('No asks in order book');
    return Math.min(...asks);
  }

  async #midpoint(tokenId) {
    const { data } = await this.http.get('/midpoint', {
      params: { token_id: tokenId },
    });
    const mid = parseFloat(data.mid);
    if (isNaN(mid)) throw new Error(`Non-numeric midpoint: ${data.mid}`);
    return mid;
  }
}
