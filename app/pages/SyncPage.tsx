import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { format, parseISO } from "date-fns";
import { ArrowLeft, Check, TriangleAlert } from "lucide-react";

import { useFamilyStore } from "@/store/familyStore";
import CapturePanel from "@/components/capture/CapturePanel";
import WhoDidWhat from "@/components/contributions/WhoDidWhat";
import PageHeader from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/contexts/AuthContext";
import { useAreas } from "@/hooks/use-areas";
import { plusDays } from "@/lib/capture";
import { awayBetween, awayText } from "@/lib/helpAway";
import { finishedBetween } from "@/lib/tasksDone";
import { useCalendarEvents, useCalendarSync } from "@/hooks/use-calendar-sync";
import { useToast } from "@/hooks/use-toast";
import { useWeeklySyncActions, useWeeklySyncs } from "@/hooks/use-weekly-sync";
import {
  useWorkSchedule,
  useWorkScheduleActions,
} from "@/hooks/use-work-schedule";
import { daysFrom, planFor, withSyncedEvents } from "@/lib/weekAhead";
import {
  areaGaps,
  changesBetween,
  dinnerGaps,
  snagsFor,
  tasksToTalkAbout,
  thisAndLast,
  weekStartOf,
} from "@/lib/weeklySync";
import { isConfirmedFor, KIND_LABELS, whenText } from "@/lib/workSchedule";
import type { Task } from "@/types/family";

const CARD_CLASS = "rounded-lg border border-border bg-card p-4";
const LINK_CLASS =
  "-my-2 flex min-h-11 shrink-0 items-center text-xs font-medium text-primary underline-offset-4 hover:underline";
const NOTE_CLASS = "break-words text-sm text-muted-foreground";
/** How many tasks a list shows before it says how many more there are. */
const LIST_MAX = 5;

const shortDay = (day: string) => format(parseISO(day), "EEE, MMM d");

/** One step of the agenda: a numbered heading, a link out, and a card. */
function Step({
  number,
  title,
  link,
  children,
}: {
  number: number;
  title: string;
  /** Where the thing itself is changed. */
  link?: { to: string; label: string };
  children: ReactNode;
}) {
  const id = `sync-step-${number}`;
  return (
    <section aria-labelledby={id} data-testid={id}>
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2
          id={id}
          className="min-w-0 break-words text-base font-semibold text-foreground"
        >
          {number}. {title}
        </h2>
        {link && (
          <Link to={link.to} className={LINK_CLASS}>
            {link.label}
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

/** A short list of tasks, saying how many more there are past the first few. */
function TaskList({
  heading,
  tasks,
  detail,
}: {
  heading: string;
  tasks: Task[];
  detail: (task: Task) => string;
}) {
  if (tasks.length === 0) return null;
  return (
    <div>
      <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {heading} ({tasks.length})
      </h3>
      <ul className="divide-y divide-border">
        {tasks.slice(0, LIST_MAX).map((task) => (
          <li key={task.id} className="py-2">
            <span className="block break-words text-sm font-medium text-foreground">
              {task.title}
            </span>
            <span className="block break-words text-xs text-muted-foreground">
              {detail(task)}
            </span>
          </li>
        ))}
      </ul>
      {tasks.length > LIST_MAX && (
        <p className="pt-1 text-xs text-muted-foreground">
          and {tasks.length - LIST_MAX} more
        </p>
      )}
    </div>
  );
}

export default function SyncPage() {
  const { toast } = useToast();
  const { user } = useAuth();
  const familyId = useFamilyStore((s) => s.familyId);
  const members = useFamilyStore((s) => s.members);
  const currentUserId = useFamilyStore((s) => s.currentUserId);
  const savedEvents = useFamilyStore((s) => s.events);
  const tasks = useFamilyStore((s) => s.tasks);
  const mealPlan = useFamilyStore((s) => s.mealPlan);
  const recipes = useFamilyStore((s) => s.recipes);

  const isDemo = !user || user.id === "demo-user";
  const syncFamilyId = !isDemo ? familyId || null : null;

  const today = format(new Date(), "yyyy-MM-dd");
  // The same seven days Home shows, and the two weeks work is confirmed for.
  const week = useMemo(() => daysFrom(today, 7), [today]);
  const twoWeeksEnd = useMemo(() => daysFrom(today, 14)[13], [today]);

  useCalendarSync(syncFamilyId);
  const { data: fetchedEvents } = useCalendarEvents(
    syncFamilyId,
    week[0],
    week[week.length - 1],
  );
  const { data: schedule } = useWorkSchedule(syncFamilyId);
  const workActions = useWorkScheduleActions(syncFamilyId);
  const { data: areas } = useAreas(syncFamilyId);
  const { data: syncs, error } = useWeeklySyncs(syncFamilyId);
  const { save } = useWeeklySyncActions(syncFamilyId);

  const plans = useMemo(() => {
    const sources = {
      events: withSyncedEvents(savedEvents, fetchedEvents),
      tasks,
      mealPlan,
      recipes,
    };
    return week.map((day) => planFor(day, sources));
  }, [week, savedEvents, fetchedEvents, tasks, mealPlan, recipes]);

  // The reader first, as everywhere else.
  const adults = members
    .filter((m) => m.role === "adult")
    .sort(
      (a, b) => Number(b.id === currentUserId) - Number(a.id === currentUserId),
    );
  const firstName = (memberId: string) =>
    members
      .find((m) => m.id === memberId)
      ?.name.trim()
      .split(/\s+/)[0] ?? "Someone";
  const nameOf = (memberId: string | null) =>
    !memberId
      ? "Someone"
      : memberId === currentUserId
        ? "You"
        : firstName(memberId);

  const exceptions = schedule?.exceptions ?? [];
  const snags = snagsFor(
    plans,
    exceptions,
    areas ?? [],
    firstName,
    currentUserId,
  );
  const eventCount = plans.reduce((n, plan) => n + plan.events.length, 0);
  const noDinner = dinnerGaps(plans);
  const { overdue, unowned } = tasksToTalkAbout(tasks, today);
  // Titles under who finished them. Nothing is counted or scored.
  const finished = finishedBetween(
    tasks,
    plusDays(today, -6),
    today,
    adults.map((m) => m.id),
  );
  const gaps = areaGaps(areas ?? []);
  const helpAway = awayBetween(areas ?? [], today, twoWeeksEnd);
  const { thisWeek, last } = thisAndLast(syncs ?? [], today);

  // The notes box shows what was saved for this week until it is typed in.
  const [draft, setDraft] = useState<string | null>(null);
  const notes = draft ?? thisWeek?.notes ?? "";

  const notSaved = (e: unknown) =>
    toast({
      variant: "destructive",
      title: "Not saved",
      description: e instanceof Error ? e.message : "Please try again.",
    });

  const confirmWork = async (memberId: string) => {
    try {
      await workActions.confirm.mutateAsync({ memberId, through: twoWeeksEnd });
    } catch (e) {
      notSaved(e);
    }
  };

  const finish = async () => {
    try {
      await save.mutateAsync({ weekStart: weekStartOf(today), notes });
      toast({ title: thisWeek ? "Notes saved" : "Weekly sync done" });
    } catch (e) {
      notSaved(e);
    }
  };

  const names = (list: { name: string }[]) =>
    list.map((a) => a.name).join(", ");

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Weekly sync"
        subtitle="About 15 minutes"
        leading={
          <Button
            asChild
            variant="ghost"
            size="icon"
            className="-ml-2 h-11 w-11"
          >
            <Link to="/home" aria-label="Back to Home">
              <ArrowLeft className="h-5 w-5 text-muted-foreground" />
            </Link>
          </Button>
        }
      />
      {error && (
        <div
          role="alert"
          className="border-b border-destructive/20 bg-destructive/10 px-4 py-2 text-xs text-destructive"
        >
          The weekly sync could not be loaded. Check your connection and reload.
        </div>
      )}
      <div className="max-w-4xl flex-1 space-y-6 overflow-y-auto p-4 md:p-6">
        {isDemo ? (
          <p className="text-sm text-muted-foreground">
            Sign in to run a weekly sync for your family.
          </p>
        ) : (
          syncs && (
            <>
              <div data-testid="sync-status" className="space-y-3">
                <p className={NOTE_CLASS}>
                  {thisWeek
                    ? `Done this week, on ${shortDay(format(new Date(thisWeek.doneAt), "yyyy-MM-dd"))}, by ${nameOf(thisWeek.doneBy).replace("You", "you")}.`
                    : "Not done yet this week. Everything below is filled in from what you already keep here."}
                </p>
                {last?.notes && (
                  <div className={CARD_CLASS}>
                    <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      From last time, week of {shortDay(last.weekStart)}
                    </h2>
                    <p className="whitespace-pre-wrap break-words pt-1 text-sm text-foreground">
                      {last.notes}
                    </p>
                  </div>
                )}
              </div>

              <Step number={1} title="Looking back: who did what">
                <div className={CARD_CLASS}>
                  <WhoDidWhat
                    familyId={syncFamilyId}
                    today={today}
                    adultIds={adults.map((m) => m.id)}
                    readerId={currentUserId}
                    nameOf={firstName}
                  />
                </div>
              </Step>

              <Step
                number={2}
                title="Work: the next two weeks"
                link={{ to: "/work", label: "Edit work hours" }}
              >
                <div className={`${CARD_CLASS} divide-y divide-border py-1`}>
                  {adults.map((member) => {
                    const confirmation = schedule?.confirmations.find(
                      (c) => c.memberId === member.id,
                    );
                    const isConfirmed = isConfirmedFor(
                      confirmation,
                      twoWeeksEnd,
                    );
                    const changes = changesBetween(
                      exceptions,
                      member.id,
                      today,
                      twoWeeksEnd,
                    );
                    const name = nameOf(member.id);
                    return (
                      <div
                        key={member.id}
                        role="group"
                        aria-label={
                          name === "You" ? "Your work" : `${name}'s work`
                        }
                        className="space-y-1 py-3"
                      >
                        <h3 className="text-sm font-semibold text-foreground">
                          {name}
                        </h3>
                        {changes.length === 0 ? (
                          <p className={NOTE_CLASS}>
                            No changes in the next two weeks.
                          </p>
                        ) : (
                          <ul>
                            {changes.map((e) => (
                              <li
                                key={e.id}
                                className="break-words text-sm text-foreground"
                              >
                                {KIND_LABELS[e.kind]} · {whenText(e)}
                              </li>
                            ))}
                          </ul>
                        )}
                        {!isConfirmed &&
                          isConfirmedFor(confirmation, today) && (
                            <p className={NOTE_CLASS}>
                              Last confirmed through{" "}
                              {shortDay(confirmation!.confirmedThrough)}.
                            </p>
                          )}
                        {isConfirmed ? (
                          <p className="flex items-center gap-1.5 pt-1 text-sm text-foreground">
                            <Check
                              aria-hidden
                              className="h-4 w-4 shrink-0 text-primary"
                            />
                            Confirmed through{" "}
                            {shortDay(confirmation!.confirmedThrough)}
                          </p>
                        ) : (
                          <Button
                            variant="outline"
                            className="mt-1 min-h-11 w-full sm:w-auto"
                            disabled={
                              !schedule || workActions.confirm.isPending
                            }
                            aria-label={
                              name === "You"
                                ? "Confirm my next two weeks"
                                : `Confirm the next two weeks for ${name}`
                            }
                            onClick={() => confirmWork(member.id)}
                          >
                            Confirm the next two weeks
                          </Button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </Step>

              <Step
                number={3}
                title="The next 7 days"
                link={{ to: "/calendar", label: "Open the calendar" }}
              >
                <div className={CARD_CLASS}>
                  <p className={NOTE_CLASS}>
                    {eventCount === 0
                      ? "Nothing on the calendar."
                      : eventCount === 1
                        ? "1 event on the calendar."
                        : `${eventCount} events on the calendar.`}{" "}
                    {snags.length === 0 && "No clashes and no gaps in cover."}
                  </p>
                  {snags.length > 0 && (
                    <ul className="mt-1 divide-y divide-border">
                      {snags.map((snag) => (
                        <li
                          key={`${snag.day}-${snag.title}-${snag.detail}`}
                          className="py-2"
                        >
                          <span className="block text-xs text-muted-foreground">
                            {shortDay(snag.day)}
                          </span>
                          <span className="block break-words text-sm font-medium text-foreground">
                            {snag.title}
                          </span>
                          <span className="flex items-start gap-1 pt-0.5 text-xs text-destructive">
                            <TriangleAlert
                              aria-hidden
                              className="mt-0.5 h-3 w-3 shrink-0"
                            />
                            <span className="min-w-0 break-words">
                              {snag.detail}
                            </span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </Step>

              <Step number={4} title="Anything to add">
                <CapturePanel familyId={syncFamilyId} today={today} />
              </Step>

              <Step
                number={5}
                title="Tasks"
                link={{ to: "/tasks", label: "Open tasks" }}
              >
                <div className={`${CARD_CLASS} space-y-3`}>
                  {overdue.length + unowned.length === 0 && (
                    <p className={NOTE_CLASS}>
                      Nothing is late, and every task has someone.
                    </p>
                  )}
                  <TaskList
                    heading="Late"
                    tasks={overdue}
                    detail={(task) =>
                      `Was due ${shortDay(task.deadline!.slice(0, 10))} · ${
                        task.assignedTo.length > 0
                          ? task.assignedTo.map(nameOf).join(", ")
                          : "No one yet"
                      }`
                    }
                  />
                  <TaskList
                    heading="No one yet"
                    tasks={unowned}
                    detail={(task) =>
                      task.deadline
                        ? `Due ${shortDay(task.deadline.slice(0, 10))}`
                        : "No date"
                    }
                  />
                  {finished.length > 0 && (
                    <div data-testid="sync-tasks-finished">
                      <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        Finished in the last 7 days
                      </h3>
                      <ul className="divide-y divide-border">
                        {finished.map((group) => (
                          <li
                            key={group.memberId ?? "someone"}
                            className="py-2"
                          >
                            <span className="block text-sm font-medium text-foreground">
                              {nameOf(group.memberId)}
                            </span>
                            <span className="block break-words text-xs text-muted-foreground">
                              {group.tasks
                                .slice(0, LIST_MAX)
                                .map((t) => t.title)
                                .join(" · ")}
                              {group.tasks.length > LIST_MAX &&
                                ` · and ${group.tasks.length - LIST_MAX} more`}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </Step>

              <Step
                number={6}
                title="Dinners"
                link={{ to: "/meals", label: "Plan meals" }}
              >
                <div className={CARD_CLASS}>
                  <p className="break-words text-sm text-foreground">
                    {noDinner.length === 0
                      ? "Dinner is planned for all of the next 7 days."
                      : `Dinner is planned for ${week.length - noDinner.length} of the next 7 days.`}
                  </p>
                  {noDinner.length > 0 && (
                    <p className={NOTE_CLASS}>
                      Not yet:{" "}
                      {noDinner
                        .map((day) => format(parseISO(day), "EEE"))
                        .join(", ")}
                    </p>
                  )}
                </div>
              </Step>

              <Step
                number={7}
                title="Who owns what"
                link={{
                  to: "/areas",
                  label: areas?.length ? "Edit areas" : "Set up areas",
                }}
              >
                <div className={`${CARD_CLASS} space-y-1`}>
                  {!areas?.length ? (
                    <p className={NOTE_CLASS}>No areas yet.</p>
                  ) : gaps.noOwner.length +
                      gaps.noStandard.length +
                      gaps.noCover.length ===
                    0 ? (
                    <p className={NOTE_CLASS}>
                      Every area has an owner, a written standard and a cover.
                    </p>
                  ) : (
                    <>
                      {gaps.noOwner.length > 0 && (
                        <p className="break-words text-sm text-foreground">
                          No owner: {names(gaps.noOwner)}
                        </p>
                      )}
                      {gaps.noStandard.length > 0 && (
                        <p className="break-words text-sm text-foreground">
                          No written standard: {names(gaps.noStandard)}
                        </p>
                      )}
                      {gaps.noCover.length > 0 && (
                        <p className="break-words text-sm text-foreground">
                          No cover: {names(gaps.noCover)}
                        </p>
                      )}
                    </>
                  )}
                  {helpAway.length > 0 && (
                    <div data-testid="sync-help-away" className="pt-2">
                      <p className="text-xs font-semibold text-muted-foreground">
                        Help away in the next two weeks
                      </p>
                      <ul className="divide-y divide-border">
                        {helpAway.map(({ area, away, covered }) => (
                          <li key={away.id} className="py-2">
                            <span className="block break-words text-sm font-medium text-foreground">
                              {area.name}: {area.helper}
                            </span>
                            <span className="block break-words text-xs text-muted-foreground">
                              {awayText(away, today)}
                            </span>
                            {!covered && (
                              <span className="flex items-start gap-1 pt-0.5 text-xs text-destructive">
                                <TriangleAlert
                                  aria-hidden
                                  className="mt-0.5 h-3 w-3 shrink-0"
                                />
                                <span className="min-w-0 break-words">
                                  No cover plan yet
                                </span>
                              </span>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </Step>

              <Step number={8} title="Wrap up">
                <div className={`${CARD_CLASS} space-y-3`}>
                  <div className="space-y-1.5">
                    <Label htmlFor="sync-notes">
                      Anything to pick up next time (optional)
                    </Label>
                    <Textarea
                      id="sync-notes"
                      value={notes}
                      maxLength={1000}
                      rows={3}
                      placeholder="e.g. Book the plumber"
                      onChange={(e) => setDraft(e.target.value)}
                    />
                  </div>
                  <Button
                    className="min-h-11 w-full sm:w-auto"
                    disabled={save.isPending}
                    onClick={finish}
                  >
                    {thisWeek ? "Save notes" : "Mark this week's sync done"}
                  </Button>
                </div>
              </Step>
            </>
          )
        )}
      </div>
    </div>
  );
}
