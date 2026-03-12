import pg from 'pg';
import { logger } from '../config/logger.js';

const { Pool } = pg;

const MIGRATION_SQL = `
  CREATE TABLE IF NOT EXISTS btc_market_data (
    id                SERIAL PRIMARY KEY,
    eu_time           TIMESTAMPTZ        NOT NULL,
    lowest_up_price   DOUBLE PRECISION   NOT NULL,
    lowest_down_price DOUBLE PRECISION   NOT NULL,
    result            TEXT               NOT NULL CHECK (result IN ('UP', 'DOWN'))
  );

  CREATE INDEX IF NOT EXISTS idx_btc_market_data_eu_time
    ON btc_market_data (eu_time DESC);
`;

const INSERT_SQL = `
  INSERT INTO btc_market_data (eu_time, lowest_up_price, lowest_down_price, result)
  VALUES ($1, $2, $3, $4)
  RETURNING id
`;

export class Database {
  /** @param {string} connectionString */
  constructor(connectionString) {
    // Railway PostgreSQL requires SSL. In local dev, SSL is optional.
    const ssl = process.env.NODE_ENV === 'production'
      ? { rejectUnauthorized: false }
      : false;

    this.pool = new Pool({
      connectionString,
      ssl,
      max: 5,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    });

    // Surface pool-level errors so they don't crash the process silently
    this.pool.on('error', (err) => {
      logger.error('Unexpected PostgreSQL pool error', { error: err.message });
    });
  }

  /** Verify connectivity and run DDL migration. */
  async connect() {
    const client = await this.pool.connect();
    try {
      await client.query(MIGRATION_SQL);
      logger.info('Database connected and migrations applied');
    } finally {
      client.release();
    }
  }

  /**
   * Persist a completed 5-minute window result.
   * @param {import('../models/marketData.js').MarketWindowResult} result
   */
  async insertWindowResult(result) {
    const { rows } = await this.pool.query(INSERT_SQL, [
      result.euTime,
      result.lowestUpPrice,
      result.lowestDownPrice,
      result.result,
    ]);

    // Format eu_time as EU (Berlin) timezone for the log
    const euDisplay = result.euTime.toLocaleString('en-GB', {
      timeZone: 'Europe/Berlin',
      hour12: false,
    });

    logger.info('Row inserted into btc_market_data', {
      id: rows[0].id,
      eu_time: euDisplay,
      lowest_up: result.lowestUpPrice,
      lowest_down: result.lowestDownPrice,
      result: result.result,
    });
  }

  /** Gracefully shut down the connection pool. */
  async end() {
    await this.pool.end();
  }
}