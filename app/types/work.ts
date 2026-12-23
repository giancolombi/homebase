// A work schedule entered by hand: a usual week plus one-off exceptions.
// An exception carries only a type, a start and an end.

export type WorkExceptionKind = "busy" | "late" | "travel" | "on-call";

export interface WorkHours {
  memberId: string;
  /** 0 = Sunday ... 6 = Saturday */
  weekday: number;
  startTime: string; // HH:mm
  endTime: string; // HH:mm
}

export interface WorkException {
  id: string;
  memberId: string;
  kind: WorkExceptionKind;
  startDate: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endDate: string; // YYYY-MM-DD
  endTime: string; // HH:mm
}

export interface WorkConfirmation {
  memberId: string;
  /** The last day this person has said their schedule is right for. */
  confirmedThrough: string; // YYYY-MM-DD
  confirmedAt: string;
}

export interface WorkSchedule {
  hours: WorkHours[];
  exceptions: WorkException[];
  confirmations: WorkConfirmation[];
}
