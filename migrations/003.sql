-- Orbit procurement additive schema (migration 003).
-- Existing orbit.* evidence tables are untouched. All procurement tables are
-- additive, RLS-enabled, and accessed only through the server-side owner role.
CREATE TABLE IF NOT EXISTS orbit.procurement_actors (
  id text PRIMARY KEY,
  org_id text NOT NULL,
  actor text NOT NULL,
  role text NOT NULL CHECK (role IN ('requester','approver','admin')),
  digest text NOT NULL UNIQUE,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS orbit.procurement_offers (
  id text PRIMARY KEY,
  supplier_id text NOT NULL,
  supplier_name text NOT NULL,
  origin text NOT NULL,
  capability_id text NOT NULL,
  acceptance_validator_id text NOT NULL,
  method text NOT NULL,
  route text NOT NULL,
  description text,
  price_micro bigint NOT NULL CHECK (price_micro > 0),
  fees_micro bigint NOT NULL DEFAULT 0 CHECK (fees_micro >= 0),
  network text NOT NULL,
  protocol text NOT NULL,
  asset text,
  recipient text,
  source text NOT NULL,
  refund_terms text,
  active boolean NOT NULL DEFAULT true,
  expires_at timestamptz,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS orbit_proc_offers_cap ON orbit.procurement_offers(capability_id) WHERE active;

CREATE TABLE IF NOT EXISTS orbit.procurement_requisitions (
  id uuid PRIMARY KEY,
  org_id text NOT NULL,
  created_by text NOT NULL,
  capability_id text NOT NULL,
  task_spec jsonb NOT NULL,
  acceptance_criteria jsonb NOT NULL,
  budget_micro bigint NOT NULL CHECK (budget_micro > 0),
  max_attempts int NOT NULL CHECK (max_attempts BETWEEN 1 AND 10),
  policy jsonb NOT NULL,
  status text NOT NULL CHECK (status IN ('draft','deciding','decided','cancelled')),
  decision jsonb,
  decision_hash text,
  decision_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS orbit_proc_req_org ON orbit.procurement_requisitions(org_id, created_at DESC);

CREATE TABLE IF NOT EXISTS orbit.procurement_orders (
  id uuid PRIMARY KEY,
  requisition_id uuid NOT NULL REFERENCES orbit.procurement_requisitions(id),
  org_id text NOT NULL,
  created_by text NOT NULL,
  offer_snapshot jsonb NOT NULL,
  decision_snapshot jsonb NOT NULL,
  policy_snapshot jsonb NOT NULL,
  acceptance_criteria_snapshot jsonb NOT NULL,
  authorized_cap_micro bigint NOT NULL CHECK (authorized_cap_micro > 0),
  max_attempts int NOT NULL CHECK (max_attempts BETWEEN 1 AND 10),
  status text NOT NULL CHECK (status IN ('draft','pending_approval','authorized','executing','settlement_pending','settled','delivery_unknown','accepted','rejected','failed','cancelled')),
  approval_required boolean NOT NULL DEFAULT false,
  approval_id uuid,
  reserved_micro bigint NOT NULL DEFAULT 0 CHECK (reserved_micro >= 0),
  spent_micro bigint NOT NULL DEFAULT 0 CHECK (spent_micro >= 0),
  idempotency_key text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(org_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS orbit_proc_orders_org ON orbit.procurement_orders(org_id, created_at DESC);
CREATE INDEX IF NOT EXISTS orbit_proc_orders_req ON orbit.procurement_orders(requisition_id);

CREATE TABLE IF NOT EXISTS orbit.procurement_approvals (
  id uuid PRIMARY KEY,
  order_id uuid NOT NULL REFERENCES orbit.procurement_orders(id),
  org_id text NOT NULL,
  approver_id text NOT NULL,
  scope jsonb NOT NULL,
  token_digest text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS orbit.procurement_attempts (
  id uuid PRIMARY KEY,
  order_id uuid NOT NULL REFERENCES orbit.procurement_orders(id),
  org_id text NOT NULL,
  attempt_no int NOT NULL CHECK (attempt_no >= 1),
  state text NOT NULL CHECK (state IN ('executing','settlement_pending','settled','failed','delivery_unknown','accepted','rejected')),
  protocol text NOT NULL,
  network text NOT NULL,
  amount_micro bigint NOT NULL DEFAULT 0 CHECK (amount_micro >= 0),
  tx_hash text,
  trace_id text,
  delivery_result text,
  failure_class text,
  evidence jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(order_id, attempt_no)
);
CREATE UNIQUE INDEX IF NOT EXISTS orbit_proc_attempts_tx ON orbit.procurement_attempts(order_id, tx_hash) WHERE tx_hash IS NOT NULL;
CREATE INDEX IF NOT EXISTS orbit_proc_attempts_org ON orbit.procurement_attempts(org_id);

CREATE TABLE IF NOT EXISTS orbit.procurement_outcomes (
  id uuid PRIMARY KEY,
  attempt_id uuid NOT NULL UNIQUE REFERENCES orbit.procurement_attempts(id),
  order_id uuid NOT NULL REFERENCES orbit.procurement_orders(id),
  org_id text NOT NULL,
  acceptance text NOT NULL CHECK (acceptance IN ('acceptable','invalid','unknown','failed_settlement')),
  checks jsonb NOT NULL DEFAULT '{}'::jsonb,
  evidence jsonb NOT NULL DEFAULT '{}'::jsonb,
  simulated boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS orbit.procurement_performance (
  org_id text NOT NULL,
  supplier_id text NOT NULL,
  capability_id text NOT NULL,
  n_acceptable int NOT NULL DEFAULT 0 CHECK (n_acceptable >= 0),
  n_invalid int NOT NULL DEFAULT 0 CHECK (n_invalid >= 0),
  n_unknown int NOT NULL DEFAULT 0 CHECK (n_unknown >= 0),
  n_settlement_failed int NOT NULL DEFAULT 0 CHECK (n_settlement_failed >= 0),
  confirmed_refund_micro bigint NOT NULL DEFAULT 0 CHECK (confirmed_refund_micro >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, supplier_id, capability_id)
);

CREATE TABLE IF NOT EXISTS orbit.procurement_savings (
  id uuid PRIMARY KEY,
  order_id uuid NOT NULL UNIQUE REFERENCES orbit.procurement_orders(id),
  org_id text NOT NULL,
  orbit_cost_micro bigint NOT NULL,
  orbit_acceptable int NOT NULL,
  baseline_kind text NOT NULL,
  baseline_offer_id text,
  baseline_cost_micro bigint,
  baseline_acceptable int,
  projected_savings_micro bigint,
  realized_savings_micro bigint,
  realized_savings_pct numeric(10,2),
  claimable boolean NOT NULL DEFAULT false,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS orbit.procurement_budgets (
  org_id text NOT NULL,
  day date NOT NULL,
  limit_micro bigint NOT NULL CHECK (limit_micro >= 0),
  reserved_micro bigint NOT NULL DEFAULT 0 CHECK (reserved_micro >= 0),
  spent_micro bigint NOT NULL DEFAULT 0 CHECK (spent_micro >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, day),
  CHECK (reserved_micro + spent_micro <= limit_micro)
);

CREATE TABLE IF NOT EXISTS orbit.procurement_audit (
  id bigserial PRIMARY KEY,
  org_id text NOT NULL,
  entity_type text NOT NULL,
  entity_id text NOT NULL,
  event_type text NOT NULL,
  actor_id text,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS orbit_proc_audit_entity ON orbit.procurement_audit(org_id, entity_type, entity_id, created_at);

DO $$ DECLARE n text; BEGIN
  FOR n IN SELECT tablename FROM pg_tables WHERE schemaname='orbit' AND tablename LIKE 'procurement_%' LOOP
    EXECUTE format('ALTER TABLE orbit.%I ENABLE ROW LEVEL SECURITY', n);
  END LOOP;
END $$;
