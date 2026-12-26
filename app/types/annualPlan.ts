// The yearly planning session: that a year was planned, and the note left.

export interface AnnualPlan {
  year: number;
  notes: string;
  doneBy: string | null;
  doneAt: string;
}
