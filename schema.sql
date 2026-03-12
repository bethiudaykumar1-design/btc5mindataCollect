-- =============================================================================
-- Polymarket BTC 5-minute tracker — PostgreSQL schema
-- (The service auto-applies this on startup via the migration in database.js)
-- =============================================================================

CREATE TABLE IF NOT EXISTS btc_market_data (
    id                SERIAL PRIMARY KEY,

    -- Stored as UTC. Display in EU time with:
    --   eu_time AT TIME ZONE 'Europe/Berlin'
    eu_time           TIMESTAMPTZ        NOT NULL,

    lowest_up_price   DOUBLE PRECISION   NOT NULL,
    lowest_down_price DOUBLE PRECISION   NOT NULL,

    -- 'UP' or 'DOWN' — whichever had the lower minimum price in the window
    result            TEXT               NOT NULL CHECK (result IN ('UP', 'DOWN'))
);

CREATE INDEX IF NOT EXISTS idx_btc_market_data_eu_time
    ON btc_market_data (eu_time DESC);


-- =============================================================================
-- Useful queries
-- =============================================================================

-- All rows in EU (Berlin) time
-- SELECT id,
--        eu_time AT TIME ZONE 'Europe/Berlin' AS eu_time_berlin,
--        lowest_up_price, lowest_down_price, result
-- FROM btc_market_data ORDER BY eu_time DESC;

-- Last 24 hours
-- SELECT * FROM btc_market_data
-- WHERE eu_time > NOW() - INTERVAL '24 hours'
-- ORDER BY eu_time DESC;

-- Win rate per outcome
-- SELECT result, COUNT(*) FROM btc_market_data GROUP BY result;
