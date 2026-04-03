-- ============================================================
-- Migration 001 — Initial Schema
-- ============================================================

-- Enums
CREATE TYPE cycle_status AS ENUM ('active', 'closed');
CREATE TYPE transaction_category AS ENUM ('recurring', 'asset', 'loan_repayment', 'loan_issued');
CREATE TYPE transaction_type AS ENUM ('fixed', 'discretionary');
CREATE TYPE transaction_status AS ENUM ('approved', 'pending_withdrawal', 'withdrawn');
CREATE TYPE loan_status AS ENUM ('outstanding', 'repaid');

-- Cycles
CREATE TABLE cycles (
  id               BIGSERIAL PRIMARY KEY,
  start_date       DATE        NOT NULL,
  end_date         DATE        NOT NULL,
  total_budget     NUMERIC(10, 2) NOT NULL,
  cleaning_cost    NUMERIC(10, 2) NOT NULL,
  status           cycle_status NOT NULL DEFAULT 'active',
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Transactions
CREATE TABLE transactions (
  id                  BIGSERIAL PRIMARY KEY,
  cycle_id            BIGINT      NOT NULL REFERENCES cycles(id) ON DELETE CASCADE,
  date                DATE        NOT NULL DEFAULT CURRENT_DATE,
  item_name           TEXT        NOT NULL,
  amount_sar          NUMERIC(10, 2) NOT NULL,
  category            transaction_category NOT NULL,
  type                transaction_type     NOT NULL,
  status              transaction_status   NOT NULL DEFAULT 'approved',
  loan_ref_cycle_id   BIGINT      REFERENCES cycles(id) ON DELETE SET NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Loans
CREATE TABLE loans (
  id                  BIGSERIAL PRIMARY KEY,
  issued_in_cycle_id  BIGINT      NOT NULL REFERENCES cycles(id) ON DELETE CASCADE,
  amount              NUMERIC(10, 2) NOT NULL,
  repay_in_cycle_id   BIGINT      REFERENCES cycles(id) ON DELETE SET NULL,
  status              loan_status NOT NULL DEFAULT 'outstanding',
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes for common query patterns
CREATE INDEX idx_transactions_cycle_id ON transactions(cycle_id);
CREATE INDEX idx_transactions_status   ON transactions(status);
CREATE INDEX idx_loans_issued_cycle    ON loans(issued_in_cycle_id);
CREATE INDEX idx_loans_repay_cycle     ON loans(repay_in_cycle_id);
