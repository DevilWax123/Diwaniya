-- ============================================================
-- Migration 002 — Row Level Security Policies
-- ============================================================
-- Auth model: single shared session (iron-session via Next.js API routes).
-- All DB access goes through server-side API routes using the service role key.
-- The anon key is never exposed to the client.
-- RLS is enabled on all tables; only the service role can read/write.

ALTER TABLE cycles       ENABLE ROW LEVEL SECURITY;
ALTER TABLE transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE loans        ENABLE ROW LEVEL SECURITY;

-- Deny all access to the anon / authenticated roles by default.
-- API routes use the service_role key which bypasses RLS entirely.

CREATE POLICY "deny_anon_cycles"
  ON cycles FOR ALL TO anon USING (false);

CREATE POLICY "deny_anon_transactions"
  ON transactions FOR ALL TO anon USING (false);

CREATE POLICY "deny_anon_loans"
  ON loans FOR ALL TO anon USING (false);

CREATE POLICY "deny_authenticated_cycles"
  ON cycles FOR ALL TO authenticated USING (false);

CREATE POLICY "deny_authenticated_transactions"
  ON transactions FOR ALL TO authenticated USING (false);

CREATE POLICY "deny_authenticated_loans"
  ON loans FOR ALL TO authenticated USING (false);
