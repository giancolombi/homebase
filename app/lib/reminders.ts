import type { ReminderChoice, ReminderName } from "@/types/reminder";

// Reminders in words: which ones there are, and when each one goes out.

export const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

export interface ReminderInfo {
  name: ReminderName;
  /** The name the server files its sends under. */
  kind: "weekly_sync" | "money_date" | "review";
  title: string;
  length: string;
}

export const REMINDERS: ReminderInfo[] = [
  {
    name: "weeklySync",
    kind: "weekly_sync",
    title: "Weekly sync",
    length: "About 15 minutes",
  },
  {
    name: "moneyDate",
    kind: "money_date",
    title: "Money date",
    length: "About 45 minutes",
  },
  {
    name: "review",
    kind: "review",
    title: "Quarterly review",
    length: "About 90 minutes",
  },
];

/** "6 pm" for 18, "12 am" for 0. */
export function hourLabel(hour: number): string {
  const twelve = hour % 12 === 0 ? 12 : hour % 12;
  return `${twelve} ${hour < 12 ? "am" : "pm"}`;
}

/** When a reminder goes out, in a sentence. */
export function whenText(name: ReminderName, choice: ReminderChoice): string {
  const day = WEEKDAYS[choice.weekday];
  const at = `at ${hourLabel(choice.hour)}`;
  if (name === "weeklySync") return `${day}s ${at}`;
  if (name === "moneyDate") return `First ${day} of the month ${at}`;
  return `First ${day} of March, June, September and December ${at}`;
}

/** The time zone of this device, e.g. "America/New_York". */
export const deviceTimeZone = () =>
  Intl.DateTimeFormat().resolvedOptions().timeZone;
