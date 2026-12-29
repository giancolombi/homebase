import { useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { format } from "date-fns";
import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";

import { useFamilyStore } from "@/store/familyStore";
import SavedByMonthChart from "@/components/finance/planning/SavedByMonthChart";
import { Stat } from "@/components/finance/planning/shared";
import PageHeader from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/contexts/AuthContext";
import { useGoals } from "@/hooks/use-goals";
import { useMoneyDatesOf } from "@/hooks/use-money-dates";
import { useMoneyYearActions, useMoneyYears } from "@/hooks/use-money-years";
import { useToast } from "@/hooks/use-toast";
import { STATUS_LABEL } from "@/lib/goals";
import { money, signedMoney } from "@/lib/labels";
import {
  decisions,
  missed,
  moneyGoals,
  moneyYear,
  monthsOf,
  yearNumbers,
  yearOf,
  yearTitle,
} from "@/lib/moneyYear";

const CARD_CLASS = "rounded-lg border border-border bg-card p-4";
const NOTE_CLASS = "break-words text-xs text-muted-foreground";
const LINE_CLASS = "break-words text-sm text-foreground";
const LINK_CLASS =
  "flex min-h-11 items-center text-sm font-medium text-primary underline-offset-4 hover:underline";
// One column on the narrowest phones so a long amount never spills, two on
// most phones, three from a tablet up.
const TILES_CLASS =
  "grid grid-cols-1 gap-3 min-[360px]:grid-cols-2 sm:grid-cols-3";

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
      data-testid={`money-year-step-${n}`}
      className="space-y-2"
    >
      <h2 className="text-base font-semibold text-foreground">
        {n}. {title}
      </h2>
      <div className={`${CARD_CLASS} space-y-3`}>{children}</div>
    </section>
  );
}

/**
 * The yearly money session: one page that looks back on a whole year, from
 * the numbers and notes kept at each monthly money date, then points at the
 * money goals for the year ahead. Nothing is entered twice.
 */
export default function MoneyYearPage() {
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
      : moneyYear(today),
  );

  const isDemo = !user || user.id === "demo-user";
  const myFamilyId = !isDemo ? familyId || null : null;
  const { data: years, error } = useMoneyYears(myFamilyId);
  const { save } = useMoneyYearActions(myFamilyId);
  const { data: dates } = useMoneyDatesOf(myFamilyId, year);
  const { data: ahead } = useGoals(myFamilyId, year + 1);

  // What is being typed, and for which year: stepping to another year shows
  // that year's own notes.
  const [draft, setDraft] = useState<{ year: number; text: string } | null>(
    null,
  );

  const nameOf = (memberId: string | null) => {
    if (!memberId) return "someone";
    if (memberId === currentUserId) return "you";
    const member = members.find((m) => m.id === memberId);
    return member ? member.name.trim().split(/\s+/)[0] : "someone";
  };

  const session = years ? yearOf(years, year) : null;
  const before = years ? yearOf(years, year - 1) : null;
  const notes = draft?.year === year ? draft.text : (session?.notes ?? "");

  const finish = async () => {
    try {
      await save.mutateAsync({ year, notes });
      setDraft(null);
      toast({
        title: session ? "Notes saved" : `${year} money session marked done`,
      });
    } catch (e) {
      toast({
        variant: "destructive",
        title: "Not saved",
        description: e instanceof Error ? e.message : "Please try again.",
      });
    }
  };

  const n = dates ? yearNumbers(year, dates) : null;
  const decided = dates ? decisions(year, dates) : [];
  const gaps = dates ? missed(year, dates) : [];
  const goals = moneyGoals(ahead?.goals ?? []);
  const change =
    n?.netWorthFrom && n.netWorthTo
      ? n.netWorthTo.value - n.netWorthFrom.value
      : null;

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Yearly money session"
        subtitle="Once a year, the whole year"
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
          The yearly money session could not be loaded. Check your connection
          and reload.
        </div>
      )}
      <div className="max-w-4xl flex-1 space-y-4 overflow-y-auto p-4 md:p-6">
        {isDemo ? (
          <p className="text-sm text-muted-foreground">
            Sign in to look back at the year&apos;s money with your family.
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
                data-testid="money-year-year"
                className="min-w-0 text-center text-base font-semibold text-foreground"
              >
                Looking back at {year}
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

            {years && (
              <>
                <div data-testid="money-year-status" className="space-y-3">
                  <p className={NOTE_CLASS}>
                    {session
                      ? `Done on ${format(new Date(session.doneAt), "EEE, MMM d")}, by ${nameOf(session.doneBy)}.`
                      : `Not done yet for ${year}. Five steps, top to bottom.`}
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

                <Step n={1} title={`${year} in numbers`}>
                  {!dates || !n ? (
                    <p className={LINE_CLASS}>Loading…</p>
                  ) : (
                    <>
                      <SavedByMonthChart
                        title={yearTitle(year, n)}
                        year={year}
                        months={monthsOf(year, dates)}
                      />
                      <div className={TILES_CLASS}>
                        <Stat
                          label="Money dates done"
                          value={`${n.done} of 12`}
                          testId="money-year-done"
                        />
                        <Stat
                          label="Saved"
                          value={n.saved === null ? "–" : money(n.saved)}
                          note={
                            n.saved === null
                              ? "Not kept yet"
                              : `Over ${n.savedMonths} ${n.savedMonths === 1 ? "month" : "months"}`
                          }
                          tone={
                            n.saved === null
                              ? undefined
                              : n.saved >= 0
                                ? "good"
                                : "bad"
                          }
                          testId="money-year-saved"
                        />
                        <Stat
                          label="Net worth"
                          value={n.netWorthTo ? money(n.netWorthTo.value) : "–"}
                          note={
                            !n.netWorthTo
                              ? "Not kept yet"
                              : change === null
                                ? `At the ${n.netWorthTo.name} money date`
                                : `${signedMoney(change)} from the ${n.netWorthFrom!.name} money date to the ${n.netWorthTo.name} one`
                          }
                          testId="money-year-net-worth"
                        />
                        {n.emergencyMonths !== null && (
                          <Stat
                            label="Emergency fund"
                            value={`${n.emergencyMonths.toFixed(1)} months`}
                            note="At the latest money date"
                            testId="money-year-emergency"
                          />
                        )}
                        {n.businessCash !== null && (
                          <Stat
                            label="Business cash"
                            value={money(n.businessCash)}
                            note="At the latest money date"
                            testId="money-year-business"
                          />
                        )}
                      </div>
                      {n.done > 0 && gaps.length > 0 && (
                        <p
                          data-testid="money-year-missed"
                          className={NOTE_CLASS}
                        >
                          No money date for: {gaps.join(", ")}.
                        </p>
                      )}
                      <p className={NOTE_CLASS}>
                        These are the numbers kept at each monthly money date.
                      </p>
                      <Link to="/money-date" className={LINK_CLASS}>
                        Open the money date
                      </Link>
                    </>
                  )}
                </Step>

                <Step n={2} title="What you decided along the way">
                  {decided.length === 0 ? (
                    <p
                      data-testid="money-year-decisions"
                      className={LINE_CLASS}
                    >
                      {dates
                        ? `No notes were written at the money dates for ${year}.`
                        : "Loading…"}
                    </p>
                  ) : (
                    <ul
                      data-testid="money-year-decisions"
                      className="divide-y divide-border"
                    >
                      {decided.map((d) => (
                        <li key={d.month} className="py-2 first:pt-0 last:pb-0">
                          <p className="text-xs font-semibold text-muted-foreground">
                            {d.name}
                          </p>
                          <p className="whitespace-pre-wrap break-words text-sm text-foreground">
                            {d.notes}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </Step>

                <Step n={3} title="The full picture">
                  <p className={NOTE_CLASS}>
                    Fees, idle cash, debts and anything else worth a talk are in
                    Finance, for any year.
                  </p>
                  <Link to="/finance" className={LINK_CLASS}>
                    Open Finance
                  </Link>
                </Step>

                <Step n={4} title={`Money goals for ${year + 1}`}>
                  {goals.length === 0 ? (
                    <p data-testid="money-year-goals" className={LINE_CLASS}>
                      {ahead
                        ? `No money goals yet for ${year + 1}.`
                        : "Loading…"}
                    </p>
                  ) : (
                    <ul
                      data-testid="money-year-goals"
                      className="divide-y divide-border"
                    >
                      {goals.map((goal) => (
                        <li
                          key={goal.id}
                          className="flex items-baseline justify-between gap-3 py-2 first:pt-0 last:pb-0"
                        >
                          <span className="min-w-0">
                            <span className={`block ${LINE_CLASS}`}>
                              {goal.title}
                            </span>
                            <span className={`block ${NOTE_CLASS}`}>
                              {goal.area}
                            </span>
                          </span>
                          <span className="shrink-0 text-xs text-muted-foreground">
                            {STATUS_LABEL[goal.status]}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                  <Link to={`/goals?year=${year + 1}`} className={LINK_CLASS}>
                    Set money goals for {year + 1}
                  </Link>
                </Step>

                <Step n={5} title="Wrap up">
                  <div className="space-y-1.5">
                    <Label htmlFor="money-year-notes">
                      What you decided (optional)
                    </Label>
                    <Textarea
                      id="money-year-notes"
                      value={notes}
                      maxLength={1000}
                      rows={4}
                      placeholder="e.g. Raise the house fund to 800 a month; review insurance in March"
                      onChange={(e) => setDraft({ year, text: e.target.value })}
                    />
                  </div>
                  <Button
                    className="min-h-11 w-full whitespace-normal sm:w-auto"
                    disabled={save.isPending}
                    onClick={finish}
                  >
                    {session
                      ? "Save notes"
                      : `Mark the ${year} money session done`}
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
