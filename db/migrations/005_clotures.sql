-- PDV 360 — clôture de caisse avec billetage.
-- Une clôture constate un comptage physique : elle ne modifie JAMAIS les soldes.
-- Un écart se régularise explicitement par un ajustement (opération tracée).
CREATE TABLE IF NOT EXISTS cash_closings (
  id             TEXT PRIMARY KEY,
  org_id         TEXT NOT NULL REFERENCES organizations(id),
  pos_id         TEXT REFERENCES points_of_sale(id),
  wallet_id      TEXT NOT NULL REFERENCES wallets(id),
  expected       BIGINT NOT NULL,
  counted        BIGINT NOT NULL CHECK (counted >= 0),
  difference     BIGINT GENERATED ALWAYS AS (counted - expected) STORED,
  denominations  JSONB NOT NULL DEFAULT '{}'::jsonb,
  note           TEXT,
  closed_by      TEXT DEFAULT NULLIF(current_setting('app.actor_id', true), ''),
  closed_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cash_closings_org ON cash_closings(org_id, closed_at DESC);

DROP TRIGGER IF EXISTS cash_closings_immutable ON cash_closings;
CREATE TRIGGER cash_closings_immutable BEFORE UPDATE OR DELETE ON cash_closings
  FOR EACH ROW EXECUTE FUNCTION mf_forbid_change();
