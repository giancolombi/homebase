-- The yearly money session: that a year was looked back on, and the note
-- left. The year's numbers themselves come from the monthly money dates.
-- Additive only: no existing table is touched.

CREATE TABLE IF NOT EXISTS public.money_years (
  family_id UUID NOT NULL REFERENCES public.families(id) ON DELETE CASCADE,
  -- The year the session looked back on.
  year INTEGER NOT NULL CHECK (year BETWEEN 2000 AND 2100),
  notes TEXT NOT NULL DEFAULT '',
  done_by_member_id UUID
    REFERENCES public.family_members(id) ON DELETE SET NULL,
  done_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (family_id, year)
);
