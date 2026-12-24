-- Homebase: reminders for the planning rhythm.
--
-- Each adult chooses their own reminders (weekly sync, money date,
-- quarterly review): on or off, and when. Nothing is on until that adult
-- turns it on. reminder_sends records each reminder that went out, so one
-- is never sent twice.
--
-- This migration only adds two tables. It does not change or read any
-- existing table.

CREATE TABLE IF NOT EXISTS public.reminder_settings (
  member_id UUID PRIMARY KEY
    REFERENCES public.family_members(id) ON DELETE CASCADE,
  family_id UUID NOT NULL REFERENCES public.families(id) ON DELETE CASCADE,
  -- The zone the times are read in, e.g. "America/New_York".
  time_zone TEXT NOT NULL,
  -- {"weeklySync": {"on": true, "weekday": 0, "hour": 18}, ...};
  -- see api/lib/reminders.ts.
  settings JSONB NOT NULL DEFAULT '{}'::jsonb,
  -- True when at least one reminder is on, so the sender can skip the rest.
  any_on BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.reminder_sends (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id UUID NOT NULL
    REFERENCES public.family_members(id) ON DELETE CASCADE,
  kind TEXT NOT NULL
    CHECK (kind IN ('weekly_sync', 'money_date', 'review', 'test')),
  -- What it was for: a day, a month or a quarter. One send per key.
  due_key TEXT NOT NULL,
  -- Whether the email provider took it.
  delivered BOOLEAN NOT NULL DEFAULT false,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (member_id, kind, due_key)
);
