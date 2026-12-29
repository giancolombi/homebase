// The yearly money session: that a year was looked back on, and the note left.

export interface MoneyYear {
  /** The year the session looked back on. */
  year: number;
  notes: string;
  doneBy: string | null;
  doneAt: string;
}
