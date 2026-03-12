# polymarket-btc-tracker (Node.js)

A production-quality Node.js service that continuously monitors the Polymarket
BTC 5-minute market, tracking the lowest UP and DOWN prices seen during each
5-minute window and persisting the results to PostgreSQL.

---

## Project Structure

```
polymarket-btc-node/
├── package.json
├── .env.example             ← copy to .env and fill in values
├── schema.sql               ← standalone DDL (service also auto-migrates)
├── README.md
└── src/
    ├── main.js              ← entry point, wires everything, graceful shutdown
    ├── config/
    │   ├── config.js        ← reads env vars into a frozen config object
    │   └── logger.js        ← Winston logger
    ├── models/
    │   └── marketData.js    ← type definitions + resolveResult()
    ├── polymarket/
    │   └── client.js        ← Polymarket CLOB REST client (3-tier fallback)
    ├── db/
    │   └── database.js      ← pg Pool, auto-migration, insertWindowResult()
    └── tracker/
        ├── windowState.js   ← running-minimum state for one 5-min window
        └── marketTracker.js ← core poll → track → store loop
```

---

## Prerequisites

| Tool | Version |
|------|---------|
| Node.js | 18 + (ESM support) |
| PostgreSQL | 14 + |

---

## Setup

### 1. Install dependencies

```bash
npm install
```

### 2. Create the database

```bash
psql -U postgres -c "CREATE DATABASE polymarket;"
```

### 3. Configure environment

```bash
cp .env.example .env
# Edit .env — at minimum set DATABASE_URL, BTC_UP_TOKEN_ID, BTC_DOWN_TOKEN_ID
```

**Finding BTC 5-minute token IDs**

Option A — Polymarket UI + DevTools:
1. Go to polymarket.com, search "BTC 5 minutes"
2. Open the market, DevTools → Network tab
3. Find request to `clob.polymarket.com/markets`, look for `tokens[0].token_id` (UP) and `tokens[1].token_id` (DOWN)

Option B — curl:
```bash
curl "https://clob.polymarket.com/markets?search=BTC+5" | jq '.[] | {question, tokens}'
```

### 4. Run

```bash
# Production
npm start

# Development (auto-restarts on file changes, Node 18+)
npm run dev
```

---

## How the 5-Minute Tracking Logic Works

```
Timeline ──────────────────────────────────────────────────────────►
         t=0s       t=3s       t=6s   …  t=297s     t=300s
          │          │          │          │            │
          ▼          ▼          ▼          ▼            ▼
       [Fetch]    [Fetch]    [Fetch]    [Fetch]     WINDOW CLOSES
        UP=50      UP=60      UP=40      UP=55
        DN=50      DN=40      DN=60      DN=45

                   WindowState tracks:
                   lowestUp   = min(50, 60, 40, 55) = 40
                   lowestDown = min(50, 40, 60, 45) = 40
                                                         │
                                                         ▼
                                              result = UP (tie → UP)
                                              → INSERT into PostgreSQL
                                              → new WindowState(), repeat
```

**Key design decisions:**

- **`WindowState`** is a plain class holding `lowestUp`, `lowestDown`, and `startedAt` (from `Date.now()`). Each call to `ingest()` updates the running minimum with `Math.min`.

- **Expiry check** uses `Date.now() - startedAt >= durationMs`, evaluated after every fetch. At most one poll interval late (≤ 5 seconds).

- **Price source priority**: `/last-trade-price` → `/book` best-ask → `/midpoint`. Each falls back gracefully on error or zero price.

- **Non-fatal errors**: A failed fetch is warned and skipped; the window keeps running. A failed DB insert is logged as an error but the window resets anyway so the service never gets stuck.

- **Graceful shutdown**: `SIGINT`/`SIGTERM` set `_running = false`, drain the DB pool, then exit.

---

## Environment Variables

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `DATABASE_URL` | ✅ | — | PostgreSQL connection string |
| `BTC_UP_TOKEN_ID` | ✅ | — | Polymarket token ID for UP outcome |
| `BTC_DOWN_TOKEN_ID` | ✅ | — | Polymarket token ID for DOWN outcome |
| `POLYMARKET_API_URL` | ❌ | `https://clob.polymarket.com` | CLOB base URL |
| `POLL_INTERVAL_SECS` | ❌ | `3` | Seconds between price fetches |
| `WINDOW_DURATION_SECS` | ❌ | `300` | Window length in seconds |
| `LOG_LEVEL` | ❌ | `info` | Winston log level |

---

## Running as a systemd service

```ini
# /etc/systemd/system/polymarket-btc.service
[Unit]
Description=Polymarket BTC 5-min tracker
After=network.target postgresql.service

[Service]
Type=simple
User=ubuntu
WorkingDirectory=/opt/polymarket-btc-node
EnvironmentFile=/opt/polymarket-btc-node/.env
ExecStart=/usr/bin/node src/main.js
Restart=always
RestartSec=10

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now polymarket-btc
sudo journalctl -u polymarket-btc -f
```

---

## Running with PM2

```bash
npm install -g pm2
pm2 start src/main.js --name polymarket-btc
pm2 save
pm2 startup
```
