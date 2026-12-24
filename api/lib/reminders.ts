import type { WallClock } from "./zonedTime.js";

// Reminders for the planning rhythm. Each adult chooses their own: on or
// off, a weekday and an hour. The weekly sync is reminded every week; the
// money date on the first such weekday of the month; the quarterly review
// on the first such weekday of the last month of the quarter.

type Checked<T> = { ok: true; value: T } | { ok: false; error: string };

export const KINDS = ["weekly_sync", "money_date", "review"] as const;
export type ReminderKind = (typeof KINDS)[number];

/** The name each reminder goes by in the saved settings. */
export const SETTING_OF = {
  weekly_sync: "weeklySync",
  money_date: "moneyDate",
  review: "review",
} as const;

export interface ReminderChoice {
  on: boolean;
  /** 0 is Sunday. */
  weekday: number;
  /** 0 to 23, in the person's own time zone. */
  hour: number;
}

export type ReminderSettings = Record<
  (typeof SETTING_OF)[ReminderKind],
  ReminderChoice
>;

/** Everything off: Sunday evening, and Saturday morning for the long ones. */
export const DEFAULTS: ReminderSettings = {
  weeklySync: { on: false, weekday: 0, hour: 18 },
  moneyDate: { on: false, weekday: 6, hour: 10 },
  review: { on: false, weekday: 6, hour: 10 },
};

const isWhole = (value: unknown, max: number): value is number =>
  typeof value === "number" &&
  Number.isInteger(value) &&
  value >= 0 &&
  value <= max;

/** All three reminders must be given, each complete. */
export function checkSettings(input: unknown): Checked<ReminderSettings> {
  if (typeof input !== "object" || input === null || Array.isArray(input))
    return { ok: false, error: "The reminders are missing" };
  const body = input as Record<string, unknown>;
  const settings = {} as ReminderSettings;
  for (const kind of KINDS) {
    const name = SETTING_OF[kind];
    const choice = body[name] as Record<string, unknown> | undefined;
    if (typeof choice !== "object" || choice === null)
      return { ok: false, error: "Each reminder needs on, a day and an hour" };
    if (typeof choice.on !== "boolean")
      return { ok: false, error: "A reminder is either on or off" };
    if (!isWhole(choice.weekday, 6))
      return { ok: false, error: "Pick a day of the week" };
    if (!isWhole(choice.hour, 23))
      return { ok: false, error: "Pick an hour of the day" };
    settings[name] = {
      on: choice.on,
      weekday: choice.weekday,
      hour: choice.hour,
    };
  }
  return { ok: true, value: settings };
}

/** Saved settings, with anything missing filled in as off. */
export function withDefaults(saved: unknown): ReminderSettings {
  const checked = checkSettings(saved);
  return checked.ok ? checked.value : DEFAULTS;
}

export const anyOn = (settings: ReminderSettings) =>
  KINDS.some((kind) => settings[SETTING_OF[kind]].on);

const pad = (n: number) => String(n).padStart(2, "0");

/** The Monday of the week a day falls in. Weeks are named by their Monday. */
export function weekStartOf(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

/** The first day of the month before the one a day falls in. */
export function lastMonthOf(day: string): string {
  const year = Number(day.slice(0, 4));
  const month = Number(day.slice(5, 7));
  return month === 1 ? `${year - 1}-12-01` : `${year}-${pad(month - 1)}-01`;
}

export interface Due {
  kind: ReminderKind;
  /** What it is for; a reminder goes out once per key. */
  key: string;
}

/**
 * The reminders that are due at this moment on the person's own clock: the
 * chosen weekday, from the chosen hour until the day ends.
 */
export function dueNow(settings: ReminderSettings, clock: WallClock): Due[] {
  const weekday = new Date(`${clock.date}T00:00:00Z`).getUTCDay();
  const hour = Number(clock.time.slice(0, 2));
  const year = Number(clock.date.slice(0, 4));
  const month = Number(clock.date.slice(5, 7));
  const firstOfItsKind = Number(clock.date.slice(8, 10)) <= 7;
  const isDue = (choice: ReminderChoice) =>
    choice.on && choice.weekday === weekday && hour >= choice.hour;

  const due: Due[] = [];
  if (isDue(settings.weeklySync))
    due.push({ kind: "weekly_sync", key: clock.date });
  if (isDue(settings.moneyDate) && firstOfItsKind)
    due.push({ kind: "money_date", key: clock.date.slice(0, 7) });
  if (isDue(settings.review) && firstOfItsKind && month % 3 === 0)
    due.push({ kind: "review", key: `${year}-Q${month / 3}` });
  return due;
}

export interface ReminderMessage {
  subject: string;
  line: string;
  /** Where the button leads, under the app's address. */
  path: string;
  button: string;
}

/** What each reminder says. No family details are put in an email. */
export const MESSAGES: Record<ReminderKind | "test", ReminderMessage> = {
  weekly_sync: {
    subject: "Time for the weekly sync",
    line: "About 15 minutes. The page is filled in and ready.",
    path: "/sync",
    button: "Open the weekly sync",
  },
  money_date: {
    subject: "Time for the money date",
    line: "About 45 minutes. The page is filled in and ready.",
    path: "/money-date",
    button: "Open the money date",
  },
  review: {
    subject: "Time for the quarterly review",
    line: "About 90 minutes. Your goals are ready to go through.",
    path: "/review",
    button: "Open the quarterly review",
  },
  test: {
    subject: "A test reminder from Homebase",
    line: "Your reminders will arrive at this address.",
    path: "/settings",
    button: "Open your reminders",
  },
};
