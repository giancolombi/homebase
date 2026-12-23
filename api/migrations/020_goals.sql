-- Homebase: goals carried through the year, and the quarterly review.
--
-- A goal belongs to a year and to one of the family's goal areas. It has an
-- owner, a written measure ("how you will know"), one step per quarter and
-- a status. A quarterly review records that the family looked at its goals
-- in that quarter, and the note it left.
--
-- This migration only adds tables. It does not change or read any existing
-- table.

CREATE TABLE IF NOT EXISTS public.goals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id UUID NOT NULL REFERENCES public.families(id) ON DELETE CASCADE,
  year INT NOT NULL CHECK (year BETWEEN 2000 AND 2100),
  area TEXT NOT NULL,
  title TEXT NOT NULL,
  -- NULL: shared, no single owner.
  owner_member_id UUID REFERENCES public.family_members(id) ON DELETE SET NULL,
  measure TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'on_track'
    CHECK (status IN ('on_track', 'off_track', 'done', 'dropped')),
  -- Four entries, one per quarter: [{"text": "...", "done": false}, ...]
  milestones JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_goals_family_year
  ON public.goals(family_id, year);

CREATE TABLE IF NOT EXISTS public.quarterly_reviews (
  family_id UUID NOT NULL REFERENCES public.families(id) ON DELETE CASCADE,
  year INT NOT NULL CHECK (year BETWEEN 2000 AND 2100),
  quarter INT NOT NULL CHECK (quarter BETWEEN 1 AND 4),
  notes TEXT NOT NULL DEFAULT '',
  done_by_member_id UUID
    REFERENCES public.family_members(id) ON DELETE SET NULL,
  done_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (family_id, year, quarter)
);
