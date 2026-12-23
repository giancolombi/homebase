-- Homebase: who did what.
--
-- contributions: one row per adult, per day, per thing they did ("Meals",
-- "Planning"). A day counts once however often it is tapped, so there is
-- nothing to run up. The label is kept as it was written, so a row still
-- reads right after its area is renamed or deleted.
--
-- contribution_trials: one row per family saying when the family started
-- logging and whether it is still a trial, kept, or stopped. Stopping only
-- changes this row: no contribution is deleted.
--
-- This migration only adds tables. It does not change or read any existing
-- table.

CREATE TABLE IF NOT EXISTS public.contributions (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  family_id UUID NOT NULL REFERENCES public.families(id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES public.family_members(id) ON DELETE CASCADE,
  day DATE NOT NULL,
  label TEXT NOT NULL,
  area_id UUID REFERENCES public.areas(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS contributions_once_a_day
  ON public.contributions (family_id, member_id, day, lower(label));

CREATE INDEX IF NOT EXISTS contributions_family_day
  ON public.contributions (family_id, day);

CREATE TABLE IF NOT EXISTS public.contribution_trials (
  family_id UUID NOT NULL PRIMARY KEY REFERENCES public.families(id) ON DELETE CASCADE,
  started_on DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'trial' CHECK (status IN ('trial', 'kept', 'stopped')),
  updated_by_member_id UUID REFERENCES public.family_members(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
