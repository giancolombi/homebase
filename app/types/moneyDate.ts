// The monthly money date: one row per month the family sat down for.

/** The headline numbers as they stood when a money date was marked done. */
export interface MoneyNumbers {
  netWorth?: number | null;
  /** Take-home pay minus spending in the month looked at. */
  saved?: number | null;
  savingsRate?: number | null;
  /** A typical month's leftover. */
  leftover?: number | null;
  emergencyMonths?: number | null;
  /** Business cash on hand, kept apart from the household. */
  businessCash?: number | null;
}

export interface MoneyDate {
  /** The month it is about, named by its first day: YYYY-MM-01. */
  month: string;
  notes: string;
  numbers: MoneyNumbers;
  doneBy: string | null;
  doneAt: string;
}
