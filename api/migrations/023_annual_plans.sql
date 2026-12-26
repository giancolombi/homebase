-- Homebase: the yearly planning session.
--
-- One row says that the family sat down and planned a year: the note it
-- left, and who marked it done and when. The agenda itself is built in the
-- app from what the family already keeps (goals, areas, work hours, money).
--
-- This migration only adds a table. It does not change or read any existing
-- table.

CREATE TABLE IF NOT EXISTS public.annual_plans (
  family_id UUID NOT NULL REFERENCES public.families(id) ON DELETE CASCADE,
  -- The year being planned, for example 2027.
  year INTEGER NOT NULL CHECK (year BETWEEN 2000 AND 2100),
  notes TEXT NOT NULL DEFAULT '',
  done_by_member_id UUID
    REFERENCES public.family_members(id) ON DELETE SET NULL,
  done_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (family_id, year)
);
