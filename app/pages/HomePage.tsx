import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { format, parseISO } from "date-fns";
import { Plus, TriangleAlert } from "lucide-react";

import { useFamilyStore } from "@/store/familyStore";
import CapturePanel from "@/components/capture/CapturePanel";
import TodayLog from "@/components/contributions/TodayLog";
import PageHeader from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import WorkExceptionDialog from "@/components/work/WorkExceptionDialog";
import { useAuth } from "@/contexts/AuthContext";
import { useAreas } from "@/hooks/use-areas";
import { useCalendarEvents, useCalendarSync } from "@/hooks/use-calendar-sync";
import { useAnnualPlans } from "@/hooks/use-annual-plans";
import { useGoals } from "@/hooks/use-goals";
import { useMoneyDates } from "@/hooks/use-money-dates";
import { useWeeklySyncs } from "@/hooks/use-weekly-sync";
import { useWorkSchedule } from "@/hooks/use-work-schedule";
import { byOwner, coverOn, describeCover } from "@/lib/areas";
import type { CoverLine } from "@/lib/areas";
import { inSeason, planOf, planningYear } from "@/lib/annualPlan";
import { summaryText } from "@/lib/goals";
import { lastFullMonth, monthName } from "@/lib/moneyDate";
import { thisAndLast } from "@/lib/weeklySync";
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
import {
  clashFor,
  describeSpan,
  exceptionsOn,
  workOn,
} from "@/lib/workSchedule";
import type { DaySpan, WorkLine } from "@/lib/workSchedule";
import type {
  CalendarEvent,
  FamilyMember,
  MealType,
  Task,
} from "@/types/family";
import type { WorkException } from "@/types/work";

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
  warning,
  children,
}: {
  lead: ReactNode;
  title: string;
  detail?: string;
  /** Something the family should sort out, said in words and marked. */
  warning?: string;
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
        {warning && (
          <span className="flex items-start gap-1 pt-0.5 text-xs text-destructive">
            <TriangleAlert aria-hidden className="mt-0.5 h-3 w-3 shrink-0" />
            <span className="min-w-0 break-words">{warning}</span>
          </span>
        )}
      </span>
      {children}
    </li>
  );
}

function EventRow({
  event,
  family,
  clash,
}: {
  event: CalendarEvent;
  family: Family;
  /** The work exception that takes this event's person away, if any. */
  clash?: DaySpan;
}) {
  return (
    <Row
      lead={isAllDay(event) ? "All day" : `${event.startTime}–${event.endTime}`}
      title={event.title}
      detail={event.location}
      warning={clash && `Clashes with work: ${describeSpan(clash)}`}
    >
      <People ids={[event.memberId]} family={family} />
    </Row>
  );
}

/** One adult's working day: usual hours, then anything different today. */
function WorkRow({ line, family }: { line: WorkLine; family: Family }) {
  return (
    <Row
      lead={
        line.hours ? `${line.hours.startTime}–${line.hours.endTime}` : "Work"
      }
      title={
        line.spans.length > 0
          ? line.spans.map(describeSpan).join(" · ")
          : "Usual hours"
      }
    >
      <People ids={[line.memberId]} family={family} />
    </Row>
  );
}

/** A one-off change to someone's work on a day of the week ahead. */
function WorkChangeRow({ span, family }: { span: DaySpan; family: Family }) {
  return (
    <Row lead="Work" title={describeSpan(span)}>
      <People ids={[span.exception.memberId]} family={family} />
    </Row>
  );
}

/** Who looks after a traveller's areas that day, or that no one does. */
function CoverRow({ line, family }: { line: CoverLine; family: Family }) {
  const nameOf = (id: string) =>
    family.members
      .find((m) => m.id === id)
      ?.name.trim()
      .split(/\s+/)[0] ?? "Someone";
  const { title, detail, warning } = describeCover(
    line,
    nameOf,
    family.currentUserId,
  );
  return <Row lead="Cover" title={title} detail={detail} warning={warning} />;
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
  action,
  children,
}: {
  heading: string;
  empty: string;
  /** A link beside the heading, for example to where this is edited. */
  action?: ReactNode;
  children: ReactNode[];
}) {
  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <h3 className={GROUP_HEADING_CLASS}>{heading}</h3>
        {action}
      </div>
      {children.length === 0 ? (
        <p className="py-2 text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="divide-y divide-border">{children}</ul>
      )}
    </div>
  );
}

/** One row of the planning card: the weekly, monthly and yearly rhythm. */
const PLAN_ROW_CLASS =
  "flex min-h-11 items-center justify-between gap-3 px-4 py-3 hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";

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

  // Work hours are entered by hand and kept on the server for both adults.
  const { data: schedule } = useWorkSchedule(syncFamilyId);
  const [addingWorkChange, setAddingWorkChange] = useState(false);
  const adults = members.filter((m) => m.role === "adult");
  const exceptions: WorkException[] = schedule?.exceptions ?? [];
  const workToday = schedule
    ? workOn(
        today,
        adults.map((m) => m.id),
        schedule,
      )
    : [];

  // Who owns what, and who steps in while an owner travels for work.
  const { data: areas } = useAreas(syncFamilyId);
  const { data: weeklySyncs } = useWeeklySyncs(syncFamilyId);
  const syncThisWeek = thisAndLast(weeklySyncs ?? [], today).thisWeek;
  const goalYear = Number(today.slice(0, 4));
  const { data: goalsData } = useGoals(syncFamilyId, goalYear);
  const { data: moneyDates } = useMoneyDates(syncFamilyId);
  const moneyMonth = lastFullMonth(today);
  const moneyDateDone = !!moneyDates?.some((d) => d.month === moneyMonth);
  // Yearly planning is offered from November through January.
  const planYear = planningYear(today);
  const { data: annualPlans } = useAnnualPlans(syncFamilyId);
  const yearPlanned = !!annualPlans && !!planOf(annualPlans, planYear);
  const ownerGroups = byOwner(
    areas ?? [],
    // The reader first.
    [...adults]
      .sort(
        (a, b) =>
          Number(b.id === currentUserId) - Number(a.id === currentUserId),
      )
      .map((m) => m.id),
  );
  const coverKey = (line: CoverLine) =>
    `cover-${line.ownerId}-${line.coverId ?? "nobody"}`;

  const toggleTask = (task: Task) => {
    const finishing = task.status !== "done";
    if (finishing) setFinishedHere((ids) => new Set(ids).add(task.id));
    updateTask(task.id, { status: finishing ? "done" : "todo" });
  };

  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Home" subtitle={format(new Date(), "EEEE, MMMM d")}>
        {!isDemo && (
          <Button
            variant="outline"
            size="sm"
            className="min-h-11 min-w-11"
            aria-label="Work change"
            onClick={() => setAddingWorkChange(true)}
          >
            <Plus className="h-4 w-4" aria-hidden />
            <span className="max-[359px]:hidden">Work change</span>
          </Button>
        )}
      </PageHeader>
      {fetchError && (
        <div className="border-b border-destructive/20 bg-destructive/10 px-4 py-2 text-xs text-destructive">
          Synced calendars could not be loaded. Showing events saved in
          Homebase.
        </div>
      )}
      <div className="max-w-4xl flex-1 space-y-6 overflow-y-auto p-4 md:p-6">
        {!isDemo && <CapturePanel familyId={syncFamilyId} today={today} />}

        {!isDemo && (
          <div
            role="group"
            aria-label="Planning"
            data-testid="home-planning"
            className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card"
          >
            <Link to="/sync" data-testid="home-sync" className={PLAN_ROW_CLASS}>
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-foreground">
                  Weekly sync
                </span>
                <span className="block break-words text-xs text-muted-foreground">
                  {!weeklySyncs
                    ? "About 15 minutes"
                    : syncThisWeek
                      ? "Done this week"
                      : "Not done yet this week"}
                </span>
              </span>
              <span className="shrink-0 text-xs font-medium text-primary">
                {syncThisWeek ? "Open" : "Start"}
              </span>
            </Link>
            <Link
              to="/money-date"
              data-testid="home-money-date"
              className={PLAN_ROW_CLASS}
            >
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-foreground">
                  Money date
                </span>
                <span className="block break-words text-xs text-muted-foreground">
                  {!moneyDates
                    ? "About 45 minutes, once a month"
                    : `${monthName(moneyMonth)} · ${moneyDateDone ? "Done" : "Not done yet"}`}
                </span>
              </span>
              <span className="shrink-0 text-xs font-medium text-primary">
                {moneyDateDone ? "Open" : "Start"}
              </span>
            </Link>
            <Link
              to="/goals"
              data-testid="home-goals"
              className={PLAN_ROW_CLASS}
            >
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-foreground">
                  Goals for {goalYear}
                </span>
                <span className="block break-words text-xs text-muted-foreground">
                  {goalsData
                    ? summaryText(goalsData.goals)
                    : "Carried through the year"}
                </span>
              </span>
              <span className="shrink-0 text-xs font-medium text-primary">
                Open
              </span>
            </Link>
            {inSeason(today) && (
              <Link
                to="/year"
                data-testid="home-year"
                className={PLAN_ROW_CLASS}
              >
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-foreground">
                    Yearly planning
                  </span>
                  <span className="block break-words text-xs text-muted-foreground">
                    {!annualPlans
                      ? "Once a year"
                      : `${planYear} · ${yearPlanned ? "Done" : "Not done yet"}`}
                  </span>
                </span>
                <span className="shrink-0 text-xs font-medium text-primary">
                  {yearPlanned ? "Open" : "Start"}
                </span>
              </Link>
            )}
          </div>
        )}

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
                <EventRow
                  key={e.id}
                  event={e}
                  family={family}
                  clash={clashFor(e, today, exceptions)}
                />
              ))}
            </Group>
            {!isDemo && (
              <Group
                heading="Work"
                empty="No work hours for today."
                action={
                  <Link
                    to="/work"
                    className="-my-2 flex min-h-11 items-center text-xs font-medium text-primary underline-offset-4 hover:underline"
                  >
                    Edit work hours
                  </Link>
                }
              >
                {[
                  ...workToday.map((line) => (
                    <WorkRow key={line.memberId} line={line} family={family} />
                  )),
                  ...coverOn(today, areas ?? [], exceptions).map((line) => (
                    <CoverRow
                      key={coverKey(line)}
                      line={line}
                      family={family}
                    />
                  )),
                ]}
              </Group>
            )}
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

        {!isDemo && <TodayLog familyId={syncFamilyId} today={today} />}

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
              // Only what differs from the usual week, to keep each day short.
              const workChanges = exceptionsOn(plan.day, exceptions);
              const isEmpty =
                plan.events.length +
                  workChanges.length +
                  plan.meals.length +
                  plan.tasks.length ===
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
                        <EventRow
                          key={e.id}
                          event={e}
                          family={family}
                          clash={clashFor(e, plan.day, exceptions)}
                        />
                      ))}
                      {workChanges.map((span) => (
                        <WorkChangeRow
                          key={span.exception.id}
                          span={span}
                          family={family}
                        />
                      ))}
                      {coverOn(plan.day, areas ?? [], exceptions).map(
                        (line) => (
                          <CoverRow
                            key={coverKey(line)}
                            line={line}
                            family={family}
                          />
                        ),
                      )}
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

        {!isDemo && areas && (
          <section aria-labelledby="home-areas" data-testid="home-areas">
            <div className="mb-2 flex items-center justify-between gap-3">
              <h2
                id="home-areas"
                className="text-base font-semibold text-foreground"
              >
                Who owns what
              </h2>
              <Link
                to="/areas"
                className="-my-2 flex min-h-11 shrink-0 items-center text-xs font-medium text-primary underline-offset-4 hover:underline"
              >
                {areas.length > 0 ? "Edit areas" : "Set up areas"}
              </Link>
            </div>
            <div className="rounded-lg border border-border bg-card px-4 py-3">
              {areas.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No areas yet. Decide who owns what, and what good enough looks
                  like.
                </p>
              ) : (
                <ul className="divide-y divide-border">
                  {ownerGroups.map((group) => {
                    const owner = members.find((m) => m.id === group.ownerId);
                    return (
                      <li key={group.ownerId ?? "nobody"} className="py-2">
                        <span className="block text-xs font-semibold text-muted-foreground">
                          {!owner
                            ? "No one yet"
                            : owner.id === currentUserId
                              ? "You"
                              : owner.name.trim().split(/\s+/)[0]}
                        </span>
                        <span className="block break-words text-sm text-foreground">
                          {group.areas.map((a) => a.name).join(", ") ||
                            "Nothing yet"}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </section>
        )}
      </div>

      <WorkExceptionDialog
        open={addingWorkChange}
        onOpenChange={setAddingWorkChange}
        familyId={syncFamilyId}
        adults={adults}
        defaultMemberId={currentUserId}
        today={today}
      />
    </div>
  );
}
