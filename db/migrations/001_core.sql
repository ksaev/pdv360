-- MON FLUX — schéma métier (les tables d'authentification "user", "session",
-- "account", "verification" sont créées par Better Auth avant ce fichier).
--
-- Principes :
--  * Montants en francs CFA entiers (BIGINT) : aucune virgule flottante.
--  * Les soldes ne sont JAMAIS stockés : ils sont recalculés à partir des
--    mouvements (cash_movements) des opérations au statut 'validated'.
--  * Une opération validée n'est jamais supprimée : elle est annulée
--    (status = 'voided', motif obligatoire) et l'annulation est journalisée.

CREATE TABLE IF NOT EXISTS app_settings (
  user_id        TEXT PRIMARY KEY REFERENCES "user"(id) ON DELETE CASCADE,
  business_name  TEXT NOT NULL DEFAULT 'MON FLUX',
  currency       TEXT NOT NULL DEFAULT 'XOF',
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Compteurs séquentiels (références d'opérations, numéros de reçus)
CREATE TABLE IF NOT EXISTS counters (
  user_id  TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  key      TEXT NOT NULL,
  value    BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, key)
);

-- Services de paiement mobile (Orange Money, Wave, MTN MoMo, …)
CREATE TABLE IF NOT EXISTS services (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  color       TEXT NOT NULL DEFAULT '#2563eb',
  -- 'instant' : la commission est créditée sur le portefeuille à chaque opération
  -- 'periodic': la commission est due par l'opérateur et versée plus tard
  commission_settlement TEXT NOT NULL DEFAULT 'periodic'
    CHECK (commission_settlement IN ('instant','periodic')),
  active      BOOLEAN NOT NULL DEFAULT true,
  sort_order  INT NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, name)
);

-- Portefeuilles : espèces (physique) ou électronique, PDV ou personnel.
CREATE TABLE IF NOT EXISTS wallets (
  id             TEXT PRIMARY KEY,
  user_id        TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  name           TEXT NOT NULL,
  kind           TEXT NOT NULL CHECK (kind IN ('cash','electronic')),
  scope          TEXT NOT NULL CHECK (scope IN ('pdv','personal')),
  service_id     TEXT REFERENCES services(id),
  allow_negative BOOLEAN NOT NULL DEFAULT false,
  active         BOOLEAN NOT NULL DEFAULT true,
  sort_order     INT NOT NULL DEFAULT 0,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, name),
  CHECK (kind = 'electronic' OR service_id IS NULL)
);
-- Un seul portefeuille PDV électronique par service
CREATE UNIQUE INDEX IF NOT EXISTS wallets_pdv_service_uq
  ON wallets(user_id, service_id) WHERE scope = 'pdv' AND service_id IS NOT NULL;

-- Grille tarifaire : frais client et commission opérateur par service,
-- type d'opération et tranche de montant.
CREATE TABLE IF NOT EXISTS tariff_rules (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  service_id  TEXT NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  operation   TEXT NOT NULL CHECK (operation IN ('deposit','withdrawal')),
  kind        TEXT NOT NULL CHECK (kind IN ('fee','commission')),
  min_amount  BIGINT NOT NULL DEFAULT 0 CHECK (min_amount >= 0),
  max_amount  BIGINT CHECK (max_amount IS NULL OR max_amount >= min_amount),
  mode        TEXT NOT NULL CHECK (mode IN ('fixed','percent')),
  -- fixed : montant en F CFA ; percent : points de base (100 = 1 %)
  value       BIGINT NOT NULL CHECK (value >= 0),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tariff_rules_lookup ON tariff_rules(user_id, service_id, operation, kind);

-- Personnes (fiches simples, pas de compte)
CREATE TABLE IF NOT EXISTS persons (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  phone       TEXT,
  notes       TEXT,
  archived    BOOLEAN NOT NULL DEFAULT false,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS persons_user_name ON persons(user_id, lower(name));

-- Types d'opérations (référentiel)
CREATE TABLE IF NOT EXISTS transaction_types (
  code                 TEXT PRIMARY KEY,
  label                TEXT NOT NULL,
  scope                TEXT NOT NULL CHECK (scope IN ('pdv','personal','internal')),
  receipt_kind         TEXT,
  signature_suggested  BOOLEAN NOT NULL DEFAULT false,
  sort_order           INT NOT NULL DEFAULT 0
);

INSERT INTO transaction_types (code, label, scope, receipt_kind, signature_suggested, sort_order) VALUES
  ('deposit',           'Dépôt',                       'pdv',      'deposit',    false, 10),
  ('withdrawal',        'Retrait',                     'pdv',      'withdrawal', false, 20),
  ('commission_payout', 'Versement de commissions',    'pdv',      'custom',     false, 30),
  ('received',          'Argent reçu',                 'personal', 'received',   true,  40),
  ('given',             'Argent remis',                'personal', 'given',      true,  50),
  ('expense',           'Dépense',                     'personal', 'custom',     false, 60),
  ('advance',           'Avance',                      'personal', 'given',      true,  70),
  ('repayment',         'Remboursement',               'personal', 'repayment',  true,  80),
  ('transfer_for_other','Transfert pour autrui',       'personal', 'given',      true,  90),
  ('transfer',          'Transfert entre portefeuilles','internal','custom',     false, 100),
  ('opening',           'Solde d''ouverture',          'internal', 'custom',     false, 110),
  ('adjustment',        'Ajustement / écart',          'internal', 'custom',     false, 120)
ON CONFLICT (code) DO UPDATE SET label = EXCLUDED.label, scope = EXCLUDED.scope,
  receipt_kind = EXCLUDED.receipt_kind, signature_suggested = EXCLUDED.signature_suggested,
  sort_order = EXCLUDED.sort_order;

-- Opérations
CREATE TABLE IF NOT EXISTS transactions (
  id               TEXT PRIMARY KEY,
  user_id          TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  reference        TEXT NOT NULL,             -- référence interne MON FLUX (OP-2026-000001)
  external_ref     TEXT,                      -- référence opérateur (ID de transaction)
  idempotency_key  TEXT NOT NULL,             -- empêche la double saisie
  type             TEXT NOT NULL REFERENCES transaction_types(code),
  scope            TEXT NOT NULL CHECK (scope IN ('pdv','personal','internal')),
  status           TEXT NOT NULL DEFAULT 'validated' CHECK (status IN ('validated','voided')),
  -- Montant transactionnel (principal). Jamais un bénéfice en soi.
  amount           BIGINT NOT NULL CHECK (amount > 0),
  fee              BIGINT NOT NULL DEFAULT 0 CHECK (fee >= 0),        -- frais perçus du client
  commission       BIGINT NOT NULL DEFAULT 0 CHECK (commission >= 0), -- commission opérateur
  commission_credited BOOLEAN NOT NULL DEFAULT false,
  cash_amount      BIGINT,                    -- total encaissé (dépôt) / espèces remises (retrait)
  direction        SMALLINT,                  -- +1 entrée / -1 sortie (ajustement)
  service_id       TEXT REFERENCES services(id),
  wallet_id        TEXT REFERENCES wallets(id),
  counter_wallet_id TEXT REFERENCES wallets(id),
  person_id        TEXT REFERENCES persons(id),
  commitment_id    TEXT,                      -- remboursement : engagement concerné
  customer_name    TEXT,
  customer_phone   TEXT,
  category         TEXT,
  motive           TEXT,
  notes            TEXT,
  occurred_at      TIMESTAMPTZ NOT NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  voided_at        TIMESTAMPTZ,
  void_reason      TEXT,
  replaces_id      TEXT REFERENCES transactions(id),  -- correction : nouvelle opération remplaçant une annulée
  UNIQUE (user_id, reference),
  UNIQUE (user_id, idempotency_key),
  CHECK (status = 'validated' OR (voided_at IS NOT NULL AND void_reason IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS tx_user_date ON transactions(user_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS tx_user_type ON transactions(user_id, type);
CREATE INDEX IF NOT EXISTS tx_person ON transactions(person_id);
-- Une même référence opérateur ne peut être comptée qu'une fois par service
CREATE UNIQUE INDEX IF NOT EXISTS tx_external_ref_uq
  ON transactions(user_id, service_id, lower(external_ref))
  WHERE external_ref IS NOT NULL AND status = 'validated';

-- Mouvements de fonds : une ligne par portefeuille touché (montant signé).
-- La somme des mouvements des opérations validées = solde du portefeuille.
CREATE TABLE IF NOT EXISTS cash_movements (
  id              BIGSERIAL PRIMARY KEY,
  transaction_id  TEXT NOT NULL REFERENCES transactions(id),
  wallet_id       TEXT NOT NULL REFERENCES wallets(id),
  amount          BIGINT NOT NULL CHECK (amount <> 0),
  label           TEXT NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cm_wallet ON cash_movements(wallet_id);
CREATE INDEX IF NOT EXISTS cm_tx ON cash_movements(transaction_id);

-- Engagements (dettes / créances)
CREATE TABLE IF NOT EXISTS commitments (
  id                     TEXT PRIMARY KEY,
  user_id                TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  person_id              TEXT NOT NULL REFERENCES persons(id),
  -- receivable : la personne me doit (à récupérer) ; payable : je dois (à rembourser)
  direction              TEXT NOT NULL CHECK (direction IN ('receivable','payable')),
  principal              BIGINT NOT NULL CHECK (principal > 0),
  origin_transaction_id  TEXT NOT NULL UNIQUE REFERENCES transactions(id),
  label                  TEXT,
  due_date               DATE,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS commitments_person ON commitments(person_id);

ALTER TABLE transactions DROP CONSTRAINT IF EXISTS transactions_commitment_fk;
ALTER TABLE transactions ADD CONSTRAINT transactions_commitment_fk
  FOREIGN KEY (commitment_id) REFERENCES commitments(id);

-- Remboursements : chaque remboursement est une opération distincte liée à l'engagement
CREATE TABLE IF NOT EXISTS repayments (
  id              TEXT PRIMARY KEY,
  commitment_id   TEXT NOT NULL REFERENCES commitments(id),
  transaction_id  TEXT NOT NULL UNIQUE REFERENCES transactions(id),
  amount          BIGINT NOT NULL CHECK (amount > 0),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS repayments_commitment ON repayments(commitment_id);

-- Fichiers (justificatifs, signatures) : Cloudflare R2 si configuré, sinon base.
CREATE TABLE IF NOT EXISTS documents (
  id              TEXT PRIMARY KEY,
  user_id         TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  transaction_id  TEXT REFERENCES transactions(id),
  kind            TEXT NOT NULL CHECK (kind IN ('attachment','signature')),
  filename        TEXT NOT NULL,
  mime            TEXT NOT NULL,
  size            INT NOT NULL,
  sha256          TEXT NOT NULL,
  storage         TEXT NOT NULL CHECK (storage IN ('r2','db')),
  storage_key     TEXT,
  data            BYTEA,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS documents_tx ON documents(transaction_id);

-- Signatures manuscrites (jamais ajoutées automatiquement)
CREATE TABLE IF NOT EXISTS signatures (
  id              TEXT PRIMARY KEY,
  user_id         TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  transaction_id  TEXT NOT NULL REFERENCES transactions(id),
  document_id     TEXT NOT NULL REFERENCES documents(id),
  signer_name     TEXT NOT NULL,
  signer_role     TEXT,
  consent_text    TEXT NOT NULL,
  sha256          TEXT NOT NULL,
  user_agent      TEXT,
  signed_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS signatures_tx ON signatures(transaction_id);

-- Modèles de reçus (modifiables, versionnés)
CREATE TABLE IF NOT EXISTS receipt_templates (
  id            TEXT PRIMARY KEY,
  user_id       TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  receipt_kind  TEXT NOT NULL CHECK (receipt_kind IN ('deposit','withdrawal','received','given','repayment','custom')),
  format        TEXT NOT NULL CHECK (format IN ('58mm','80mm','A5','A4')),
  config        JSONB NOT NULL,
  is_default    BOOLEAN NOT NULL DEFAULT false,
  version       INT NOT NULL DEFAULT 1,
  archived      BOOLEAN NOT NULL DEFAULT false,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS receipt_templates_default_uq
  ON receipt_templates(user_id, receipt_kind) WHERE is_default AND NOT archived;

-- Reçus émis : instantané figé (modèle + données) — jamais modifié.
CREATE TABLE IF NOT EXISTS receipts (
  id                TEXT PRIMARY KEY,
  user_id           TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  transaction_id    TEXT NOT NULL REFERENCES transactions(id),
  template_id       TEXT REFERENCES receipt_templates(id),
  template_version  INT,
  number            TEXT NOT NULL,
  format            TEXT NOT NULL,
  snapshot          JSONB NOT NULL,
  sha256            TEXT NOT NULL,
  issued_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, number)
);
CREATE INDEX IF NOT EXISTS receipts_tx ON receipts(transaction_id);

-- Journal d'audit (append-only)
CREATE TABLE IF NOT EXISTS audit_logs (
  id          BIGSERIAL PRIMARY KEY,
  user_id     TEXT NOT NULL,
  action      TEXT NOT NULL,
  entity      TEXT NOT NULL,
  entity_id   TEXT,
  data        JSONB,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS audit_user_date ON audit_logs(user_id, created_at DESC);

-- Immutabilité : les reçus émis, mouvements et journaux ne peuvent être ni
-- modifiés ni supprimés (hors suppression du compte utilisateur).
CREATE OR REPLACE FUNCTION mf_forbid_change() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Modification interdite sur % (données probantes immuables)', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS receipts_immutable ON receipts;
CREATE TRIGGER receipts_immutable BEFORE UPDATE OR DELETE ON receipts
  FOR EACH ROW EXECUTE FUNCTION mf_forbid_change();
DROP TRIGGER IF EXISTS cash_movements_immutable ON cash_movements;
CREATE TRIGGER cash_movements_immutable BEFORE UPDATE OR DELETE ON cash_movements
  FOR EACH ROW EXECUTE FUNCTION mf_forbid_change();
DROP TRIGGER IF EXISTS audit_logs_immutable ON audit_logs;
CREATE TRIGGER audit_logs_immutable BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION mf_forbid_change();
DROP TRIGGER IF EXISTS signatures_immutable ON signatures;
CREATE TRIGGER signatures_immutable BEFORE UPDATE OR DELETE ON signatures
  FOR EACH ROW EXECUTE FUNCTION mf_forbid_change();

-- Une opération validée ne peut pas être supprimée, et seuls le statut
-- d'annulation peut évoluer (validated -> voided, une seule fois).
CREATE OR REPLACE FUNCTION mf_guard_transactions() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Suppression d''opération interdite : utilisez l''annulation tracée';
  END IF;
  IF OLD.status = 'voided' THEN
    RAISE EXCEPTION 'Opération déjà annulée : aucune modification possible';
  END IF;
  IF NEW.status <> 'voided'
     OR NEW.amount IS DISTINCT FROM OLD.amount
     OR NEW.fee IS DISTINCT FROM OLD.fee
     OR NEW.commission IS DISTINCT FROM OLD.commission
     OR NEW.cash_amount IS DISTINCT FROM OLD.cash_amount
     OR NEW.wallet_id IS DISTINCT FROM OLD.wallet_id
     OR NEW.counter_wallet_id IS DISTINCT FROM OLD.counter_wallet_id
     OR NEW.type IS DISTINCT FROM OLD.type
     OR NEW.reference IS DISTINCT FROM OLD.reference
     OR NEW.occurred_at IS DISTINCT FROM OLD.occurred_at THEN
    RAISE EXCEPTION 'Une opération validée ne se modifie pas : annulez-la puis saisissez une correction';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS transactions_guard ON transactions;
CREATE TRIGGER transactions_guard BEFORE UPDATE OR DELETE ON transactions
  FOR EACH ROW EXECUTE FUNCTION mf_guard_transactions();
