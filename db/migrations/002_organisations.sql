-- PDV 360 — passage au multi-organisation.
--
-- Principe de migration SANS PERTE : chaque compte MON FLUX existant devient une
-- organisation dont l'identifiant est l'ancien identifiant utilisateur. Les données
-- métier gardent donc exactement leurs valeurs ; seule la colonne change de nom
-- (user_id → org_id). Aucune ligne n'est supprimée.
--
-- Isolation : toute donnée métier porte org_id ; chaque PDV a ses propres caisses
-- et puces (wallets.pos_id). Les opérations portent le PDV et leur auteur.

CREATE TABLE IF NOT EXISTS organizations (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  created_by  TEXT,
  whatsapp    TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS points_of_sale (
  id          TEXT PRIMARY KEY,
  org_id      TEXT NOT NULL REFERENCES organizations(id),
  name        TEXT NOT NULL,
  code        TEXT,
  address     TEXT,
  phone       TEXT,
  active      BOOLEAN NOT NULL DEFAULT true,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (org_id, name)
);

-- Membres : rôle par organisation ; pos_id restreint un agent à un PDV.
CREATE TABLE IF NOT EXISTS org_members (
  org_id      TEXT NOT NULL REFERENCES organizations(id),
  user_id     TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  role        TEXT NOT NULL CHECK (role IN ('owner','manager','agent','viewer')),
  pos_id      TEXT REFERENCES points_of_sale(id),
  active      BOOLEAN NOT NULL DEFAULT true,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, user_id)
);
CREATE INDEX IF NOT EXISTS org_members_user ON org_members(user_id);

-- Invitations : seul le condensat du jeton est stocké.
CREATE TABLE IF NOT EXISTS invitations (
  id           TEXT PRIMARY KEY,
  org_id       TEXT NOT NULL REFERENCES organizations(id),
  email        TEXT NOT NULL,
  role         TEXT NOT NULL CHECK (role IN ('manager','agent','viewer')),
  pos_id       TEXT REFERENCES points_of_sale(id),
  token_hash   TEXT NOT NULL UNIQUE,
  created_by   TEXT NOT NULL,
  expires_at   TIMESTAMPTZ NOT NULL,
  accepted_at  TIMESTAMPTZ,
  accepted_by  TEXT,
  revoked_at   TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Préférences utilisateur : organisation / PDV actifs, visite guidée.
CREATE TABLE IF NOT EXISTS user_prefs (
  user_id        TEXT PRIMARY KEY REFERENCES "user"(id) ON DELETE CASCADE,
  active_org_id  TEXT REFERENCES organizations(id),
  active_pos_id  TEXT REFERENCES points_of_sale(id),
  tour_done_at   TIMESTAMPTZ,
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 1. Organisations issues des comptes existants (identifiant conservé)
INSERT INTO organizations (id, name, created_by)
SELECT s.user_id, s.business_name, s.user_id FROM app_settings s
ON CONFLICT (id) DO NOTHING;

INSERT INTO points_of_sale (id, org_id, name)
SELECT 'pos_' || md5(o.id), o.id, 'PDV principal' FROM organizations o
ON CONFLICT DO NOTHING;

INSERT INTO org_members (org_id, user_id, role)
SELECT o.id, o.id, 'owner' FROM organizations o
WHERE EXISTS (SELECT 1 FROM "user" u WHERE u.id = o.id)
ON CONFLICT DO NOTHING;

-- 2. Les tables métier ne pointent plus vers "user" mais vers organizations
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT c.conrelid::regclass::text AS tbl, c.conname
      FROM pg_constraint c
     WHERE c.contype = 'f' AND c.confrelid = '"user"'::regclass
       AND c.conrelid::regclass::text IN ('app_settings','counters','services','wallets','tariff_rules','persons',
            'transactions','commitments','documents','signatures','receipt_templates','receipts')
  LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', r.tbl, r.conname);
  END LOOP;
END $$;

ALTER TABLE app_settings      RENAME COLUMN user_id TO org_id;
ALTER TABLE counters          RENAME COLUMN user_id TO org_id;
ALTER TABLE services          RENAME COLUMN user_id TO org_id;
ALTER TABLE wallets           RENAME COLUMN user_id TO org_id;
ALTER TABLE tariff_rules      RENAME COLUMN user_id TO org_id;
ALTER TABLE persons           RENAME COLUMN user_id TO org_id;
ALTER TABLE transactions      RENAME COLUMN user_id TO org_id;
ALTER TABLE commitments       RENAME COLUMN user_id TO org_id;
ALTER TABLE documents         RENAME COLUMN user_id TO org_id;
ALTER TABLE signatures        RENAME COLUMN user_id TO org_id;
ALTER TABLE receipt_templates RENAME COLUMN user_id TO org_id;
ALTER TABLE receipts          RENAME COLUMN user_id TO org_id;
ALTER TABLE audit_logs        RENAME COLUMN user_id TO org_id;

-- Jamais de suppression en cascade des données financières.
ALTER TABLE app_settings      ADD CONSTRAINT app_settings_org_fk      FOREIGN KEY (org_id) REFERENCES organizations(id);
ALTER TABLE counters          ADD CONSTRAINT counters_org_fk          FOREIGN KEY (org_id) REFERENCES organizations(id);
ALTER TABLE services          ADD CONSTRAINT services_org_fk          FOREIGN KEY (org_id) REFERENCES organizations(id);
ALTER TABLE wallets           ADD CONSTRAINT wallets_org_fk           FOREIGN KEY (org_id) REFERENCES organizations(id);
ALTER TABLE tariff_rules      ADD CONSTRAINT tariff_rules_org_fk      FOREIGN KEY (org_id) REFERENCES organizations(id);
ALTER TABLE persons           ADD CONSTRAINT persons_org_fk           FOREIGN KEY (org_id) REFERENCES organizations(id);
ALTER TABLE transactions      ADD CONSTRAINT transactions_org_fk      FOREIGN KEY (org_id) REFERENCES organizations(id);
ALTER TABLE commitments       ADD CONSTRAINT commitments_org_fk       FOREIGN KEY (org_id) REFERENCES organizations(id);
ALTER TABLE documents         ADD CONSTRAINT documents_org_fk         FOREIGN KEY (org_id) REFERENCES organizations(id);
ALTER TABLE signatures        ADD CONSTRAINT signatures_org_fk        FOREIGN KEY (org_id) REFERENCES organizations(id);
ALTER TABLE receipt_templates ADD CONSTRAINT receipt_templates_org_fk FOREIGN KEY (org_id) REFERENCES organizations(id);
ALTER TABLE receipts          ADD CONSTRAINT receipts_org_fk          FOREIGN KEY (org_id) REFERENCES organizations(id);

-- 3. Auteur des écritures : positionné par l'application (SET LOCAL app.actor_id) dans chaque transaction SQL.
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS actor_id TEXT DEFAULT NULLIF(current_setting('app.actor_id', true), '');
ALTER TABLE audit_logs ALTER COLUMN actor_id SET DEFAULT NULLIF(current_setting('app.actor_id', true), '');

-- 4. Portefeuilles par PDV
ALTER TABLE wallets ADD COLUMN IF NOT EXISTS pos_id TEXT REFERENCES points_of_sale(id);
UPDATE wallets w SET pos_id = 'pos_' || md5(w.org_id) WHERE w.scope = 'pdv' AND w.pos_id IS NULL;
ALTER TABLE wallets DROP CONSTRAINT IF EXISTS wallets_user_id_name_key;
CREATE UNIQUE INDEX IF NOT EXISTS wallets_name_uq ON wallets(org_id, COALESCE(pos_id, ''), name);
DROP INDEX IF EXISTS wallets_pdv_service_uq;
CREATE UNIQUE INDEX IF NOT EXISTS wallets_pos_service_uq
  ON wallets(pos_id, service_id) WHERE scope = 'pdv' AND service_id IS NOT NULL;
ALTER TABLE wallets ADD CONSTRAINT wallets_pdv_has_pos CHECK (scope <> 'pdv' OR pos_id IS NOT NULL);

-- 5. Opérations : PDV, auteur, origine (en ligne / hors ligne) — valeurs fixées à l'insertion.
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS pos_id TEXT REFERENCES points_of_sale(id);
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS created_by TEXT;
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS origin TEXT NOT NULL DEFAULT 'online';
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS device_id TEXT;
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS client_created_at TIMESTAMPTZ;
ALTER TABLE transactions DROP CONSTRAINT IF EXISTS transactions_origin_chk;
ALTER TABLE transactions ADD CONSTRAINT transactions_origin_chk CHECK (origin IN ('online','offline'));

-- Rattrapage des opérations existantes (garde désactivée le temps de cette seule mise à jour)
ALTER TABLE transactions DISABLE TRIGGER transactions_guard;
UPDATE transactions t SET
  created_by = COALESCE(t.created_by, t.org_id),
  pos_id = COALESCE(t.pos_id, (SELECT w.pos_id FROM wallets w WHERE w.id IN (t.wallet_id, t.counter_wallet_id) AND w.pos_id IS NOT NULL LIMIT 1));
ALTER TABLE transactions ENABLE TRIGGER transactions_guard;
ALTER TABLE transactions ALTER COLUMN created_by SET DEFAULT NULLIF(current_setting('app.actor_id', true), '');
CREATE INDEX IF NOT EXISTS tx_org_pos_date ON transactions(org_id, pos_id, occurred_at DESC);

-- Les nouvelles colonnes d'identité ne changent jamais après l'insertion.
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
     OR NEW.external_ref IS DISTINCT FROM OLD.external_ref
     OR NEW.occurred_at IS DISTINCT FROM OLD.occurred_at
     OR NEW.org_id IS DISTINCT FROM OLD.org_id
     OR NEW.pos_id IS DISTINCT FROM OLD.pos_id
     OR NEW.created_by IS DISTINCT FROM OLD.created_by
     OR NEW.origin IS DISTINCT FROM OLD.origin THEN
    RAISE EXCEPTION 'Une opération validée ne se modifie pas : annulez-la puis saisissez une correction';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 6. Préférences des comptes existants
INSERT INTO user_prefs (user_id, active_org_id, active_pos_id)
SELECT m.user_id, m.org_id, 'pos_' || md5(m.org_id) FROM org_members m
ON CONFLICT (user_id) DO NOTHING;
