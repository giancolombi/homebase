-- Homebase: each adult's work schedule, entered by hand.
--
-- A work calendar that cannot be synced is modelled as a usual week plus
-- one-off exceptions. An exception has only a type, a start and an end: no
-- meeting titles, no attendees.
--
-- This migration only adds tables. It does not change or read any existing
-- table.

-- The usual week: at most one stretch of work per person per weekday.
-- weekday follows JavaScript: 0 = Sunday ... 6 = Saturday.
CREATE TABLE IF NOT EXISTS public.work_hours (
  member_id UUID NOT NULL REFERENCES public.family_members(id) ON DELETE CASCADE,
  family_id UUID NOT NULL REFERENCES public.families(id) ON DELETE CASCADE,
  weekday SMALLINT NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (member_id, weekday)
);

CREATE INDEX IF NOT EXISTS idx_work_hours_family
  ON public.work_hours(family_id);

-- One-off exceptions to the usual week. Times are wall-clock, like
-- calendar_events: a day and an HH:mm.
CREATE TABLE IF NOT EXISTS public.work_exceptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id UUID NOT NULL REFERENCES public.families(id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES public.family_members(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('busy', 'late', 'travel', 'on-call')),
  start_date DATE NOT NULL,
  start_time TEXT NOT NULL,
  end_date DATE NOT NULL,
  end_time TEXT NOT NULL,
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_work_exceptions_family_end
  ON public.work_exceptions(family_id, end_date);

-- The last day each person has said their schedule is right up to.
CREATE TABLE IF NOT EXISTS public.work_confirmations (
  member_id UUID PRIMARY KEY REFERENCES public.family_members(id) ON DELETE CASCADE,
  family_id UUID NOT NULL REFERENCES public.families(id) ON DELETE CASCADE,
  confirmed_through DATE NOT NULL,
  confirmed_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  confirmed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
