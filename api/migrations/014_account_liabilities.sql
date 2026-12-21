-- Homebase: interest rate and monthly payment for debts, as reported by
-- Plaid Liabilities (credit cards, mortgages, student loans). NULL for
-- manual accounts and for lenders that don't report them; the dashboard
-- then falls back to what the family typed in.

ALTER TABLE public.bank_accounts
  ADD COLUMN IF NOT EXISTS interest_rate NUMERIC,
  ADD COLUMN IF NOT EXISTS minimum_payment NUMERIC;
