-- Each person's food restrictions and the family's recipe ratings, so every
-- phone shows the same ones instead of each keeping its own.
-- Additive only: no existing table is touched.

CREATE TABLE IF NOT EXISTS public.member_dietary (
  member_id UUID PRIMARY KEY
    REFERENCES public.family_members(id) ON DELETE CASCADE,
  family_id UUID NOT NULL REFERENCES public.families(id) ON DELETE CASCADE,
  -- The eight yes/no restrictions and the list of written ones.
  restrictions JSONB NOT NULL,
  updated_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS member_dietary_family_idx
  ON public.member_dietary (family_id);

CREATE TABLE IF NOT EXISTS public.recipe_ratings (
  -- Made by the phone that gave the rating, so sending it twice adds it once.
  id UUID PRIMARY KEY,
  family_id UUID NOT NULL REFERENCES public.families(id) ON DELETE CASCADE,
  member_id UUID REFERENCES public.family_members(id) ON DELETE SET NULL,
  dish TEXT NOT NULL,
  rating SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  version TEXT NOT NULL CHECK (version IN ('veg', 'meat')),
  notes TEXT NOT NULL DEFAULT '',
  rated_on DATE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS recipe_ratings_family_idx
  ON public.recipe_ratings (family_id, created_at);
