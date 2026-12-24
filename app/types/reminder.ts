// Reminders for the planning rhythm. Each adult sets their own.

export interface ReminderChoice {
  on: boolean;
  /** 0 is Sunday. */
  weekday: number;
  /** 0 to 23, in the person's own time zone. */
  hour: number;
}

export type ReminderName = "weeklySync" | "moneyDate" | "review";

export type ReminderSettings = Record<ReminderName, ReminderChoice>;

export interface MyReminders {
  /** Where they are sent: the address this person signs in with. */
  email: string;
  /** The zone the times are read in; none until something is saved. */
  timeZone: string | null;
  settings: ReminderSettings;
  /** When each kind last went out, if it ever has. */
  lastSent: Partial<Record<"weekly_sync" | "money_date" | "review", string>>;
}
