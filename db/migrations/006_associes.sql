-- PDV 360 — comptes associés : un registre commun à DEUX organisations.
--
-- Règle : celui qui déclare s'engage, l'autre confirme ou refuse. Seuls les mouvements
-- confirmés par les deux côtés comptent dans le solde. Rien ne se modifie ni ne se supprime :
-- une erreur s'annule d'un commun accord, et chaque étape reste dans l'historique.
--
-- Côté A = organisation qui a ouvert le compte ; côté B = associé qui l'a rejoint.
-- Solde = (versé par A) - (versé par B). Positif : B doit à A. Négatif : A doit à B.

INSERT INTO transaction_types (code, label, scope, receipt_kind, signature_suggested, sort_order) VALUES
  ('partner_in',  'Reçu d''un associé',  'internal', 'received', false, 130),
  ('partner_out', 'Versé à un associé',  'internal', 'given',    false, 140)
ON CONFLICT (code) DO NOTHING;

CREATE TABLE IF NOT EXISTS partnerships (
  id                TEXT PRIMARY KEY,
  org_a             TEXT NOT NULL REFERENCES organizations(id),
  org_b             TEXT REFERENCES organizations(id),
  name_a            TEXT NOT NULL,               -- nom de A tel que B le voit
  name_b            TEXT NOT NULL,               -- nom de B tel que A le voit
  phone_a           TEXT,
  phone_b           TEXT,
  token_hash        TEXT UNIQUE,                 -- lien d'invitation : seul le condensat est stocké
  token_expires_at  TIMESTAMPTZ,
  created_by        TEXT DEFAULT NULLIF(current_setting('app.actor_id', true), ''),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  joined_by         TEXT,
  joined_at         TIMESTAMPTZ,
  closed_at         TIMESTAMPTZ,
  CHECK (org_b IS NULL OR org_b <> org_a)
);
CREATE INDEX IF NOT EXISTS partnerships_a ON partnerships(org_a);
CREATE INDEX IF NOT EXISTS partnerships_b ON partnerships(org_b);
-- Un seul compte ouvert entre deux mêmes organisations.
CREATE UNIQUE INDEX IF NOT EXISTS partnerships_pair_uq
  ON partnerships(LEAST(org_a, org_b), GREATEST(org_a, org_b)) WHERE org_b IS NOT NULL AND closed_at IS NULL;

CREATE TABLE IF NOT EXISTS partner_movements (
  id                 TEXT PRIMARY KEY,
  partnership_id     TEXT NOT NULL REFERENCES partnerships(id),
  number             INT NOT NULL,
  idempotency_key    TEXT NOT NULL,
  -- transfer : fonds remis à l'autre ; third_party : tiers rechargé pour le compte de l'autre ; opening : solde de départ
  kind               TEXT NOT NULL CHECK (kind IN ('transfer','third_party','opening')),
  payer              TEXT NOT NULL CHECK (payer IN ('a','b')),
  amount             BIGINT NOT NULL CHECK (amount > 0),
  channel            TEXT CHECK (channel IN ('cash','uv')),
  operator           TEXT,
  beneficiary_name   TEXT,
  beneficiary_phone  TEXT,
  external_ref       TEXT,
  note               TEXT,
  occurred_at        TIMESTAMPTZ NOT NULL,
  declared_side      TEXT NOT NULL CHECK (declared_side IN ('a','b')),
  declared_by        TEXT DEFAULT NULLIF(current_setting('app.actor_id', true), ''),
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  status             TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','refused','cancelled','voided')),
  decided_at         TIMESTAMPTZ,
  -- annulation d'un mouvement confirmé : demandée par un côté, acceptée par l'autre
  void_side          TEXT CHECK (void_side IN ('a','b')),
  void_reason        TEXT,
  -- écritures de caisse correspondantes, chacune visible de son seul propriétaire
  tx_a               TEXT REFERENCES transactions(id),
  tx_b               TEXT REFERENCES transactions(id),
  UNIQUE (partnership_id, number),
  UNIQUE (partnership_id, idempotency_key),
  CHECK (kind = 'opening' OR channel IS NOT NULL),
  CHECK (kind <> 'third_party' OR beneficiary_name IS NOT NULL OR beneficiary_phone IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS partner_movements_list ON partner_movements(partnership_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS partner_movements_tx_a ON partner_movements(tx_a) WHERE tx_a IS NOT NULL;
CREATE INDEX IF NOT EXISTS partner_movements_tx_b ON partner_movements(tx_b) WHERE tx_b IS NOT NULL;

-- Historique commun, en ajout seul.
CREATE TABLE IF NOT EXISTS partner_events (
  id           BIGSERIAL PRIMARY KEY,
  movement_id  TEXT NOT NULL REFERENCES partner_movements(id),
  side         TEXT NOT NULL CHECK (side IN ('a','b')),
  action       TEXT NOT NULL CHECK (action IN ('declared','confirmed','refused','cancelled','void_requested','void_declined','voided')),
  actor_id     TEXT DEFAULT NULLIF(current_setting('app.actor_id', true), ''),
  note         TEXT,
  at           TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS partner_events_mv ON partner_events(movement_id, id);
DROP TRIGGER IF EXISTS partner_events_immutable ON partner_events;
CREATE TRIGGER partner_events_immutable BEFORE UPDATE OR DELETE ON partner_events
  FOR EACH ROW EXECUTE FUNCTION mf_forbid_change();

CREATE OR REPLACE FUNCTION mf_guard_partner_movements() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Suppression interdite : un mouvement entre associés s''annule d''un commun accord';
  END IF;
  IF (NEW.partnership_id, NEW.number, NEW.kind, NEW.payer, NEW.amount, NEW.channel, NEW.operator, NEW.beneficiary_name,
      NEW.beneficiary_phone, NEW.external_ref, NEW.note, NEW.occurred_at, NEW.declared_side, NEW.declared_by, NEW.created_at)
     IS DISTINCT FROM
     (OLD.partnership_id, OLD.number, OLD.kind, OLD.payer, OLD.amount, OLD.channel, OLD.operator, OLD.beneficiary_name,
      OLD.beneficiary_phone, OLD.external_ref, OLD.note, OLD.occurred_at, OLD.declared_side, OLD.declared_by, OLD.created_at) THEN
    RAISE EXCEPTION 'Un mouvement déclaré ne se modifie pas';
  END IF;
  IF NEW.status <> OLD.status AND NOT (
       (OLD.status = 'pending' AND NEW.status IN ('confirmed','refused','cancelled'))
    OR (OLD.status = 'confirmed' AND NEW.status = 'voided' AND OLD.void_side IS NOT NULL)) THEN
    RAISE EXCEPTION 'Changement de statut interdit (% vers %)', OLD.status, NEW.status;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS partner_movements_guard ON partner_movements;
CREATE TRIGGER partner_movements_guard BEFORE UPDATE OR DELETE ON partner_movements
  FOR EACH ROW EXECUTE FUNCTION mf_guard_partner_movements();

INSERT INTO help_articles (id, slug, title, category, kind, summary, body, context, sort_order) VALUES
('ha_associes', 'comptes-associes', 'Suivre les fonds avec un associé', 'Trésorerie', 'article',
 'Un compte commun où chaque mouvement est confirmé par les deux côtés.',
 E'1. Dans « Associés », ajoutez votre associé puis envoyez-lui le lien. Il crée son compte ou se connecte.\n2. Quand de l''argent passe entre vous, l''un des deux le déclare : envoi en espèces ou en UV, ou recharge d''une autre personne pour le compte de l''autre.\n3. L''autre confirme, ou refuse en donnant la raison. Tant qu''il n''a pas confirmé, le solde ne change pas.\n4. Le solde indique qui doit combien à l''autre. Vous voyez tous les deux les mêmes lignes.\n\nVous pouvez indiquer la caisse ou la puce concernée chez vous : son solde est mis à jour. Votre associé ne voit jamais vos caisses ni vos opérations.\n\nUne erreur après confirmation s''annule d''un commun accord. PDV 360 enregistre vos déclarations, il ne vérifie pas le transfert auprès de l''opérateur.',
 '/associes', 65)
ON CONFLICT (id) DO NOTHING;
