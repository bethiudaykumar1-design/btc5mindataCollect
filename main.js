import { loadConfig } from './config/config.js';
import { logger } from './config/logger.js';
import { Database } from './db/database.js';
import { PolymarketClient } from './polymarket/client.js';
import { MarketTracker } from './tracker/marketTracker.js';

async function main() {
  // ── Configuration ──────────────────────────────────────────────────────────
  const config = loadConfig();
  logger.info('Configuration loaded', {
    poll_interval_secs: config.pollIntervalSecs,
    window_duration_secs: config.windowDurationSecs,
    api_url: config.polymarketApiUrl,
  });

  // ── Database ───────────────────────────────────────────────────────────────
  const db = new Database(config.databaseUrl);
  await db.connect();

  // ── Polymarket client ──────────────────────────────────────────────────────
  const client = new PolymarketClient(
    config.polymarketApiUrl,
    config.btcUpTokenId,
    config.btcDownTokenId,
  );

  // ── Tracker ────────────────────────────────────────────────────────────────
  const tracker = new MarketTracker(config, client, db);

  // ── Graceful shutdown ──────────────────────────────────────────────────────
  async function shutdown(signal) {
    logger.info(`Received ${signal} — shutting down gracefully`);
    tracker.stop();
    await db.end();
    process.exit(0);
  }

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));

  process.on('uncaughtException', (err) => {
    logger.error('Uncaught exception', { error: err.message, stack: err.stack });
    process.exit(1);
  });

  process.on('unhandledRejection', (reason) => {
    logger.error('Unhandled promise rejection', { reason: String(reason) });
    process.exit(1);
  });

  // ── Run forever ────────────────────────────────────────────────────────────
  logger.info('Starting market tracker — press Ctrl+C to stop');
  await tracker.run();
}

main().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
