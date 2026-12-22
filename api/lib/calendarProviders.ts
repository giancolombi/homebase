import { wallClock } from "./zonedTime.js";
import type { WallClock } from "./zonedTime.js";

export interface NormalizedEvent {
  externalId: string;
  title: string;
  description: string | null;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  allDay: boolean;
  location: string | null;
  rawData: unknown;
}

export interface GoogleEvent {
  id: string;
  summary?: string;
  description?: string;
  location?: string;
  start: { dateTime?: string; date?: string };
  end: { dateTime?: string; date?: string };
  status?: string;
}

export interface OutlookEvent {
  id: string;
  subject?: string;
  bodyPreview?: string;
  location?: { displayName?: string };
  start: { dateTime: string; timeZone: string };
  end: { dateTime: string; timeZone: string };
  isAllDay?: boolean;
}

/** Reads a Google time in the person's time zone. Without one, keeps the
 *  clock time as Google wrote it, which is in the calendar's own zone. */
function googleClock(dateTime: string, timeZone?: string): WallClock {
  if (timeZone) return wallClock(new Date(dateTime), timeZone);
  const written = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(dateTime);
  if (written) return { date: written[1], time: written[2] };
  return wallClock(new Date(dateTime), "UTC");
}

export function normalizeGoogleEvent(
  event: GoogleEvent,
  timeZone?: string,
): NormalizedEvent {
  const base = {
    externalId: event.id,
    title: event.summary || "(No title)",
    description: event.description || null,
    location: event.location || null,
    rawData: event,
  };

  if (!event.start.dateTime) {
    return {
      ...base,
      date: event.start.date!,
      startTime: "00:00",
      endTime: "23:59",
      allDay: true,
    };
  }

  const start = googleClock(event.start.dateTime, timeZone);
  const end = googleClock(event.end.dateTime!, timeZone);
  return {
    ...base,
    date: start.date,
    startTime: start.time,
    endTime: end.time,
    allDay: false,
  };
}

export function normalizeOutlookEvent(
  event: OutlookEvent,
  timeZone?: string,
): NormalizedEvent {
  const base = {
    externalId: event.id,
    title: event.subject || "(No title)",
    description: event.bodyPreview || null,
    location: event.location?.displayName || null,
    rawData: event,
  };

  if (event.isAllDay) {
    return {
      ...base,
      date: event.start.dateTime.split("T")[0],
      startTime: "00:00",
      endTime: "23:59",
      allDay: true,
    };
  }

  // Microsoft Graph returns UTC times for calendarView.
  const zone = timeZone ?? "UTC";
  const start = wallClock(new Date(event.start.dateTime + "Z"), zone);
  const end = wallClock(new Date(event.end.dateTime + "Z"), zone);
  return {
    ...base,
    date: start.date,
    startTime: start.time,
    endTime: end.time,
    allDay: false,
  };
}

async function fetchGoogleEvents(
  accessToken: string,
  timeMin: string,
  timeMax: string,
  timeZone?: string,
): Promise<NormalizedEvent[]> {
  const params = new URLSearchParams({
    timeMin: new Date(timeMin).toISOString(),
    timeMax: new Date(timeMax).toISOString(),
    singleEvents: "true",
    orderBy: "startTime",
    maxResults: "250",
  });

  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events?${params}`,
    { headers: { Authorization: `Bearer ${accessToken}` } },
  );

  if (!res.ok) {
    const error = await res.text();
    throw new Error(`Google Calendar API error: ${error}`);
  }

  const data = (await res.json()) as { items: GoogleEvent[] };

  return (data.items || [])
    .filter((e) => e.status !== "cancelled")
    .map((event) => normalizeGoogleEvent(event, timeZone));
}

async function fetchOutlookEvents(
  accessToken: string,
  timeMin: string,
  timeMax: string,
  timeZone?: string,
): Promise<NormalizedEvent[]> {
  const params = new URLSearchParams({
    startDateTime: new Date(timeMin).toISOString(),
    endDateTime: new Date(timeMax).toISOString(),
    $top: "250",
    $orderby: "start/dateTime",
    $select: "id,subject,bodyPreview,location,start,end,isAllDay",
  });

  const res = await fetch(
    `https://graph.microsoft.com/v1.0/me/calendarView?${params}`,
    { headers: { Authorization: `Bearer ${accessToken}` } },
  );

  if (!res.ok) {
    const error = await res.text();
    throw new Error(`Microsoft Graph API error: ${error}`);
  }

  const data = (await res.json()) as { value: OutlookEvent[] };

  return (data.value || []).map((event) =>
    normalizeOutlookEvent(event, timeZone),
  );
}

export async function fetchEvents(
  provider: string,
  accessToken: string,
  timeMin: string,
  timeMax: string,
  timeZone?: string,
): Promise<NormalizedEvent[]> {
  if (provider === "google") {
    return fetchGoogleEvents(accessToken, timeMin, timeMax, timeZone);
  }
  if (provider === "outlook") {
    return fetchOutlookEvents(accessToken, timeMin, timeMax, timeZone);
  }
  throw new Error(`Unsupported provider: ${provider}`);
}
