CREATE TABLE IF NOT EXISTS daily_metrics (
    date TEXT PRIMARY KEY,
    source TEXT,
    payload TEXT NOT NULL,
    received_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
