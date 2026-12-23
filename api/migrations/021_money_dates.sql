-- Homebase: the monthly money date.
--
-- One row says that the family sat down and looked at a month's money: the
-- note it left, who marked it done and when, and the few headline numbers
-- as they stood that day, so next month can show what changed. The agenda
-- itself is built in the app from what the family already keeps in Finance.
--
-- This migration only adds a table. It does not change or read any existing
-- table.

CREATE TABLE IF NOT EXISTS public.money_dates (
  family_id UUID NOT NULL REFERENCES public.families(id) ON DELETE CASCADE,
  -- The month the date is about, named by its first day.
  month DATE NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  -- {"netWorth": 30500, "saved": 4300, ...}; see api/lib/moneyDates.ts.
  numbers JSONB NOT NULL DEFAULT '{}'::jsonb,
  done_by_member_id UUID
    REFERENCES public.family_members(id) ON DELETE SET NULL,
  done_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (family_id, month)
);
