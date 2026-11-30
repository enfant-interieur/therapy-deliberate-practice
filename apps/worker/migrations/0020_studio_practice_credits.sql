CREATE TABLE studio_credit_orders (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  ledger_mode TEXT NOT NULL CHECK (ledger_mode IN ('test', 'live')),
  pack_id TEXT NOT NULL,
  principal_cents INTEGER NOT NULL CHECK (principal_cents BETWEEN 500 AND 3000),
  return_origin TEXT NOT NULL,
  stripe_session_id TEXT UNIQUE,
  stripe_payment_intent_id TEXT UNIQUE,
  created_at INTEGER NOT NULL,
  paid_at INTEGER,
  reversed_cents INTEGER NOT NULL DEFAULT 0 CHECK (reversed_cents BETWEEN 0 AND principal_cents),
  payment_hold INTEGER NOT NULL DEFAULT 0 CHECK (payment_hold IN (0, 1)),
  reconciliation_pending INTEGER NOT NULL DEFAULT 0 CHECK (reconciliation_pending IN (0, 1)),
  reconciliation_generation INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX studio_credit_orders_account_idx
  ON studio_credit_orders (user_id, ledger_mode, created_at);

CREATE TABLE studio_credit_attempts (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  ledger_mode TEXT NOT NULL CHECK (ledger_mode IN ('test', 'live')),
  session_item_id TEXT NOT NULL,
  input_mode TEXT NOT NULL CHECK (input_mode IN ('audio', 'typed')),
  response_digest TEXT NOT NULL,
  rate_version TEXT NOT NULL,
  maximum_micros INTEGER NOT NULL CHECK (maximum_micros > 0),
  state TEXT NOT NULL CHECK (state IN ('held', 'settled', 'released')),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  settled_at INTEGER,
  compute_nanos INTEGER CHECK (compute_nanos >= 0),
  charged_micros INTEGER CHECK (charged_micros BETWEEN 0 AND maximum_micros)
);

CREATE INDEX studio_credit_attempts_account_idx
  ON studio_credit_attempts (user_id, ledger_mode, created_at);

CREATE VIEW studio_credit_balances AS
WITH movements AS (
  SELECT user_id, ledger_mode,
    CASE WHEN paid_at IS NOT NULL THEN (principal_cents - reversed_cents) * 10000 ELSE 0 END AS delta,
    0 AS reserved,
    MAX(payment_hold, reconciliation_pending) AS blocked
  FROM studio_credit_orders
  UNION ALL
  SELECT user_id, ledger_mode,
    CASE WHEN state = 'settled' THEN -charged_micros ELSE 0 END AS delta,
    CASE WHEN state = 'held' AND expires_at > unixepoch('subsec') * 1000 THEN maximum_micros ELSE 0 END AS reserved,
    0 AS blocked
  FROM studio_credit_attempts
)
SELECT user_id, ledger_mode, SUM(delta) AS balance_micros,
  SUM(delta) - SUM(reserved) AS available_micros, MAX(blocked) AS blocked
FROM movements
GROUP BY user_id, ledger_mode;

-- The monetary settlement and the assessed response share the same transaction.
-- This also rejects accidental use of a held attempt ID from another code path.
CREATE TRIGGER studio_credit_settle_on_completion
AFTER UPDATE OF completed_at ON attempts
WHEN OLD.completed_at IS NULL AND NEW.completed_at IS NOT NULL
  AND EXISTS (SELECT 1 FROM studio_credit_attempts WHERE id = NEW.id)
BEGIN
  UPDATE studio_credit_attempts
  SET state = 'settled', settled_at = NEW.completed_at
  WHERE id = NEW.id AND user_id = NEW.user_id AND session_item_id = NEW.session_item_id
    AND state = 'held' AND expires_at > unixepoch('subsec') * 1000
    AND compute_nanos IS NOT NULL AND charged_micros IS NOT NULL;
  SELECT CASE WHEN changes() != 1 THEN RAISE(ABORT, 'STUDIO_CREDIT_HOLD_INVALID') END;
END;
