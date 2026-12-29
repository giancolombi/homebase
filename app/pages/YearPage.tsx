import { useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { format } from "date-fns";
import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";

import { useFamilyStore } from "@/store/familyStore";
import PageHeader from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/contexts/AuthContext";
import { useAnnualPlanActions, useAnnualPlans } from "@/hooks/use-annual-plans";
import { useAreas } from "@/hooks/use-areas";
import { useGoalActions, useGoals } from "@/hooks/use-goals";
import { useMoneyDates } from "@/hooks/use-money-dates";
import { useReminders } from "@/hooks/use-reminders";
import { useToast } from "@/hooks/use-toast";
import { useWorkSchedule } from "@/hooks/use-work-schedule";
import {
  areasLine,
  carriedDraft,
  leaningOnHelp,
  lookBack,
  planOf,
  planningYear,
  stillOpen,
} from "@/lib/annualPlan";
import { areasWithout } from "@/lib/goals";
import { awayBetween, awayDays } from "@/lib/helpAway";
import { lastFullMonth, monthName } from "@/lib/moneyDate";
import { REMINDERS, whenText } from "@/lib/reminders";
import type { Goal } from "@/types/goal";

const CARD_CLASS = "rounded-lg border border-border bg-card p-4";
const NOTE_CLASS = "break-words text-xs text-muted-foreground";
const LINE_CLASS = "break-words text-sm text-foreground";
const LINK_CLASS =
  "flex min-h-11 items-center text-sm font-medium text-primary underline-offset-4 hover:underline";

/** One numbered step of the agenda. */
function Step({
  n,
  title,
  children,
}: {
  n: number;
  title: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={title}
      data-testid={`year-step-${n}`}
      className="space-y-2"
    >
      <h2 className="text-base font-semibold text-foreground">
        {n}. {title}
      </h2>
      <div className={`${CARD_CLASS} space-y-2`}>{children}</div>
    </section>
  );
}

/**
 * The yearly planning session: one page, the same seven steps every year,
 * filled in from what the family already keeps. The work itself happens on
 * the pages each step links to.
 */
export default function YearPage() {
  const { toast } = useToast();
  const { user } = useAuth();
  const [params] = useSearchParams();
  const familyId = useFamilyStore((s) => s.familyId);
  const members = useFamilyStore((s) => s.members);
  const currentUserId = useFamilyStore((s) => s.currentUserId);

  const today = format(new Date(), "yyyy-MM-dd");
  const asked = Number(params.get("year"));
  const [year, setYear] = useState(
    Number.isInteger(asked) && asked >= 2000 && asked <= 2100
      ? asked
      : planningYear(today),
  );

  const isDemo = !user || user.id === "demo-user";
  const myFamilyId = !isDemo ? familyId || null : null;
  const { data: plans, error } = useAnnualPlans(myFamilyId);
  const { save } = useAnnualPlanActions(myFamilyId);
  const { data: lastYear } = useGoals(myFamilyId, year - 1);
  const { data: thisYear } = useGoals(myFamilyId, year);
  const { add } = useGoalActions(myFamilyId);
  const { data: areas } = useAreas(myFamilyId);
  const { data: schedule } = useWorkSchedule(myFamilyId);
  const { data: moneyDates } = useMoneyDates(myFamilyId);
  const { data: reminders } = useReminders(myFamilyId);

  // What is being typed, and for which year: stepping to another year shows
  // that year's own notes.
  const [draft, setDraft] = useState<{ year: number; text: string } | null>(
    null,
  );

  const adults = members.filter((m) => m.role === "adult");
  const firstName = (name: string) => name.trim().split(/\s+/)[0];
  const nameOf = (memberId: string | null, fallback: string) => {
    if (!memberId) return fallback;
    if (memberId === currentUserId) return "you";
    const member = members.find((m) => m.id === memberId);
    return member ? firstName(member.name) : fallback;
  };

  const plan = plans ? planOf(plans, year) : null;
  const before = plans ? planOf(plans, year - 1) : null;
  const notes = draft?.year === year ? draft.text : (plan?.notes ?? "");

  const notSaved = (e: unknown) =>
    toast({
      variant: "destructive",
      title: "Not saved",
      description: e instanceof Error ? e.message : "Please try again.",
    });

  const carry = async (goal: Goal) => {
    try {
      await add.mutateAsync(carriedDraft(goal, year));
    } catch (e) {
      notSaved(e);
    }
  };

  const finish = async () => {
    try {
      await save.mutateAsync({ year, notes });
      setDraft(null);
      toast({ title: plan ? "Notes saved" : `${year} marked planned` });
    } catch (e) {
      notSaved(e);
    }
  };

  const open = stillOpen(lastYear?.goals ?? [], thisYear?.goals ?? []);
  const gaps = areasWithout(thisYear?.goals ?? []);
  const helped = leaningOnHelp(areas ?? []);
  // Time away that is still ahead, up to the end of the year being planned.
  const helpAway = awayBetween(areas ?? [], today, `${year}-12-31`);
  const moneyMonth = lastFullMonth(today);
  const moneyDone = moneyDates?.some((d) => d.month === moneyMonth);

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Yearly planning"
        subtitle="Once a year, in late December"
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
          The yearly planning could not be loaded. Check your connection and
          reload.
        </div>
      )}
      <div className="max-w-4xl flex-1 space-y-4 overflow-y-auto p-4 md:p-6">
        {isDemo ? (
          <p className="text-sm text-muted-foreground">
            Sign in to plan the year with your family.
          </p>
        ) : (
          <>
            <div className="flex items-center gap-1">
              <Button
                variant="ghost"
                size="icon"
                className="h-11 w-11 shrink-0"
                aria-label="Previous year"
                onClick={() => setYear(year - 1)}
              >
                <ChevronLeft className="h-5 w-5 text-muted-foreground" />
              </Button>
              <span
                data-testid="year-plan-year"
                className="min-w-0 text-center text-base font-semibold text-foreground"
              >
                Planning {year}
              </span>
              <Button
                variant="ghost"
                size="icon"
                className="h-11 w-11 shrink-0"
                aria-label="Next year"
                onClick={() => setYear(year + 1)}
              >
                <ChevronRight className="h-5 w-5 text-muted-foreground" />
              </Button>
            </div>

            {plans && (
              <>
                <div data-testid="year-plan-status" className="space-y-3">
                  <p className={NOTE_CLASS}>
                    {plan
                      ? `Done on ${format(new Date(plan.doneAt), "EEE, MMM d")}, by ${nameOf(plan.doneBy, "someone")}.`
                      : `Not done yet for ${year}. Seven steps, top to bottom. Each one opens the page where the work is done.`}
                  </p>
                  {before?.notes && (
                    <div className={CARD_CLASS}>
                      <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        From last time, {year - 1}
                      </h2>
                      <p className="whitespace-pre-wrap break-words pt-1 text-sm text-foreground">
                        {before.notes}
                      </p>
                    </div>
                  )}
                </div>

                <Step n={1} title={`Look back at ${year - 1}`}>
                  <p data-testid="year-look-back" className={LINE_CLASS}>
                    {lastYear ? lookBack(lastYear.goals) : "Loading…"}
                  </p>
                  <p className={NOTE_CLASS}>
                    What went well, what did not, and what you would do
                    differently.
                  </p>
                  <Link to="/review" className={LINK_CLASS}>
                    Open the quarterly review
                  </Link>
                </Step>

                <Step n={2} title={`Goals for ${year}`}>
                  {open.length > 0 && (
                    <div className="space-y-1">
                      <p className="text-xs font-semibold text-muted-foreground">
                        Still open from {year - 1}
                      </p>
                      <ul
                        data-testid="year-still-open"
                        className="divide-y divide-border"
                      >
                        {open.map(({ goal, carried }) => (
                          <li
                            key={goal.id}
                            className="flex min-h-11 items-center justify-between gap-3 py-1.5"
                          >
                            <span className="min-w-0">
                              <span className={`block ${LINE_CLASS}`}>
                                {goal.title}
                              </span>
                              <span className={`block ${NOTE_CLASS}`}>
                                {goal.area}
                              </span>
                            </span>
                            {carried ? (
                              <span className="shrink-0 text-xs text-muted-foreground">
                                In {year}
                              </span>
                            ) : (
                              <Button
                                variant="outline"
                                className="min-h-11 shrink-0"
                                aria-label={`Carry ${goal.title} over to ${year}`}
                                disabled={add.isPending}
                                onClick={() => carry(goal)}
                              >
                                Carry over
                              </Button>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <p data-testid="year-goal-gaps" className={LINE_CLASS}>
                    {!thisYear
                      ? "Loading…"
                      : gaps.length === 0
                        ? "Every area has a goal."
                        : `Areas with no goal yet: ${gaps.join(", ")}`}
                  </p>
                  <Link to={`/goals?year=${year}`} className={LINK_CLASS}>
                    Set goals for {year}
                  </Link>
                </Step>

                <Step n={3} title="Who owns what, and cover">
                  <p data-testid="year-areas" className={LINE_CLASS}>
                    {areas ? areasLine(areas) : "Loading…"}
                  </p>
                  {helped.length > 0 && (
                    <ul data-testid="year-help" className="space-y-1">
                      {helped.map(({ area, covered }) => (
                        <li key={area.id} className={NOTE_CLASS}>
                          <span className="font-medium text-foreground">
                            {area.name}
                          </span>
                          : {area.helper}.{" "}
                          {covered
                            ? `When they are away: ${
                                [
                                  area.coverId
                                    ? nameOf(area.coverId, "someone")
                                    : "",
                                  area.coverNote.trim(),
                                ]
                                  .filter(Boolean)
                                  .join(", ") || "planned"
                              }`
                            : "No cover plan yet."}
                        </li>
                      ))}
                    </ul>
                  )}
                  {helpAway.length > 0 && (
                    <ul data-testid="year-help-away" className="space-y-1">
                      {helpAway.map(({ area, away, covered }) => (
                        <li key={away.id} className={LINE_CLASS}>
                          {area.name}: help away {awayDays(away, today)}
                          {!covered && " · no cover plan yet"}
                        </li>
                      ))}
                    </ul>
                  )}
                  <p className={NOTE_CLASS}>
                    Plan cover for the weeks your usual help is away. Add the
                    dates on each area.
                  </p>
                  <Link to="/areas" className={LINK_CLASS}>
                    Open who owns what
                  </Link>
                </Step>

                <Step n={4} title="Work hours">
                  <ul data-testid="year-work" className="space-y-1">
                    {adults.map((adult) => {
                      const confirmed = schedule?.confirmations.find(
                        (c) => c.memberId === adult.id,
                      );
                      return (
                        <li key={adult.id} className={LINE_CLASS}>
                          {adult.id === currentUserId
                            ? "You"
                            : firstName(adult.name)}
                          :{" "}
                          {confirmed
                            ? `confirmed through ${format(new Date(`${confirmed.confirmedThrough}T00:00:00`), "MMM d")}`
                            : "not confirmed yet"}
                        </li>
                      );
                    })}
                  </ul>
                  <p className={NOTE_CLASS}>
                    Is each usual week still right for {year}? Add the time away
                    you already know about.
                  </p>
                  <Link to="/work" className={LINK_CLASS}>
                    Open work hours
                  </Link>
                </Step>

                <Step n={5} title="Money">
                  <p data-testid="year-money" className={LINE_CLASS}>
                    {!moneyDates
                      ? "Loading…"
                      : `Money date for ${monthName(moneyMonth)}: ${moneyDone ? "done" : "not done yet"}`}
                  </p>
                  <p className={NOTE_CLASS}>
                    The year&apos;s numbers are in Finance. Money goals go under
                    Goals, in the Money area.
                  </p>
                  <Link
                    to={`/money-year?year=${year - 1}`}
                    className={LINK_CLASS}
                  >
                    Open the yearly money session
                  </Link>
                  <Link to="/finance" className={LINK_CLASS}>
                    Open Finance
                  </Link>
                  <Link to="/money-date" className={LINK_CLASS}>
                    Open the money date
                  </Link>
                </Step>

                <Step n={6} title={`The rhythm for ${year}`}>
                  {reminders && (
                    <ul data-testid="year-rhythm" className="space-y-1">
                      {REMINDERS.map((r) => {
                        const choice = reminders.settings[r.name];
                        return (
                          <li key={r.name} className={LINE_CLASS}>
                            {r.title}:{" "}
                            {choice.on
                              ? whenText(r.name, choice)
                              : "no reminder"}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  <p className={NOTE_CLASS}>
                    Weekly sync, monthly money date, quarterly review. These
                    reminders are yours; each adult sets their own.
                  </p>
                  <Link to="/settings" className={LINK_CLASS}>
                    Change my reminders
                  </Link>
                </Step>

                <Step n={7} title="Wrap up">
                  <div className="space-y-1.5">
                    <Label htmlFor="year-notes">
                      What you decided for {year} (optional)
                    </Label>
                    <Textarea
                      id="year-notes"
                      value={notes}
                      maxLength={1000}
                      rows={4}
                      placeholder="e.g. Daycare starts in September; Grandma is away in March and April"
                      onChange={(e) => setDraft({ year, text: e.target.value })}
                    />
                  </div>
                  <Button
                    className="min-h-11 w-full sm:w-auto"
                    disabled={save.isPending}
                    onClick={finish}
                  >
                    {plan ? "Save notes" : `Mark ${year} planned`}
                  </Button>
                </Step>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
