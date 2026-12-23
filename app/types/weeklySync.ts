// A week in which the family did its weekly sync.

export interface WeeklySync {
  /** The Monday of that week, YYYY-MM-DD. */
  weekStart: string;
  /** Anything to pick up next time. */
  notes: string;
  /** The family member who marked it done. null when they have since left. */
  doneBy: string | null;
  doneAt: string;
}
