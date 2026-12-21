-- Homebase: saved family-money planning data.
--
-- The money dashboard keeps several small, user-edited record types that
-- carry over between years: goals, monthly budgets, planned big costs,
-- protection checklist items, per-account settings (household vs business,
-- group, interest rate, minimum payment), dashboard settings and year-end
-- snapshots. They share one table: each row is one record of a given `kind`
-- with its fields in `data`. The API validates `kind`; the frontend owns
-- the shape of `data` (see app/types/planning.ts).

CREATE TABLE IF NOT EXISTS public.finance_plan_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id UUID NOT NULL REFERENCES public.families(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (
    kind IN (
      'goal', 'budget', 'planned_cost', 'protection',
      'account_meta', 'setting', 'snapshot'
    )
  ),
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_finance_plan_items_family_kind
  ON public.finance_plan_items(family_id, kind);

-- Plaid's detailed category (e.g. FOOD_AND_DRINK_GROCERIES) lets the
-- dashboard split groceries from dining and spot insurance or childcare.
-- Older rows stay NULL and fall back to the primary category.
ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS category_detailed TEXT;
