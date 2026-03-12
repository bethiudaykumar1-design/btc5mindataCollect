import 'dotenv/config';

function required(key) {
  const val = process.env[key];
  if (!val) throw new Error(`Missing required environment variable: ${key}`);
  return val;
}

function optionalInt(key, defaultVal) {
  const val = process.env[key];
  if (!val) return defaultVal;
  const parsed = parseInt(val, 10);
  if (isNaN(parsed)) throw new Error(`Env var ${key} must be an integer, got: "${val}"`);
  return parsed;
}

function optionalStr(key, defaultVal) {
  return process.env[key] ?? defaultVal;
}

export function loadConfig() {
  return Object.freeze({
    /** PostgreSQL connection string */
    databaseUrl: required('DATABASE_URL'),

    /** Polymarket CLOB REST base URL */
    polymarketApiUrl: optionalStr('POLYMARKET_API_URL', 'https://clob.polymarket.com'),

    /** Token ID for the BTC UP outcome */
    btcUpTokenId: required('BTC_UP_TOKEN_ID'),

    /** Token ID for the BTC DOWN outcome */
    btcDownTokenId: required('BTC_DOWN_TOKEN_ID'),

    /** Seconds between price fetches (default: 3) */
    pollIntervalSecs: optionalInt('POLL_INTERVAL_SECS', 3),

    /** Length of each tracking window in seconds (default: 300 = 5 min) */
    windowDurationSecs: optionalInt('WINDOW_DURATION_SECS', 300),
  });
}
