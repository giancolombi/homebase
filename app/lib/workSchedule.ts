import { format, parseISO } from "date-fns";

import { isAllDay } from "@/lib/weekAhead";
import type { CalendarEvent } from "@/types/family";
import type {
  WorkConfirmation,
  WorkException,
  WorkExceptionKind,
  WorkHours,
  WorkSchedule,
} from "@/types/work";

export const KIND_LABELS: Record<WorkExceptionKind, string> = {
  busy: "Busy",
  late: "Late",
  travel: "Travel",
  "on-call": "On call",
};

export const KINDS: WorkExceptionKind[] = ["busy", "late", "travel", "on-call"];

/** Weekdays in the order a week is read, as { weekday number, name }. */
export const WEEK: { weekday: number; name: string }[] = [
  { weekday: 1, name: "Monday" },
  { weekday: 2, name: "Tuesday" },
  { weekday: 3, name: "Wednesday" },
  { weekday: 4, name: "Thursday" },
  { weekday: 5, name: "Friday" },
  { weekday: 6, name: "Saturday" },
  { weekday: 0, name: "Sunday" },
];

/** 0 = Sunday ... 6 = Saturday, for a day written YYYY-MM-DD. */
export function weekdayOf(day: string): number {
  return new Date(`${day}T00:00:00Z`).getUTCDay();
}

/** The part of an exception that falls on one day. */
export interface DaySpan {
  exception: WorkException;
  start: string; // HH:mm, "00:00" when it began on an earlier day
  end: string; // HH:mm, "24:00" when it carries on into the next day
  allDay: boolean;
}

/** Exceptions that touch a day, cut to that day, earliest first. */
export function exceptionsOn(
  day: string,
  exceptions: WorkException[],
  memberId?: string,
): DaySpan[] {
  const spans: DaySpan[] = [];
  for (const exception of exceptions) {
    if (memberId && exception.memberId !== memberId) continue;
    if (exception.startDate > day || exception.endDate < day) continue;
    const start = exception.startDate === day ? exception.startTime : "00:00";
    const end = exception.endDate === day ? exception.endTime : "24:00";
    // Ends at midnight, just as this day begins: none of it is on this day.
    if (end <= start) continue;
    spans.push({
      exception,
      start,
      end,
      allDay: start === "00:00" && end >= "23:59",
    });
  }
  return spans.sort((a, b) => a.start.localeCompare(b.start));
}

/** "Tue, Jan 5 · 17:00–20:00", or both ends when it runs over several days. */
export function whenText(e: WorkException): string {
  const day = (d: string) => format(parseISO(d), "EEE, MMM d");
  return e.startDate === e.endDate
    ? `${day(e.startDate)} · ${e.startTime}–${e.endTime}`
    : `${day(e.startDate)} ${e.startTime} – ${day(e.endDate)} ${e.endTime}`;
}

/** "Late 17:00–20:00", "Travel all day", "On call from 18:00". */
export function describeSpan(span: DaySpan): string {
  const label = KIND_LABELS[span.exception.kind];
  if (span.allDay) return `${label} all day`;
  if (span.start === "00:00") return `${label} until ${span.end}`;
  if (span.end === "24:00") return `${label} from ${span.start}`;
  return `${label} ${span.start}–${span.end}`;
}

export interface WorkLine {
  memberId: string;
  hours?: WorkHours;
  spans: DaySpan[];
}

/**
 * Each person's working day: usual hours for that weekday, then exceptions.
 * People with neither are left out.
 */
export function workOn(
  day: string,
  memberIds: string[],
  schedule: Pick<WorkSchedule, "hours" | "exceptions">,
): WorkLine[] {
  const weekday = weekdayOf(day);
  return memberIds
    .map((memberId) => ({
      memberId,
      hours: schedule.hours.find(
        (h) => h.memberId === memberId && h.weekday === weekday,
      ),
      spans: exceptionsOn(day, schedule.exceptions, memberId),
    }))
    .filter((line) => line.hours || line.spans.length > 0);
}

/**
 * The exception, if any, that takes this event's person away while it is
 * on. An all-day event only clashes with an exception that fills the day.
 */
export function clashFor(
  event: CalendarEvent,
  day: string,
  exceptions: WorkException[],
): DaySpan | undefined {
  const wholeDay = isAllDay(event);
  return exceptionsOn(day, exceptions, event.memberId).find((span) =>
    wholeDay
      ? span.allDay
      : span.start < event.endTime && event.startTime < span.end,
  );
}

/** True when this person has said their schedule is right for that day. */
export function isConfirmedFor(
  confirmation: WorkConfirmation | undefined,
  day: string,
): boolean {
  return !!confirmation && confirmation.confirmedThrough >= day;
}
