-- Orbit Final Hardening additive migration 006:
-- 1. Authoritative server-observed execution challenges (non-custodial two-step flow).
-- 2. Canonical evidence records, explicit trust classification, observer & merchant signatures,
--    and Soroban commitment registry references on outcomes and shared observations.
-- 3. Revocation/supersession and payer address metadata for Sybil & concentration controls.
-- Legacy rows remain intact with server_observed=false and evidence_class='CLIENT_SUBMITTED'.

CREATE TABLE IF NOT EXISTS orbit.procurement_challenges (
  id uuid PRIMARY KEY,
  order_id uuid NOT NULL REFERENCES orbit.procurement_orders(id) ON DELETE CASCADE,
  attempt_id uuid NOT NULL REFERENCES orbit.procurement_attempts(id) ON DELETE CASCADE,
  org_id text NOT NULL,
  protocol text NOT NULL,
  supplier_url text NOT NULL,
  challenge_header text NOT NULL,
  challenge_terms jsonb NOT NULL,
  expected_settlement jsonb NOT NULL,
  request_digest text NOT NULL,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS orbit_proc_challenges_order
  ON orbit.procurement_challenges(order_id, attempt_id);
ALTER TABLE orbit.procurement_challenges ENABLE ROW LEVEL SECURITY;

ALTER TABLE orbit.procurement_outcomes
  ADD COLUMN IF NOT EXISTS evidence_class text NOT NULL DEFAULT 'CLIENT_SUBMITTED',
  ADD COLUMN IF NOT EXISTS server_observed boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS merchant_signed boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS canonical_evidence jsonb,
  ADD COLUMN IF NOT EXISTS observer_signature text,
  ADD COLUMN IF NOT EXISTS observer_public_key text,
  ADD COLUMN IF NOT EXISTS soroban_contract_id text,
  ADD COLUMN IF NOT EXISTS soroban_tx_hash text,
  ADD COLUMN IF NOT EXISTS soroban_ledger bigint;

ALTER TABLE orbit.procurement_shared_observations
  ADD COLUMN IF NOT EXISTS evidence_class text NOT NULL DEFAULT 'CLIENT_SUBMITTED',
  ADD COLUMN IF NOT EXISTS server_observed boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS merchant_signed boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS canonical_evidence jsonb,
  ADD COLUMN IF NOT EXISTS observer_signature text,
  ADD COLUMN IF NOT EXISTS observer_public_key text,
  ADD COLUMN IF NOT EXISTS soroban_contract_id text,
  ADD COLUMN IF NOT EXISTS soroban_tx_hash text,
  ADD COLUMN IF NOT EXISTS soroban_ledger bigint,
  ADD COLUMN IF NOT EXISTS payer_address text,
  ADD COLUMN IF NOT EXISTS revoked_at timestamptz,
  ADD COLUMN IF NOT EXISTS superseded_by text;

CREATE INDEX IF NOT EXISTS orbit_proc_shared_active_lookup
  ON orbit.procurement_shared_observations(capability_id, validator_id, criteria_hash, observed_at)
  WHERE revoked_at IS NULL AND superseded_by IS NULL;
