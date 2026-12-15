-- Commentaires de relance des tiers-payants : le magasin note si la relance
-- a ete faite et quand. La cle identifie la ligne de paiement de facon stable
-- (numero de facture + date + assure), meme apres un nouvel import.
CREATE TABLE IF NOT EXISTS tiers_payant_commentaires (
  row_key TEXT PRIMARY KEY,
  comment TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
