-- Table des tiers-payants en attente (dernier instantane recu du logiciel de gestion)
CREATE TABLE IF NOT EXISTS tiers_payants (
  id TEXT PRIMARY KEY DEFAULT 'current',
  payload TEXT NOT NULL,
  received_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
