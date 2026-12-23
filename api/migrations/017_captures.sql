-- Homebase: one-line captures waiting for a yes.
--
-- Either adult types a line ("Dentist Thursday 3pm"). Homebase proposes what
-- it is, and nothing is written to the calendar or the task list until an
-- adult approves it. A capture is never deleted: approving or dismissing it
-- closes it, and the row records who did so.
--
-- This migration only adds a table. It does not change or read any existing
-- table.

CREATE TABLE IF NOT EXISTS public.captures (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id UUID NOT NULL REFERENCES public.families(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  created_by_member_id UUID REFERENCES public.family_members(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  status TEXT NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'approved', 'dismissed')),
  -- What it became when it was approved.
  became TEXT CHECK (became IN ('event', 'task')),
  closed_by_member_id UUID REFERENCES public.family_members(id) ON DELETE SET NULL,
  closed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_captures_family_open
  ON public.captures(family_id) WHERE status = 'open';
