import { describe, it, expect } from "vitest";

import {
  normalizeGoogleEvent,
  normalizeOutlookEvent,
} from "./calendarProviders.js";

// Made-up events in the shape each provider sends.

describe("normalizeGoogleEvent", () => {
  const evening = {
    id: "g-1",
    summary: "Dinner with friends",
    start: { dateTime: "2026-12-22T19:00:00-05:00" },
    end: { dateTime: "2026-12-22T20:30:00-05:00" },
  };

  it("stores an evening event at the hour its owner sees", () => {
    expect(normalizeGoogleEvent(evening, "America/New_York")).toMatchObject({
      externalId: "g-1",
      title: "Dinner with friends",
      date: "2026-12-22",
      startTime: "19:00",
      endTime: "20:30",
      allDay: false,
    });
  });

  it("keeps the clock time Google wrote when no time zone was sent", () => {
    // An older copy of the app sends none. Google writes times in the
    // calendar's own zone, so the written clock time is still the right one.
    expect(normalizeGoogleEvent(evening)).toMatchObject({
      date: "2026-12-22",
      startTime: "19:00",
      endTime: "20:30",
    });
  });

  it("shows a meeting set in another zone at the owner's local hour", () => {
    const fromLondon = {
      id: "g-2",
      summary: "Call",
      start: { dateTime: "2026-12-22T15:00:00Z" },
      end: { dateTime: "2026-12-22T16:00:00Z" },
    };
    expect(normalizeGoogleEvent(fromLondon, "America/New_York")).toMatchObject({
      date: "2026-12-22",
      startTime: "10:00",
      endTime: "11:00",
    });
  });

  it("keeps an all-day event on its day", () => {
    const allDay = {
      id: "g-3",
      start: { date: "2026-12-25" },
      end: { date: "2026-12-26" },
    };
    expect(normalizeGoogleEvent(allDay, "America/New_York")).toMatchObject({
      title: "(No title)",
      date: "2026-12-25",
      startTime: "00:00",
      endTime: "23:59",
      allDay: true,
    });
  });
});

describe("normalizeOutlookEvent", () => {
  // Microsoft sends UTC clock times with seven decimal places.
  const evening = {
    id: "o-1",
    subject: "School concert",
    start: { dateTime: "2026-12-23T00:00:00.0000000", timeZone: "UTC" },
    end: { dateTime: "2026-12-23T01:30:00.0000000", timeZone: "UTC" },
  };

  it("stores an evening event at the hour its owner sees", () => {
    expect(normalizeOutlookEvent(evening, "America/New_York")).toMatchObject({
      externalId: "o-1",
      title: "School concert",
      date: "2026-12-22",
      startTime: "19:00",
      endTime: "20:30",
      allDay: false,
    });
  });

  it("falls back to UTC for both the day and the hour", () => {
    expect(normalizeOutlookEvent(evening)).toMatchObject({
      date: "2026-12-23",
      startTime: "00:00",
      endTime: "01:30",
    });
  });

  it("keeps an all-day event on its day", () => {
    const allDay = {
      id: "o-2",
      isAllDay: true,
      start: { dateTime: "2026-12-25T00:00:00.0000000", timeZone: "UTC" },
      end: { dateTime: "2026-12-26T00:00:00.0000000", timeZone: "UTC" },
    };
    expect(normalizeOutlookEvent(allDay, "America/New_York")).toMatchObject({
      date: "2026-12-25",
      startTime: "00:00",
      endTime: "23:59",
      allDay: true,
    });
  });
});
