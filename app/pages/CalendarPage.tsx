import { useState, useMemo, type KeyboardEvent } from "react";
import { format, addDays, startOfWeek, endOfWeek, isToday } from "date-fns";
import { useFamilyStore } from "@/store/familyStore";
import { useCalendarEvents, useCalendarSync } from "@/hooks/use-calendar-sync";
import { useAuth } from "@/contexts/AuthContext";
import { useIsMobile } from "@/hooks/use-mobile";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  MEMBER_COLORS,
  MEMBER_BG_LIGHT,
  MEMBER_BORDER_COLORS,
  getMemberInitials,
} from "@/lib/memberColors";
import { PAGE_HEADER_CLASS } from "@/lib/headerClasses";
import { cn } from "@/lib/utils";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import AddEventDialog from "@/components/calendar/AddEventDialog";
import { layoutOverlaps } from "@/lib/calendarLayout";
import { occursOn } from "@/lib/recurrence";
import type { CalendarEvent, FamilyMember } from "@/types/family";

const VISIBLE_START_HOUR = 6;
const VISIBLE_END_HOUR = 22; // exclusive — last slot is 9 PM (21:00–22:00)
const HOURS = Array.from(
  { length: VISIBLE_END_HOUR - VISIBLE_START_HOUR },
  (_, i) => i + VISIBLE_START_HOUR,
);

function parseTimeToMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

/** The events that fall on a day, counting every day a repeating event
 *  repeats. Each event stays as stored, with the date it first happens, so
 *  opening one edits the whole series and never moves its start. */
function eventsOn(events: CalendarEvent[], date: Date): CalendarEvent[] {
  const day = format(date, "yyyy-MM-dd");
  return events.filter((e) => occursOn(e.date.slice(0, 10), e.recurrence, day));
}

/** Events made in Homebase can be changed here. Synced events and task
 *  chips cannot: they are changed where they come from. */
function canEditEvent(event: CalendarEvent): boolean {
  return !event.isTask && (!event.source || event.source === "homebase");
}

const EDITABLE_EVENT_CLASS =
  "cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** Makes an editable event act as a button; adds nothing to the others. */
function editProps(
  event: CalendarEvent,
  onEdit: (event: CalendarEvent) => void,
) {
  if (!canEditEvent(event)) return {};
  return {
    role: "button",
    tabIndex: 0,
    onClick: () => onEdit(event),
    onKeyDown: (e: KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        onEdit(event);
      }
    },
  };
}

// The time column repeats the people columns' header and all-day rows, left
// empty, so each hour label sits level with its row. Shared class strings
// keep the two the same height.
const DAY_HEADER_CLASS =
  "sticky top-0 z-10 bg-card border-b border-border px-1 py-1.5 md:py-2 text-center";
const DAY_HEADER_AVATAR_CLASS = "h-6 w-6 md:h-8 md:w-8 mx-auto mb-0.5";
const DAY_HEADER_NAME_CLASS =
  "text-[10px] md:text-xs font-medium text-foreground truncate";
const ALL_DAY_STRIP_CLASS =
  "border-b border-border bg-muted/20 px-1 py-1 space-y-1";
const ALL_DAY_CHIP_CLASS =
  "rounded-sm px-1.5 py-0.5 text-[10px] md:text-xs font-medium truncate border-l-2";

function EmptyAllDayRows({ count }: { count: number }) {
  return (
    <>
      {Array.from({ length: Math.max(count, 0) }, (_, i) => (
        <div
          key={i}
          aria-hidden
          className={cn(ALL_DAY_CHIP_CLASS, "invisible")}
        >
          &nbsp;
        </div>
      ))}
    </>
  );
}

function isAllDayEvent(event: CalendarEvent): boolean {
  if (event.allDay) return true;
  // Defensive: providers sometimes send 00:00–23:59 without an allDay flag
  return event.startTime === "00:00" && event.endTime === "23:59";
}

/** A box shorter than this has room for one line, so the title and the
 *  time share it. Two 16px lines and the box's own edge need 36px. */
const TWO_LINE_EVENT_HEIGHT = 36;

interface TimedLayout {
  top: number;
  height: number;
  startsBeforeWindow: boolean;
  endsAfterWindow: boolean;
}

function getTimedLayout(event: CalendarEvent, slotHeight: number): TimedLayout {
  const startMin = parseTimeToMinutes(event.startTime);
  let endMin = parseTimeToMinutes(event.endTime);

  // Midnight-spanning: end-of-day clip so the event still renders meaningfully
  if (endMin <= startMin) endMin = 24 * 60 - 1;

  const windowStart = VISIBLE_START_HOUR * 60;
  const windowEnd = VISIBLE_END_HOUR * 60;

  const startsBeforeWindow = startMin < windowStart;
  const endsAfterWindow = endMin > windowEnd;

  const clampedStart = Math.max(startMin, windowStart);
  const clampedEnd = Math.min(endMin, windowEnd);

  const top = ((clampedStart - windowStart) / 60) * slotHeight;
  const height = Math.max(((clampedEnd - clampedStart) / 60) * slotHeight, 24);

  return { top, height, startsBeforeWindow, endsAfterWindow };
}

export default function CalendarPage() {
  const { members, events, tasks } = useFamilyStore();
  const { user } = useAuth();
  const isMobile = useIsMobile();
  const slotHeight = isMobile ? 64 : 80; // matches h-16 / md:h-20
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [view, setView] = useState<"day" | "week">("day");
  const [showAddEvent, setShowAddEvent] = useState(false);
  const [preselectedTime, setPreselectedTime] = useState<string | undefined>();
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null);
  // Edits and deletes made on this page, laid over the fetched copy of an
  // event until the next fetch brings the server's version. null = deleted.
  const [changedHere, setChangedHere] = useState<
    Record<string, CalendarEvent | null>
  >({});

  const weekStart = startOfWeek(selectedDate, { weekStartsOn: 1 });
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));

  const familyId = useFamilyStore((s) => s.familyId);
  const isDemo = !user || user.id === "demo-user";

  // Date range for API query
  const rangeStart = format(addDays(weekStart, -7), "yyyy-MM-dd");
  const rangeEnd = format(
    addDays(endOfWeek(selectedDate, { weekStartsOn: 1 }), 7),
    "yyyy-MM-dd",
  );

  // Sync external calendars
  useCalendarSync(!isDemo ? familyId || null : null);

  // Fetch external events from API
  const { data: apiEvents, error: apiEventsError } = useCalendarEvents(
    !isDemo ? familyId || null : null,
    rangeStart,
    rangeEnd,
  );

  // Merge task deadlines and external events as calendar events
  const allEvents = useMemo(() => {
    const taskEvents: CalendarEvent[] = tasks
      .filter((t) => t.deadline && t.status !== "done")
      .map((t) => ({
        id: `task-${t.id}`,
        title: `📋 ${t.title}`,
        date: t.deadline!.slice(0, 10),
        startTime: t.deadlineTime || "09:00",
        endTime: t.deadlineTime
          ? format(
              new Date(`2000-01-01T${t.deadlineTime}`).getTime() + 3600000,
              "HH:mm",
            )
          : "10:00",
        memberId: t.assignedTo[0] || "",
        recurrence: "none" as const,
        isTask: true,
        taskId: t.id,
      }));

    // External events from API. Homebase-authored events also live in the
    // store (created locally, ids adopted from the server), so drop API
    // copies the store already has to avoid double-rendering.
    const localEventIds = new Set(events.map((e) => e.id));
    const externalEvents: CalendarEvent[] = (apiEvents || [])
      .filter((e) => !(e.source === "homebase" && localEventIds.has(e.id)))
      .filter((e) => changedHere[e.id] !== null)
      .map((e) => ({
        id: e.id,
        title:
          e.source !== "homebase"
            ? `${e.source === "google" ? "📅" : "📆"} ${e.title}`
            : e.title,
        description: e.description || undefined,
        date: e.date,
        startTime: e.startTime,
        endTime: e.endTime,
        memberId: e.memberId,
        recurrence: e.recurrence as CalendarEvent["recurrence"],
        source: e.source,
        allDay: e.allDay,
        location: e.location || undefined,
        ...changedHere[e.id],
      }));

    return [...events, ...taskEvents, ...externalEvents];
  }, [events, tasks, apiEvents, changedHere]);

  const dayEvents = (date: Date) => eventsOn(allEvents, date);

  const getMemberColor = (memberId: string) => {
    const m = members.find((m) => m.id === memberId);
    return m?.colorIndex || 1;
  };

  const handleSlotClick = (hour: number) => {
    setPreselectedTime(`${hour.toString().padStart(2, "0")}:00`);
    setShowAddEvent(true);
  };

  return (
    <div className="flex flex-col h-full">
      {/* External events failed to load — say so instead of silently
          showing a calendar with synced events missing. */}
      {apiEventsError && (
        <div className="px-4 py-2 text-xs text-destructive bg-destructive/10 border-b border-destructive/20">
          Couldn't load synced calendar events — showing local events only.
        </div>
      )}
      {/* Toolbar: the date, then the view and "Event". On a phone the date
          takes the first row. */}
      <div
        data-testid="page-header"
        className={cn(
          PAGE_HEADER_CLASS,
          "flex flex-wrap items-center justify-between gap-y-2 md:flex-nowrap md:gap-x-4",
        )}
      >
        <div className="flex w-full items-center justify-between md:w-auto">
          <Button
            variant="ghost"
            size="icon"
            className="-ml-2 h-11 w-11"
            onClick={() =>
              setSelectedDate(addDays(selectedDate, view === "day" ? -1 : -7))
            }
            aria-label={view === "day" ? "Previous day" : "Previous week"}
          >
            <ChevronLeft className="h-5 w-5 text-muted-foreground" />
          </Button>
          <div className="text-center md:w-48">
            <h1 className="text-base md:text-lg font-semibold tracking-tight text-foreground">
              {view === "day"
                ? format(selectedDate, "EEEE, MMM d")
                : `${format(weekStart, "MMM d")} – ${format(addDays(weekStart, 6), "MMM d")}`}
            </h1>
            {view === "day" && isToday(selectedDate) && (
              <p className="text-xs text-primary font-medium">Today</p>
            )}
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="-mr-2 h-11 w-11 md:mr-0"
            onClick={() =>
              setSelectedDate(addDays(selectedDate, view === "day" ? 1 : 7))
            }
            aria-label={view === "day" ? "Next day" : "Next week"}
          >
            <ChevronRight className="h-5 w-5 text-muted-foreground" />
          </Button>
        </div>
        <div className="flex gap-1 rounded-lg bg-muted p-0.5 md:ml-auto">
          {(["day", "week"] as const).map((v) => (
            <button
              key={v}
              onClick={() => setView(v)}
              aria-pressed={view === v}
              className={cn(
                "min-h-9 rounded-md px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                view === v
                  ? "bg-card text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {v === "day" ? "Day" : "Week"}
            </button>
          ))}
        </div>
        <Button
          size="sm"
          onClick={() => {
            setPreselectedTime(undefined);
            setShowAddEvent(true);
          }}
        >
          <Plus className="h-4 w-4 mr-1" /> Event
        </Button>
      </div>

      {/* Calendar grid */}
      <div className="flex-1 overflow-y-auto">
        {view === "day" ? (
          <DayView
            date={selectedDate}
            members={members}
            events={dayEvents(selectedDate)}
            getMemberColor={getMemberColor}
            onSlotClick={handleSlotClick}
            onEventClick={setEditingEvent}
            slotHeight={slotHeight}
          />
        ) : (
          <WeekView
            weekDays={weekDays}
            allEvents={allEvents}
            members={members}
            getMemberColor={getMemberColor}
            onEventClick={setEditingEvent}
          />
        )}
      </div>

      {/* Keyed by the preselected slot: the dialog stays mounted between
          opens, so without a remount its useState initializers would never
          pick up a newly clicked slot or day. */}
      <AddEventDialog
        key={`${format(selectedDate, "yyyy-MM-dd")}|${preselectedTime ?? ""}`}
        open={showAddEvent}
        onOpenChange={setShowAddEvent}
        defaultDate={format(selectedDate, "yyyy-MM-dd")}
        defaultTime={preselectedTime}
      />
      {editingEvent && (
        <AddEventDialog
          key={`edit-${editingEvent.id}`}
          open
          event={editingEvent}
          onOpenChange={(isOpen) => {
            if (!isOpen) setEditingEvent(null);
          }}
          onChanged={(id, next) =>
            setChangedHere((prev) => ({ ...prev, [id]: next }))
          }
        />
      )}
    </div>
  );
}

function DayView({
  members,
  events,
  onSlotClick,
  onEventClick,
  slotHeight,
}: {
  date: Date;
  members: FamilyMember[];
  events: CalendarEvent[];
  getMemberColor: (id: string) => number;
  onSlotClick: (hour: number) => void;
  onEventClick: (event: CalendarEvent) => void;
  slotHeight: number;
}) {
  if (members.length === 0) {
    return (
      <div className="flex items-center justify-center h-64 text-muted-foreground text-sm">
        Add family members to see calendars
      </div>
    );
  }

  // Every column gets the same number of all-day rows, so one person's
  // all-day events cannot push their hours out of line with the others.
  const allDayRows = Math.max(
    0,
    ...members.map(
      (m) =>
        events.filter((e) => e.memberId === m.id && isAllDayEvent(e)).length,
    ),
  );

  return (
    <div className="flex">
      {/* Time column */}
      <div className="w-12 md:w-16 flex-shrink-0 border-r border-border">
        <div aria-hidden className={DAY_HEADER_CLASS}>
          <div className={DAY_HEADER_AVATAR_CLASS} />
          <p className={DAY_HEADER_NAME_CLASS}>&nbsp;</p>
        </div>
        {allDayRows > 0 && (
          <div aria-hidden className={ALL_DAY_STRIP_CLASS}>
            <EmptyAllDayRows count={allDayRows} />
          </div>
        )}
        {HOURS.map((h) => (
          <div
            key={h}
            data-testid={`hour-label-${h}`}
            className="h-16 md:h-20 flex items-start justify-end pr-2 pt-0.5"
          >
            <span className="text-[10px] md:text-xs text-muted-foreground">
              {h === 0
                ? "12a"
                : h < 12
                  ? `${h}a`
                  : h === 12
                    ? "12p"
                    : `${h - 12}p`}
            </span>
          </div>
        ))}
      </div>

      {/* Member columns */}
      {members.map((member) => {
        const memberEvents = events.filter((e) => e.memberId === member.id);
        const allDayEvents = memberEvents.filter(isAllDayEvent);
        const timedEvents = memberEvents.filter((e) => !isAllDayEvent(e));
        const colorIdx = member.colorIndex;
        // Events that overlap on screen sit side by side, so none hides
        // another. Measured on the drawn boxes, because a very short event
        // is drawn taller than its real length.
        const timedLayouts = timedEvents.map((event) => ({
          event,
          ...getTimedLayout(event, slotHeight),
        }));
        const sideBySide = layoutOverlaps(
          timedLayouts.map((l) => ({
            id: l.event.id,
            start: l.top,
            end: l.top + l.height,
          })),
        );

        return (
          <div
            key={member.id}
            className="flex-1 min-w-0 border-r border-border last:border-r-0"
          >
            {/* Member header */}
            <div className={DAY_HEADER_CLASS}>
              <Avatar className={DAY_HEADER_AVATAR_CLASS}>
                <AvatarFallback
                  className={cn(
                    "text-[10px] md:text-xs font-bold text-member-foreground",
                    MEMBER_COLORS[colorIdx],
                  )}
                >
                  {getMemberInitials(member.name)}
                </AvatarFallback>
              </Avatar>
              <p className={DAY_HEADER_NAME_CLASS}>
                {member.name.split(" ")[0]}
              </p>
            </div>

            {/* All-day events strip */}
            {allDayRows > 0 && (
              <div className={ALL_DAY_STRIP_CLASS}>
                {allDayEvents.map((event) => (
                  <div
                    key={event.id}
                    title={event.title}
                    {...editProps(event, onEventClick)}
                    className={cn(
                      ALL_DAY_CHIP_CLASS,
                      MEMBER_BG_LIGHT[colorIdx],
                      MEMBER_BORDER_COLORS[colorIdx],
                      canEditEvent(event) && EDITABLE_EVENT_CLASS,
                    )}
                  >
                    {event.title}
                  </div>
                ))}
                <EmptyAllDayRows count={allDayRows - allDayEvents.length} />
              </div>
            )}

            {/* Time slots */}
            <div className="relative">
              {HOURS.map((h) => (
                <div
                  key={h}
                  data-testid={`day-slot-${h}`}
                  className="h-16 md:h-20 border-b border-border/50 cursor-pointer hover:bg-muted/30 transition-colors"
                  onClick={() => onSlotClick(h)}
                />
              ))}

              {/* Timed events */}
              {timedLayouts.map(
                ({
                  event,
                  top,
                  height,
                  startsBeforeWindow,
                  endsAfterWindow,
                }) => {
                  const { column, columns } = sideBySide[event.id];
                  // Arrows mark an event that carries on above or below
                  // the hours shown.
                  const timeLabel = `${startsBeforeWindow ? "↑ " : ""}${event.startTime}–${event.endTime}${endsAfterWindow ? " ↓" : ""}`;
                  const oneLine = height < TWO_LINE_EVENT_HEIGHT;

                  return (
                    <div
                      key={event.id}
                      title={`${event.title} (${event.startTime}–${event.endTime})`}
                      {...editProps(event, onEventClick)}
                      className={cn(
                        "absolute flex flex-col rounded-md px-1.5 overflow-hidden border-l-2",
                        oneLine ? "justify-center" : "py-0.5",
                        MEMBER_BG_LIGHT[colorIdx],
                        MEMBER_BORDER_COLORS[colorIdx],
                        canEditEvent(event) && EDITABLE_EVENT_CLASS,
                      )}
                      style={{
                        top: `${top}px`,
                        height: `${height}px`,
                        left: `calc(${(column / columns) * 100}% + 2px)`,
                        width: `calc(${100 / columns}% - 4px)`,
                      }}
                    >
                      {oneLine ? (
                        <p className="truncate text-xs leading-4">
                          <span className="font-semibold text-foreground">
                            {event.title}
                          </span>{" "}
                          <span className="text-[11px] text-muted-foreground">
                            {timeLabel}
                          </span>
                        </p>
                      ) : (
                        <>
                          <p className="truncate text-xs leading-4 font-semibold text-foreground">
                            {event.title}
                          </p>
                          <p className="truncate text-[11px] leading-4 text-muted-foreground">
                            {timeLabel}
                          </p>
                        </>
                      )}
                    </div>
                  );
                },
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function WeekView({
  weekDays,
  allEvents,
  members,
  getMemberColor,
  onEventClick,
}: {
  weekDays: Date[];
  allEvents: CalendarEvent[];
  members: FamilyMember[];
  getMemberColor: (id: string) => number;
  onEventClick: (event: CalendarEvent) => void;
}) {
  return (
    <div className="p-3 md:p-6 space-y-2 md:space-y-3">
      {/* Legend */}
      <div className="flex flex-wrap gap-2 md:gap-3 mb-3">
        {members.map((m) => (
          <div key={m.id} className="flex items-center gap-1.5">
            <div
              className={cn(
                "h-2.5 w-2.5 md:h-3 md:w-3 rounded-full",
                MEMBER_COLORS[m.colorIndex],
              )}
            />
            <span className="text-[10px] md:text-sm text-muted-foreground">
              {m.name.split(" ")[0]}
            </span>
          </div>
        ))}
      </div>

      {weekDays.map((day) => {
        const dayEvts = eventsOn(allEvents, day);
        return (
          <div key={day.toISOString()} className="space-y-1">
            <div
              className={cn(
                "flex items-center gap-2 py-1",
                isToday(day) && "text-primary",
              )}
            >
              <span className="text-xs md:text-sm font-semibold w-8 md:w-10">
                {format(day, "EEE")}
              </span>
              <span
                className={cn(
                  "text-xs md:text-sm font-bold h-6 w-6 md:h-7 md:w-7 flex items-center justify-center rounded-full",
                  isToday(day)
                    ? "bg-primary text-primary-foreground"
                    : "text-foreground",
                )}
              >
                {format(day, "d")}
              </span>
            </div>
            {dayEvts.length === 0 ? (
              <p className="text-[10px] md:text-sm text-muted-foreground ml-10 md:ml-14">
                No events
              </p>
            ) : (
              <div className="ml-10 md:ml-14 space-y-1 md:space-y-1.5">
                {dayEvts.map((e) => (
                  <div
                    key={e.id}
                    {...editProps(e, onEventClick)}
                    className={cn(
                      "flex items-center gap-2 md:gap-3 px-2 md:px-3 py-1.5 md:py-2 rounded-md",
                      MEMBER_BG_LIGHT[getMemberColor(e.memberId)],
                      canEditEvent(e) && EDITABLE_EVENT_CLASS,
                    )}
                  >
                    <div
                      className={cn(
                        "h-2 w-2 md:h-2.5 md:w-2.5 rounded-full flex-shrink-0",
                        MEMBER_COLORS[getMemberColor(e.memberId)],
                      )}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs md:text-sm font-medium text-foreground truncate">
                        {e.title}
                      </p>
                      <p className="text-[10px] md:text-xs text-muted-foreground">
                        {isAllDayEvent(e)
                          ? "All day"
                          : `${e.startTime}–${e.endTime}`}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
