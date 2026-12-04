-- PDV 360 — références opérateur historisées, confirmations manuelles,
-- vérification publique des reçus (QR), centre d'aide et tickets.

-- 1. Références opérateur ajoutées / corrigées après coup (append-only).
--    La référence courante = dernière entrée. Les montants ne sont jamais touchés.
CREATE TABLE IF NOT EXISTS operator_references (
  id              BIGSERIAL PRIMARY KEY,
  org_id          TEXT NOT NULL REFERENCES organizations(id),
  transaction_id  TEXT NOT NULL REFERENCES transactions(id),
  reference       TEXT NOT NULL,
  previous        TEXT,
  reason          TEXT,
  set_by          TEXT DEFAULT NULLIF(current_setting('app.actor_id', true), ''),
  set_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS opref_tx ON operator_references(transaction_id, set_at DESC);
CREATE INDEX IF NOT EXISTS opref_lookup ON operator_references(org_id, lower(reference));

INSERT INTO operator_references (org_id, transaction_id, reference, previous, reason, set_by, set_at)
SELECT t.org_id, t.id, t.external_ref, NULL, 'Saisie initiale', t.created_by, t.created_at
  FROM transactions t
 WHERE t.external_ref IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM operator_references r WHERE r.transaction_id = t.id);

-- 2. Confirmation manuelle (un utilisateur habilité a vérifié sur son relevé opérateur).
CREATE TABLE IF NOT EXISTS operation_confirmations (
  id              BIGSERIAL PRIMARY KEY,
  org_id          TEXT NOT NULL REFERENCES organizations(id),
  transaction_id  TEXT NOT NULL UNIQUE REFERENCES transactions(id),
  note            TEXT,
  confirmed_by    TEXT DEFAULT NULLIF(current_setting('app.actor_id', true), ''),
  confirmed_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS operator_references_immutable ON operator_references;
CREATE TRIGGER operator_references_immutable BEFORE UPDATE OR DELETE ON operator_references
  FOR EACH ROW EXECUTE FUNCTION mf_forbid_change();
DROP TRIGGER IF EXISTS operation_confirmations_immutable ON operation_confirmations;
CREATE TRIGGER operation_confirmations_immutable BEFORE UPDATE OR DELETE ON operation_confirmations
  FOR EACH ROW EXECUTE FUNCTION mf_forbid_change();

-- Auteur de l'annulation
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS voided_by TEXT;

-- 3. Vérification publique : jeton aléatoire (256 bits) par reçu.
--    Les reçus existants reçoivent un jeton (le contenu figé n'est pas modifié).
ALTER TABLE receipts ADD COLUMN IF NOT EXISTS public_token TEXT
  DEFAULT replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
ALTER TABLE receipts ALTER COLUMN public_token DROP DEFAULT;
ALTER TABLE receipts ALTER COLUMN public_token SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS receipts_public_token_uq ON receipts(public_token);
ALTER TABLE receipts ADD COLUMN IF NOT EXISTS provisional_client_id TEXT;
-- Texte JSON exact de l'instantané (le JSONB ne conserve pas l'ordre des clés) : permet de
-- recalculer l'empreinte SHA-256 lors de la vérification publique.
ALTER TABLE receipts ADD COLUMN IF NOT EXISTS snapshot_raw TEXT;

-- 4. Centre d'aide (contenus validés par KSTA GROUP)
CREATE TABLE IF NOT EXISTS help_articles (
  id          TEXT PRIMARY KEY,
  slug        TEXT NOT NULL UNIQUE,
  title       TEXT NOT NULL,
  category    TEXT NOT NULL,
  kind        TEXT NOT NULL DEFAULT 'article' CHECK (kind IN ('article','faq','video','pdf')),
  summary     TEXT,
  body        TEXT NOT NULL DEFAULT '',
  media_url   TEXT,
  context     TEXT,           -- écran concerné pour l'aide contextuelle (ex. '/express')
  published   BOOLEAN NOT NULL DEFAULT true,
  sort_order  INT NOT NULL DEFAULT 0,
  updated_by  TEXT,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 5. Tickets d'assistance
CREATE TABLE IF NOT EXISTS support_tickets (
  id          TEXT PRIMARY KEY,
  org_id      TEXT NOT NULL REFERENCES organizations(id),
  user_id     TEXT NOT NULL,
  client_id   TEXT,           -- identifiant généré hors ligne (idempotence)
  subject     TEXT NOT NULL,
  category    TEXT NOT NULL DEFAULT 'question',
  status      TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','answered','closed')),
  context     JSONB,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (org_id, client_id)
);
CREATE TABLE IF NOT EXISTS support_messages (
  id          BIGSERIAL PRIMARY KEY,
  ticket_id   TEXT NOT NULL REFERENCES support_tickets(id),
  author_id   TEXT NOT NULL,
  from_staff  BOOLEAN NOT NULL DEFAULT false,
  body        TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS support_messages_ticket ON support_messages(ticket_id, created_at);
