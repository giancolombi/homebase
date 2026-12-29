-- Who finished a task, and when, so the split of the work can be seen.
-- Additive only: two new columns that may be empty. No row is changed, so
-- tasks finished before this keep both empty.

ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS completed_by_member_id UUID
    REFERENCES public.family_members(id) ON DELETE SET NULL;
