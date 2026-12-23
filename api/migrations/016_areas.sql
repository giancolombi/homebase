-- Homebase: who owns what at home.
--
-- An area (laundry, bills, childcare) has one owner, a written "good
-- enough" standard, who else helps, and who covers when the owner is away.
--
-- This migration only adds a table. It does not change or read any existing
-- table.

CREATE TABLE IF NOT EXISTS public.areas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id UUID NOT NULL REFERENCES public.families(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  -- Nobody yet is allowed: an area without an owner is shown as such.
  owner_member_id UUID REFERENCES public.family_members(id) ON DELETE SET NULL,
  standard TEXT NOT NULL DEFAULT '',
  helper TEXT NOT NULL DEFAULT '',
  cover_member_id UUID REFERENCES public.family_members(id) ON DELETE SET NULL,
  cover_note TEXT NOT NULL DEFAULT '',
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One area of a given name per family, whatever the capitals.
CREATE UNIQUE INDEX IF NOT EXISTS idx_areas_family_name
  ON public.areas(family_id, lower(name));
