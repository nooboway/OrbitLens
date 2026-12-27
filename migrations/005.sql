-- Orbit Final Sprint additive migration 005: opt-in shared purchasing observations.
-- Only metadata/digests/verdicts are stored; no private response bodies, secrets
-- or customer data. Unique settlement tx and evidence digest prevent duplicate
-- contributions. Scope is authenticated organizations (not Sybil-proof).
CREATE TABLE IF NOT EXISTS orbit.procurement_shared_observations (
  id uuid PRIMARY KEY,
  contributor_org text NOT NULL,
  contributor_pseudonym text NOT NULL,
  source_order_id uuid NOT NULL,
  source_attempt_id uuid NOT NULL,
  supplier_id text NOT NULL,
  capability_id text NOT NULL,
  validator_id text NOT NULL,
  validator_version text,
  criteria_hash text NOT NULL,
  network text NOT NULL,
  protocol text NOT NULL,
  price_micro bigint NOT NULL CHECK (price_micro > 0),
  settlement_tx_hash text NOT NULL UNIQUE,
  acceptance text NOT NULL CHECK (acceptance IN ('acceptable','invalid','unknown')),
  provenance text NOT NULL CHECK (provenance = 'SERVER_VALIDATED'),
  authoritative boolean NOT NULL CHECK (authoritative = true),
  simulated boolean NOT NULL CHECK (simulated = false),
  observed_at timestamptz NOT NULL,
  request_digest text,
  response_digest text,
  evidence_digest text NOT NULL UNIQUE,
  share_scope text NOT NULL DEFAULT 'network' CHECK (share_scope IN ('network')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS orbit_proc_shared_lookup
  ON orbit.procurement_shared_observations(capability_id, validator_id, criteria_hash, network, protocol, observed_at);
CREATE INDEX IF NOT EXISTS orbit_proc_shared_supplier
  ON orbit.procurement_shared_observations(supplier_id, capability_id);
ALTER TABLE orbit.procurement_shared_observations ENABLE ROW LEVEL SECURITY;
