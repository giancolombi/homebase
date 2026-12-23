// Who did what: something an adult logged, and the family's trial of logging.

export type TrialStatus = "trial" | "kept" | "stopped";
export type TrialAction = "start" | "keep" | "stop";

export interface ContributionTrial {
  /** YYYY-MM-DD */
  startedOn: string;
  status: TrialStatus;
}

export interface Contribution {
  id: string;
  /** The adult who did it, and who logged it. */
  memberId: string;
  /** YYYY-MM-DD */
  day: string;
  /** "Meals", "Planning": the area's name on the day it was logged. */
  label: string;
  areaId: string | null;
}

export interface WhoDidWhat {
  trial: ContributionTrial | null;
  contributions: Contribution[];
}
