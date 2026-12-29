-- The days an area's usual help is away, so cover can be planned ahead.
-- Additive only: no existing table is touched.

CREATE TABLE IF NOT EXISTS public.help_away (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id UUID NOT NULL REFERENCES public.families(id) ON DELETE CASCADE,
  area_id UUID NOT NULL REFERENCES public.areas(id) ON DELETE CASCADE,
  -- The first and the last day away.
  starts_on DATE NOT NULL,
  ends_on DATE NOT NULL,
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (ends_on >= starts_on)
);

CREATE INDEX IF NOT EXISTS help_away_family_idx
  ON public.help_away (family_id, starts_on);
