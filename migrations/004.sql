-- Orbit Phase II additive hardening (migration 004).
-- Existing Phase I data is preserved; historical outcomes stay classified as
-- CALLER_ASSERTED and non-authoritative. Authoritative performance counters
-- live in new columns and only server-validated outcomes update them.

ALTER TABLE orbit.procurement_outcomes
  ADD COLUMN IF NOT EXISTS validation_provenance text NOT NULL DEFAULT 'CALLER_ASSERTED'
    CHECK (validation_provenance IN ('SERVER_VALIDATED','CALLER_ASSERTED','MERCHANT_ATTESTED','UNVERIFIED')),
  ADD COLUMN IF NOT EXISTS authoritative boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS validator_id text,
  ADD COLUMN IF NOT EXISTS validator_version text,
  ADD COLUMN IF NOT EXISTS criteria_version int,
  ADD COLUMN IF NOT EXISTS request_digest text,
  ADD COLUMN IF NOT EXISTS response_digest text,
  ADD COLUMN IF NOT EXISTS response_status int,
  ADD COLUMN IF NOT EXISTS response_content_type text,
  ADD COLUMN IF NOT EXISTS response_size int,
  ADD COLUMN IF NOT EXISTS latency_ms int,
  ADD COLUMN IF NOT EXISTS validation jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS merchant_attested boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS merchant_evidence jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS settlement_tx_hash text;

ALTER TABLE orbit.procurement_attempts
  ADD COLUMN IF NOT EXISTS evidence_provenance text NOT NULL DEFAULT 'UNVERIFIED',
  ADD COLUMN IF NOT EXISTS response_digest text,
  ADD COLUMN IF NOT EXISTS budget_day date,
  ADD COLUMN IF NOT EXISTS supplier_budget_reserved boolean NOT NULL DEFAULT false;

ALTER TABLE orbit.procurement_performance
  ADD COLUMN IF NOT EXISTS n_validated_acceptable int NOT NULL DEFAULT 0 CHECK (n_validated_acceptable >= 0),
  ADD COLUMN IF NOT EXISTS n_validated_invalid int NOT NULL DEFAULT 0 CHECK (n_validated_invalid >= 0),
  ADD COLUMN IF NOT EXISTS n_validated_unknown int NOT NULL DEFAULT 0 CHECK (n_validated_unknown >= 0),
  ADD COLUMN IF NOT EXISTS n_validated_settlement_failed int NOT NULL DEFAULT 0 CHECK (n_validated_settlement_failed >= 0),
  ADD COLUMN IF NOT EXISTS n_merchant_attested int NOT NULL DEFAULT 0 CHECK (n_merchant_attested >= 0);

CREATE TABLE IF NOT EXISTS orbit.procurement_supplier_budgets (
  org_id text NOT NULL,
  supplier_id text NOT NULL,
  day date NOT NULL,
  limit_micro bigint NOT NULL CHECK (limit_micro >= 0),
  reserved_micro bigint NOT NULL DEFAULT 0 CHECK (reserved_micro >= 0),
  spent_micro bigint NOT NULL DEFAULT 0 CHECK (spent_micro >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, supplier_id, day),
  CHECK (reserved_micro + spent_micro <= limit_micro)
);

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'orbit' AND c.relname = 'procurement_supplier_budgets'
  ) THEN
    NULL;
  END IF;
  ALTER TABLE orbit.procurement_supplier_budgets ENABLE ROW LEVEL SECURITY;
END $$;

CREATE INDEX IF NOT EXISTS orbit_proc_outcomes_digest ON orbit.procurement_outcomes(org_id, response_digest) WHERE response_digest IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS orbit_proc_outcomes_settlement_tx ON orbit.procurement_outcomes(settlement_tx_hash) WHERE settlement_tx_hash IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS orbit_proc_attempts_tx_global ON orbit.procurement_attempts(tx_hash) WHERE tx_hash IS NOT NULL;
CREATE INDEX IF NOT EXISTS orbit_proc_outcomes_attempt ON orbit.procurement_outcomes(attempt_id);
CREATE INDEX IF NOT EXISTS orbit_proc_attempts_order ON orbit.procurement_attempts(order_id, attempt_no);
CREATE INDEX IF NOT EXISTS orbit_proc_supplier_budgets_org ON orbit.procurement_supplier_budgets(org_id, day);
