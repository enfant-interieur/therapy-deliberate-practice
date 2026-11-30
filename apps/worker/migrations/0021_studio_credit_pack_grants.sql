-- A paid order carries its original grant. Null preserves face value for legacy orders.
ALTER TABLE studio_credit_orders ADD COLUMN granted_credits INTEGER
  CHECK (typeof(granted_credits) = 'integer' AND granted_credits BETWEEN 1 AND principal_cents
    OR granted_credits IS NULL);

CREATE VIEW studio_credit_order_amounts AS
WITH grants AS (
  SELECT id, user_id, ledger_mode, paid_at, principal_cents, reversed_cents,
    COALESCE(granted_credits, principal_cents) * 10000 AS granted_micros,
    MAX(payment_hold, reconciliation_pending) AS blocked
  FROM studio_credit_orders
)
SELECT id, user_id, ledger_mode, paid_at, granted_micros, blocked,
  (granted_micros * reversed_cents + principal_cents - 1) / principal_cents AS reversed_micros
FROM grants;

DROP VIEW studio_credit_balances;

CREATE VIEW studio_credit_balances AS
WITH movements AS (
  SELECT user_id, ledger_mode,
    CASE WHEN paid_at IS NOT NULL THEN granted_micros - reversed_micros ELSE 0 END AS delta,
    0 AS reserved, blocked
  FROM studio_credit_order_amounts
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
