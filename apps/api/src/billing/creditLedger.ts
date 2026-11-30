import {
  CREDIT_RATE_VERSION,
  practiceCeilingMicros,
  practicePriceMicros,
  type CreditInputMode,
  type CreditReceipt,
} from "@deliberate/shared";
import { and, eq, gt, sql } from "drizzle-orm";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import type { ApiDatabase } from "../db/types";
import type { CreditLedgerMode } from "./creditConfig";

const HOLD_MS = 15 * 60_000;

const creditAttempts = sqliteTable("studio_credit_attempts", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  mode: text("ledger_mode").notNull(),
  state: text("state").notNull(),
  expiresAt: integer("expires_at").notNull(),
  computeNanos: integer("compute_nanos"),
  chargedMicros: integer("charged_micros"),
});

export type CreditAttempt = {
  id: string;
  user_id: string;
  ledger_mode: CreditLedgerMode;
  session_item_id: string;
  input_mode: CreditInputMode;
  response_digest: string;
  rate_version: string;
  maximum_micros: number;
  state: "held" | "settled" | "released";
  expires_at: number;
  charged_micros: number | null;
  compute_nanos: number | null;
};

export type CreditAccount = {
  balanceMicros: number;
  availableMicros: number;
  blocked: boolean;
};

export const getCreditAccount = async (
  db: ApiDatabase,
  userId: string,
  mode: CreditLedgerMode,
): Promise<CreditAccount> => {
  const row = await db.get<{
    balance_micros: number;
    available_micros: number;
    blocked: number;
  }>(sql`
    SELECT balance_micros, available_micros, blocked FROM studio_credit_balances
    WHERE user_id = ${userId} AND ledger_mode = ${mode}
  `);
  return {
    balanceMicros: row?.balance_micros ?? 0,
    availableMicros: Math.max(0, row?.available_micros ?? 0),
    blocked: Boolean(row?.blocked || (row?.balance_micros ?? 0) < 0),
  };
};

export const getCreditAttempt = (db: ApiDatabase, id: string) =>
  db.get<CreditAttempt>(
    sql`SELECT * FROM studio_credit_attempts WHERE id = ${id}`,
  );

type ReserveInput = {
  id: string;
  userId: string;
  mode: CreditLedgerMode;
  sessionItemId: string;
  inputMode: CreditInputMode;
  digest: string;
  rateVersion: string;
  maximumMicros: number;
};

const classifyExisting = (row: CreditAttempt, input: ReserveInput) => {
  if (
    row.user_id !== input.userId ||
    row.ledger_mode !== input.mode ||
    row.session_item_id !== input.sessionItemId ||
    row.input_mode !== input.inputMode ||
    row.rate_version !== input.rateVersion ||
    row.maximum_micros !== input.maximumMicros ||
    row.response_digest !== input.digest
  )
    return { kind: "conflict" as const };
  if (row.state === "settled") return { kind: "replay" as const, row };
  if (row.state === "released" || row.expires_at <= Date.now())
    return { kind: "retry" as const };
  return { kind: "pending" as const };
};

export const reserveCreditAttempt = async (
  db: ApiDatabase,
  input: ReserveInput,
) => {
  const existing = await getCreditAttempt(db, input.id);
  if (existing) return classifyExisting(existing, input);
  if (
    input.rateVersion !== CREDIT_RATE_VERSION ||
    input.maximumMicros !== practiceCeilingMicros(input.inputMode)
  )
    return { kind: "stale" as const };
  const now = Date.now();
  const inserted = await db.get<CreditAttempt>(sql`
    INSERT INTO studio_credit_attempts
      (id, user_id, ledger_mode, session_item_id, input_mode, response_digest,
       rate_version, maximum_micros, state, created_at, expires_at)
    SELECT ${input.id}, ${input.userId}, ${input.mode}, ${input.sessionItemId},
      ${input.inputMode}, ${input.digest}, ${input.rateVersion}, ${input.maximumMicros},
      'held', ${now}, ${now + HOLD_MS}
    FROM studio_credit_balances
    WHERE user_id = ${input.userId} AND ledger_mode = ${input.mode}
      AND blocked = 0 AND available_micros >= ${input.maximumMicros}
      AND NOT EXISTS (SELECT 1 FROM attempts WHERE id = ${input.id})
      AND NOT EXISTS (
        SELECT 1 FROM studio_credit_attempts
        WHERE user_id = ${input.userId} AND ledger_mode = ${input.mode}
          AND state = 'held' AND expires_at > unixepoch('subsec') * 1000
      )
      AND (
        SELECT COUNT(*) FROM studio_credit_attempts
        WHERE user_id = ${input.userId} AND ledger_mode = ${input.mode}
          AND state != 'settled' AND response_digest != '' AND created_at > ${now - 3_600_000}
      ) < 5
    ON CONFLICT(id) DO NOTHING
    RETURNING *
  `);
  if (inserted) return { kind: "reserved" as const, row: inserted };
  const concurrent = await getCreditAttempt(db, input.id);
  if (concurrent) return classifyExisting(concurrent, input);
  const account = await getCreditAccount(db, input.userId, input.mode);
  if (account.blocked) return { kind: "blocked" as const };
  if (account.availableMicros < input.maximumMicros)
    return { kind: "insufficient" as const };
  return { kind: "busy" as const };
};

export const closeUnreceivedCreditAttempt = (
  db: ApiDatabase,
  id: string,
  userId: string,
  mode: CreditLedgerMode,
  itemId: string,
) => {
  const now = Date.now();
  // This tombstone prevents a delayed upload from charging after the learner has
  // checked an unreceived request and been told that they can try again.
  return db.run(sql`
    INSERT INTO studio_credit_attempts
      (id, user_id, ledger_mode, session_item_id, input_mode, response_digest,
       rate_version, maximum_micros, state, created_at, expires_at)
    SELECT ${id}, ${userId}, ${mode}, ${itemId}, 'typed', '',
      ${CREDIT_RATE_VERSION}, 1, 'released', ${now}, ${now}
    FROM practice_session_items AS item
    JOIN practice_sessions AS session ON session.id = item.session_id
    WHERE item.id = ${itemId} AND session.user_id = ${userId}
      AND NOT EXISTS (SELECT 1 FROM attempts WHERE id = ${id})
    ON CONFLICT(id) DO NOTHING
  `);
};

export const releaseCreditAttempt = (db: ApiDatabase, attempt: CreditAttempt) =>
  db.run(sql`
    UPDATE studio_credit_attempts SET state = 'released'
    WHERE id = ${attempt.id} AND user_id = ${attempt.user_id}
      AND ledger_mode = ${attempt.ledger_mode} AND state = 'held'
  `);

export const stageCreditCost = (
  db: ApiDatabase,
  attempt: CreditAttempt,
  computeNanos: number,
) => {
  const amount = practicePriceMicros(computeNanos, attempt.rate_version);
  if (
    !Number.isSafeInteger(computeNanos) ||
    amount <= 0 ||
    amount > attempt.maximum_micros
  ) {
    throw new Error("The measured practice charge exceeds the accepted quote.");
  }
  return db
    .update(creditAttempts)
    .set({ computeNanos, chargedMicros: amount })
    .where(
      and(
        eq(creditAttempts.id, attempt.id),
        eq(creditAttempts.userId, attempt.user_id),
        eq(creditAttempts.mode, attempt.ledger_mode),
        eq(creditAttempts.state, "held"),
        gt(creditAttempts.expiresAt, sql`unixepoch('subsec') * 1000`),
      ),
    );
};

export const creditReceipt = (
  attempt?: CreditAttempt,
): CreditReceipt | undefined => {
  if (
    attempt?.state !== "settled" ||
    attempt.charged_micros === null ||
    attempt.compute_nanos === null
  )
    return undefined;
  return {
    chargedMicros: attempt.charged_micros,
    computeNanos: attempt.compute_nanos,
    rateVersion: attempt.rate_version,
  };
};

export const getCreditActivity = (
  db: ApiDatabase,
  userId: string,
  mode: CreditLedgerMode,
) =>
  db.all<{
    id: string;
    kind: "purchase" | "assessment";
    at: number;
    amountMicros: number;
    reversalMicros: number;
    computeNanos: number | null;
  }>(sql`
    SELECT id, 'purchase' AS kind, paid_at AS at, granted_micros AS amountMicros,
      reversed_micros AS reversalMicros, NULL AS computeNanos
    FROM studio_credit_order_amounts
    WHERE user_id = ${userId} AND ledger_mode = ${mode} AND paid_at IS NOT NULL
    UNION ALL
    SELECT id, 'assessment', settled_at, charged_micros, 0, compute_nanos
    FROM studio_credit_attempts WHERE user_id = ${userId} AND ledger_mode = ${mode} AND state = 'settled'
    ORDER BY at DESC, id
    LIMIT 12
  `);
