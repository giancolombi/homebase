import { format, parseISO } from "date-fns";

import { weekdayOf } from "@/lib/workSchedule";
import type { CaptureKind } from "@/types/capture";

// Reads one typed line ("Dentist Thursday 3pm") and proposes what it is.
// It only proposes: nothing is added until an adult approves it. The rules
// are plain pattern matching, done on the device; no outside service reads
// the words.

export interface Proposal {
  /** A line with a time is an event. Anything else is a task. */
  kind: CaptureKind;
  /** The words with the day and time taken out. */
  title: string;
  /** The day it falls on or is due. null: a task with no date. */
  date: string | null;
  /** HH:mm. Set whenever the words hold a time, so it can be an event. */
  startTime: string | null;
  endTime: string | null;
  /** A family member named in the words. */
  memberId: string | null;
}

interface Person {
  id: string;
  name: string;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** YYYY-MM-DD plus a number of days. */
export function plusDays(day: string, days: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const MONTHS = [
  "jan",
  "feb",
  "mar",
  "apr",
  "may",
  "jun",
  "jul",
  "aug",
  "sep",
  "oct",
  "nov",
  "dec",
];
const MONTH_NAMES =
  "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";

// "5 Jan", "5th of January", "Jan 5", "January 5th", with "on" or "by".
const MONTH_DAY = new RegExp(
  `\\b(?:(on|by)\\s+)?(?:(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${MONTH_NAMES})|(${MONTH_NAMES})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?)\\b`,
  "i",
);
// "sun" and "sat" are left out as short forms: they are also plain words.
const WEEKDAY =
  /\b(?:(on|by|this|next)\s+)?(monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tues?|wed|thur?s?|fri)\b/i;
const RELATIVE = /\b(?:(by)\s+)?(today|tonight|tomorrow)\b/i;
const TIME_12 = /\b(?:(at|by)\s+)?(\d{1,2})(?:[:.]([0-5]\d))?\s*(am|pm)\b/i;
const TIME_24 = /\b(?:(at|by)\s+)?([01]?\d|2[0-3]):([0-5]\d)\b/i;
const NOON = /\b(?:(at|by)\s+)?(noon)\b/i;

/** The next time that day of that month comes round, from today on. */
function monthDay(today: string, month: number, day: number): string | null {
  const year = Number(today.slice(0, 4));
  for (const y of [year, year + 1]) {
    const d = new Date(Date.UTC(y, month, day));
    if (d.getUTCMonth() !== month) continue; // no such day, like Feb 30
    const iso = d.toISOString().slice(0, 10);
    if (iso >= today) return iso;
  }
  return null;
}

/** The next such weekday from today on; "next" means in the week after. */
function weekdayDate(today: string, target: number, isNext: boolean): string {
  const now = weekdayOf(today);
  if (!isNext) return plusDays(today, (target - now + 7) % 7);
  const toMonday = (8 - now) % 7 || 7;
  return plusDays(today, toMonday + ((target + 6) % 7));
}

/** An hour later, stopping at the end of the day. */
function plusHour(time: string): string {
  const [hour, minute] = time.split(":").map(Number);
  return hour >= 23 ? "23:59" : `${pad(hour + 1)}:${pad(minute)}`;
}

const isBy = (word: string | undefined) => word?.toLowerCase() === "by";

/**
 * Propose what a typed line is. `today` is the day it was typed, so
 * "Thursday" keeps meaning the same Thursday however late it is approved.
 */
export function propose(
  text: string,
  today: string,
  people: Person[] = [],
): Proposal {
  const typed = text.trim();
  let rest = typed;
  /** Take the matched words out of what will become the title. */
  const cut = (m: RegExpExecArray) => {
    rest = `${rest.slice(0, m.index)} ${rest.slice(m.index + m[0].length)}`;
  };

  let date: string | null = null;
  let startTime: string | null = null;
  // "by Friday" is a deadline, so a task even when it has a time.
  let isDeadline = false;

  const monthMatch = MONTH_DAY.exec(rest);
  if (monthMatch) {
    const day = Number(monthMatch[2] ?? monthMatch[5]);
    const name = (monthMatch[3] ?? monthMatch[4]).slice(0, 3).toLowerCase();
    const found = monthDay(today, MONTHS.indexOf(name), day);
    if (found) {
      date = found;
      isDeadline ||= isBy(monthMatch[1]);
      cut(monthMatch);
    }
  }

  const twelve = TIME_12.exec(rest);
  const hour12 = twelve ? Number(twelve[2]) : 0;
  if (twelve && hour12 >= 1 && hour12 <= 12) {
    const isPm = twelve[4].toLowerCase() === "pm";
    startTime = `${pad((hour12 % 12) + (isPm ? 12 : 0))}:${twelve[3] ?? "00"}`;
    isDeadline ||= isBy(twelve[1]);
    cut(twelve);
  } else {
    const clock = TIME_24.exec(rest);
    const noon = clock ? null : NOON.exec(rest);
    if (clock) {
      startTime = `${pad(Number(clock[2]))}:${clock[3]}`;
      isDeadline ||= isBy(clock[1]);
      cut(clock);
    } else if (noon) {
      startTime = "12:00";
      isDeadline ||= isBy(noon[1]);
      cut(noon);
    }
  }

  const relative = RELATIVE.exec(rest);
  if (relative) {
    date ??=
      relative[2].toLowerCase() === "tomorrow" ? plusDays(today, 1) : today;
    isDeadline ||= isBy(relative[1]);
    cut(relative);
  }

  const weekday = WEEKDAY.exec(rest);
  if (weekday) {
    const target = WEEKDAYS.indexOf(weekday[2].slice(0, 3).toLowerCase());
    date ??= weekdayDate(today, target, weekday[1]?.toLowerCase() === "next");
    isDeadline ||= isBy(weekday[1]);
    cut(weekday);
  }

  // A time with no day means today.
  if (startTime) date ??= today;

  let title = rest
    .replace(/\s+/g, " ")
    .replace(/\s+([,;:.])/g, "$1")
    .replace(/^[\s,;:.\-–]+|[\s,;:.\-–]+$/g, "")
    .replace(/\s+(?:on|at|by|this|next|for)$/i, "")
    .replace(/^(?:on|at|by)\s+/i, "");
  if (!title) title = typed;
  title = title.charAt(0).toUpperCase() + title.slice(1);

  const named = people.find((p) => {
    const first = p.name.trim().split(/\s+/)[0] ?? "";
    if (first.length < 2) return false;
    const safe = first.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(^|[^\\p{L}])${safe}($|[^\\p{L}])`, "iu").test(typed);
  });

  return {
    kind: startTime && !isDeadline ? "event" : "task",
    title,
    date,
    startTime,
    endTime: startTime ? plusHour(startTime) : null,
    memberId: named?.id ?? null,
  };
}

/** "Today", "Tomorrow" or "Thu, Dec 24", as seen from the reader's today. */
function dayText(day: string, today: string): string {
  if (day === today) return "Today";
  if (day === plusDays(today, 1)) return "Tomorrow";
  return format(parseISO(day), "EEE, MMM d");
}

/** When a proposal falls, in words, for the kind it will be added as. */
export function describeProposal(
  proposal: Proposal,
  kind: CaptureKind,
  today: string,
): string {
  if (kind === "event" && proposal.date && proposal.startTime)
    return `${dayText(proposal.date, today)} · ${proposal.startTime}–${proposal.endTime}`;
  if (!proposal.date) return "No date";
  const day = dayText(proposal.date, today);
  return `Due ${day === "Today" || day === "Tomorrow" ? day.toLowerCase() : day}`;
}
