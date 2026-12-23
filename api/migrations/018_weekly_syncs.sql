-- Homebase: the weekly sync.
--
-- One row per family per week in which the 15-minute weekly sync was done,
-- with an optional note to pick up next time. The week is named by its
-- Monday.
--
-- This migration only adds a table. It does not change or read any existing
-- table.

CREATE TABLE IF NOT EXISTS public.weekly_syncs (
  family_id UUID NOT NULL REFERENCES public.families(id) ON DELETE CASCADE,
  week_start DATE NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  done_by_member_id UUID REFERENCES public.family_members(id) ON DELETE SET NULL,
  done_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (family_id, week_start)
);
