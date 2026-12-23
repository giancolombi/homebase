import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import { format, parseISO } from "date-fns";

import { useFamilyStore } from "@/store/familyStore";
import PageHeader from "@/components/layout/PageHeader";
import { Checkbox } from "@/components/ui/checkbox";
import { useAuth } from "@/contexts/AuthContext";
import { useCalendarEvents, useCalendarSync } from "@/hooks/use-calendar-sync";
import { MEMBER_COLORS } from "@/lib/memberColors";
import { cn } from "@/lib/utils";
import {
  daysFrom,
  isAllDay,
  overdueTasks,
  planFor,
  withSyncedEvents,
} from "@/lib/weekAhead";
import type { DayPlan, PlannedMeal } from "@/lib/weekAhead";
import type {
  CalendarEvent,
  FamilyMember,
  MealType,
  Task,
} from "@/types/family";

const MEAL_LABELS: Record<MealType, string> = {
  breakfast: "Breakfast",
  lunch: "Lunch",
  dinner: "Dinner",
};

const GROUP_HEADING_CLASS =
  "text-xs font-semibold uppercase tracking-wide text-muted-foreground";

interface Family {
  members: FamilyMember[];
  currentUserId: string | null;
}

/** Who has it: a colour dot and a first name, "You" for the reader. */
function People({
  ids,
  family,
  whenNoOne,
}: {
  ids: string[];
  family: Family;
  whenNoOne?: string;
}) {
  const people = ids
    .map((id) => family.members.find((m) => m.id === id))
    .filter((m): m is FamilyMember => !!m);
  if (people.length === 0) {
    return whenNoOne ? (
      <span className="shrink-0 pt-0.5 text-xs text-muted-foreground">
        {whenNoOne}
      </span>
    ) : null;
  }
  return (
    <span className="flex max-w-[40%] shrink-0 flex-wrap justify-end gap-x-2 gap-y-1 pt-0.5">
      {people.map((m) => {
        const isReader = m.id === family.currentUserId;
        return (
          <span key={m.id} className="flex items-center gap-1.5 text-xs">
            <span
              aria-hidden
              className={cn(
                "h-2.5 w-2.5 shrink-0 rounded-full",
                MEMBER_COLORS[m.colorIndex] || "bg-muted",
              )}
            />
            <span
              className={cn(
                "break-words",
                isReader
                  ? "font-semibold text-foreground"
                  : "text-muted-foreground",
              )}
            >
              {isReader ? "You" : m.name.trim().split(/\s+/)[0]}
            </span>
          </span>
        );
      })}
    </span>
  );
}

/** One line of the day: when or what kind, the thing itself, who has it. */
function Row({
  lead,
  title,
  detail,
  children,
}: {
  lead: ReactNode;
  title: string;
  detail?: string;
  children?: ReactNode;
}) {
  return (
    <li className="flex items-start gap-3 py-2">
      <span className="w-20 shrink-0 pt-0.5 text-xs tabular-nums text-muted-foreground">
        {lead}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block break-words text-sm font-medium text-foreground">
          {title}
        </span>
        {detail && (
          <span className="block break-words text-xs text-muted-foreground">
            {detail}
          </span>
        )}
      </span>
      {children}
    </li>
  );
}

function EventRow({ event, family }: { event: CalendarEvent; family: Family }) {
  return (
    <Row
      lead={isAllDay(event) ? "All day" : `${event.startTime}–${event.endTime}`}
      title={event.title}
      detail={event.location}
    >
      <People ids={[event.memberId]} family={family} />
    </Row>
  );
}

function MealRow({ meal }: { meal: PlannedMeal }) {
  return <Row lead={MEAL_LABELS[meal.mealType]} title={meal.title} />;
}

function TaskRow({
  task,
  family,
  overdue,
  onToggle,
}: {
  task: Task;
  family: Family;
  overdue?: boolean;
  onToggle: (task: Task) => void;
}) {
  const isDone = task.status === "done";
  return (
    <li className="flex items-start gap-3">
      <label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-start gap-3 py-2">
        <span className="flex w-20 shrink-0 items-center gap-2 pt-0.5 text-xs text-muted-foreground">
          <Checkbox
            checked={isDone}
            onCheckedChange={() => onToggle(task)}
            aria-label={task.title}
          />
          Task
        </span>
        <span className="min-w-0 flex-1">
          <span
            className={cn(
              "block break-words text-sm font-medium text-foreground",
              isDone && "text-muted-foreground line-through",
            )}
          >
            {task.title}
          </span>
          {overdue && !isDone && (
            <span className="block text-xs text-destructive">
              Overdue · {format(parseISO(task.deadline!.slice(0, 10)), "MMM d")}
            </span>
          )}
        </span>
      </label>
      <span className="flex max-w-[40%] shrink-0 justify-end py-2">
        <People ids={task.assignedTo} family={family} whenNoOne="No one yet" />
      </span>
    </li>
  );
}

function Group({
  heading,
  empty,
  children,
}: {
  heading: string;
  empty: string;
  children: ReactNode[];
}) {
  return (
    <div>
      <h3 className={GROUP_HEADING_CLASS}>{heading}</h3>
      {children.length === 0 ? (
        <p className="py-2 text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="divide-y divide-border">{children}</ul>
      )}
    </div>
  );
}

export default function HomePage() {
  const { user } = useAuth();
  const familyId = useFamilyStore((s) => s.familyId);
  const members = useFamilyStore((s) => s.members);
  const currentUserId = useFamilyStore((s) => s.currentUserId);
  const savedEvents = useFamilyStore((s) => s.events);
  const tasks = useFamilyStore((s) => s.tasks);
  const mealPlan = useFamilyStore((s) => s.mealPlan);
  const recipes = useFamilyStore((s) => s.recipes);
  const updateTask = useFamilyStore((s) => s.updateTask);

  // A task ticked here stays in view, crossed out, until the page is left.
  const [finishedHere, setFinishedHere] = useState<Set<string>>(new Set());

  const today = format(new Date(), "yyyy-MM-dd");
  const days = useMemo(() => daysFrom(today, 7), [today]);

  // Same sources as the calendar: synced calendars are refreshed, then read.
  const isDemo = !user || user.id === "demo-user";
  const syncFamilyId = !isDemo ? familyId || null : null;
  useCalendarSync(syncFamilyId);
  const { data: fetchedEvents, error: fetchError } = useCalendarEvents(
    syncFamilyId,
    days[0],
    days[days.length - 1],
  );

  const { todayPlan, overdue, weekAhead } = useMemo(() => {
    const sources = {
      events: withSyncedEvents(savedEvents, fetchedEvents),
      tasks,
      mealPlan,
      recipes,
      keepTaskIds: finishedHere,
    };
    const plans: DayPlan[] = days.map((day) => planFor(day, sources));
    return {
      todayPlan: plans[0],
      overdue: overdueTasks(tasks, today, finishedHere),
      weekAhead: plans.slice(1),
    };
  }, [
    days,
    today,
    savedEvents,
    fetchedEvents,
    tasks,
    mealPlan,
    recipes,
    finishedHere,
  ]);

  const family: Family = { members, currentUserId };

  const toggleTask = (task: Task) => {
    const finishing = task.status !== "done";
    if (finishing) setFinishedHere((ids) => new Set(ids).add(task.id));
    updateTask(task.id, { status: finishing ? "done" : "todo" });
  };

  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Home" subtitle={format(new Date(), "EEEE, MMMM d")} />
      {fetchError && (
        <div className="border-b border-destructive/20 bg-destructive/10 px-4 py-2 text-xs text-destructive">
          Synced calendars could not be loaded. Showing events saved in
          Homebase.
        </div>
      )}
      <div className="max-w-4xl flex-1 space-y-6 overflow-y-auto p-4 md:p-6">
        <section aria-labelledby="home-today" data-testid="home-today">
          <h2
            id="home-today"
            className="mb-2 text-base font-semibold text-foreground"
          >
            Today
          </h2>
          <div className="space-y-4 rounded-lg border border-border bg-card p-4">
            <Group heading="Calendar" empty="Nothing on the calendar today.">
              {todayPlan.events.map((e) => (
                <EventRow key={e.id} event={e} family={family} />
              ))}
            </Group>
            <Group heading="Meals" empty="No meals planned today.">
              {todayPlan.meals.map((m) => (
                <MealRow key={`${m.mealType}-${m.title}`} meal={m} />
              ))}
            </Group>
            <Group heading="Tasks" empty="Nothing due today.">
              {[
                ...overdue.map((t) => (
                  <TaskRow
                    key={t.id}
                    task={t}
                    family={family}
                    overdue
                    onToggle={toggleTask}
                  />
                )),
                ...todayPlan.tasks.map((t) => (
                  <TaskRow
                    key={t.id}
                    task={t}
                    family={family}
                    onToggle={toggleTask}
                  />
                )),
              ]}
            </Group>
          </div>
        </section>

        <section aria-labelledby="home-week" data-testid="home-week">
          <h2
            id="home-week"
            className="mb-2 text-base font-semibold text-foreground"
          >
            The week ahead
          </h2>
          <div className="space-y-3">
            {weekAhead.map((plan, i) => {
              const date = parseISO(plan.day);
              const isEmpty =
                plan.events.length + plan.meals.length + plan.tasks.length ===
                0;
              return (
                <div
                  key={plan.day}
                  data-testid={`home-day-${plan.day}`}
                  className="rounded-lg border border-border bg-card px-4 py-3"
                >
                  <h3 className="flex items-baseline gap-2 text-sm font-semibold text-foreground">
                    {i === 0 ? "Tomorrow" : format(date, "EEEE")}
                    <span className="text-xs font-normal text-muted-foreground">
                      {format(date, "MMM d")}
                    </span>
                  </h3>
                  {isEmpty ? (
                    <p className="pt-1 text-sm text-muted-foreground">
                      Nothing planned
                    </p>
                  ) : (
                    <ul className="divide-y divide-border">
                      {plan.events.map((e) => (
                        <EventRow key={e.id} event={e} family={family} />
                      ))}
                      {plan.meals.map((m) => (
                        <MealRow key={`${m.mealType}-${m.title}`} meal={m} />
                      ))}
                      {plan.tasks.map((t) => (
                        <TaskRow
                          key={t.id}
                          task={t}
                          family={family}
                          onToggle={toggleTask}
                        />
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
