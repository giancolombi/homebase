// Goals carried through the year. A goal belongs to a year and a goal area,
// and has an owner, a written measure, one step per quarter and a status.

export type GoalStatus = "on_track" | "off_track" | "done" | "dropped";

export interface Milestone {
  text: string;
  /** Reached. A step with no text is never reached. */
  done: boolean;
}

export interface Goal {
  id: string;
  year: number;
  area: string;
  title: string;
  /** null: shared, no single owner. */
  ownerId: string | null;
  /** How the family will know, in its own words. Not a rating. */
  measure: string;
  status: GoalStatus;
  /** Always four, one per quarter. */
  milestones: Milestone[];
}

export type GoalDraft = Omit<Goal, "id">;

/** A quarter of a year: 1 is January to March. */
export interface Quarter {
  year: number;
  quarter: number;
}

export interface QuarterlyReview extends Quarter {
  notes: string;
  doneBy: string | null;
  doneAt: string;
}

export interface GoalsForYear {
  goals: Goal[];
  /** Reviews of that year and the one before, newest first. */
  reviews: QuarterlyReview[];
}
