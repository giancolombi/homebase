import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { format } from "date-fns";
import { ArrowLeft, Info, MessageCircleWarning } from "lucide-react";

import { useFamilyStore } from "@/store/familyStore";
import { EmptyNote, Stat } from "@/components/finance/planning/shared";
import PageHeader from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/contexts/AuthContext";
import { useMoneyDateActions, useMoneyDates } from "@/hooks/use-money-dates";
import { usePlanInput } from "@/hooks/use-plan-input";
import { useToast } from "@/hooks/use-toast";
import { money, percent, signedMoney } from "@/lib/labels";
import {
  headline,
  lastFullMonth,
  monthName,
  overBudget,
  sinceLast,
  thisAndLast,
} from "@/lib/moneyDate";
import { STATUS_LABELS } from "@/lib/planning/goals";
import { buildDashboard } from "@/lib/planning/model";

const CARD_CLASS = "rounded-lg border border-border bg-card p-4";
const NOTE_CLASS = "break-words text-xs text-muted-foreground";
const LINE_CLASS = "flex items-baseline justify-between gap-3 py-2 text-sm";
// Number tiles: one column on the narrowest phones so a long amount never
// spills, two on most phones, three from a tablet up.
const TILES_CLASS =
  "grid grid-cols-1 gap-3 min-[360px]:grid-cols-2 sm:grid-cols-3";
const WIDE_TILE_CLASS = "min-[360px]:col-span-2 sm:col-span-1";
/** How many big costs to list: the money date is about the next few. */
const COMING_UP = 5;

interface StepProps {
  number: number;
  title: string;
  note?: string;
  children: ReactNode;
}

/** One numbered step of the agenda. The order never changes. */
function Step({ number, title, note, children }: StepProps) {
  return (
    <section
      aria-labelledby={`money-step-${number}`}
      data-testid={`money-step-${number}`}
      className="space-y-2"
    >
      <div>
        <h2
          id={`money-step-${number}`}
          className="text-base font-semibold text-foreground"
        >
          {number}. {title}
        </h2>
        {note && <p className={NOTE_CLASS}>{note}</p>}
      </div>
      {children}
    </section>
  );
}

export default function MoneyDatePage() {
  const { toast } = useToast();
  const { user } = useAuth();
  const familyId = useFamilyStore((s) => s.familyId);
  const members = useFamilyStore((s) => s.members);
  const currentUserId = useFamilyStore((s) => s.currentUserId);

  const isDemo = !user || user.id === "demo-user";
  const datesFamilyId = !isDemo ? familyId || null : null;

  // The same inputs and the same sums as the money dashboard's monthly view.
  const input = usePlanInput();
  const d = useMemo(
    () => buildDashboard({ ...input, mode: "monthly" }),
    [input],
  );
  const month = lastFullMonth(format(input.today, "yyyy-MM-dd"));
  const label = monthName(month);

  const { data: dates, error } = useMoneyDates(datesFamilyId);
  const { save } = useMoneyDateActions(datesFamilyId);
  const { thisMonth, last } = thisAndLast(dates ?? [], month);

  const [draft, setDraft] = useState<string | null>(null);
  const notes = draft ?? thisMonth?.notes ?? "";

  const whoDid = (memberId: string | null) => {
    if (!memberId) return "someone";
    if (memberId === currentUserId) return "you";
    const member = members.find((m) => m.id === memberId);
    return member ? member.name.trim().split(/\s+/)[0] : "someone";
  };

  const finish = async () => {
    try {
      await save.mutateAsync({ month, notes, numbers: headline(d) });
      setDraft(null);
      toast({ title: thisMonth ? "Notes saved" : "Money date marked done" });
    } catch (e) {
      toast({
        variant: "destructive",
        title: "Not saved",
        description: e instanceof Error ? e.message : "Please try again.",
      });
    }
  };

  const over = overBudget(d.budget.rows);
  const worthChange = sinceLast(d.netWorth.netWorth, last?.numbers.netWorth);
  const comingUp = d.upcoming.slice(0, COMING_UP);

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Money date"
        subtitle="About 45 minutes"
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
      >
        <Button asChild variant="outline" size="sm" className="min-h-11">
          <Link to="/finance">Finance</Link>
        </Button>
      </PageHeader>
      {error && (
        <div
          role="alert"
          className="border-b border-destructive/20 bg-destructive/10 px-4 py-2 text-xs text-destructive"
        >
          The money date could not be loaded. Check your connection and reload.
        </div>
      )}
      <div className="max-w-4xl flex-1 space-y-6 overflow-y-auto p-4 md:p-6">
        {isDemo ? (
          <p className="text-sm text-muted-foreground">
            Sign in to keep a money date for your family.
          </p>
        ) : (
          dates && (
            <>
              <div data-testid="money-date-status" className="space-y-3">
                <p className={NOTE_CLASS}>
                  {thisMonth
                    ? `Looking at ${label}. Done on ${format(new Date(thisMonth.doneAt), "EEE, MMM d")}, by ${whoDid(thisMonth.doneBy)}.`
                    : `Looking at ${label}. Not done yet. Everything below is filled in from Finance.`}
                </p>
                {last?.notes && (
                  <div className={CARD_CLASS}>
                    <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      From last time, {monthName(last.month)}
                    </h2>
                    <p className="whitespace-pre-wrap break-words pt-1 text-sm text-foreground">
                      {last.notes}
                    </p>
                  </div>
                )}
              </div>

              <Step number={1} title="Last month" note={label}>
                {d.period.transactionCount === 0 ? (
                  <EmptyNote>
                    No transactions for {label}. Connect or refresh your
                    accounts in Finance.
                  </EmptyNote>
                ) : (
                  <>
                    <div className={TILES_CLASS}>
                      <Stat
                        label="Take-home pay"
                        value={money(d.period.income)}
                        testId="money-date-income"
                      />
                      <Stat
                        label="Spending"
                        value={money(d.period.spending)}
                        testId="money-date-spending"
                      />
                      <div className={WIDE_TILE_CLASS}>
                        <Stat
                          label="Saved"
                          value={money(d.period.saved)}
                          tone={d.period.saved >= 0 ? "default" : "bad"}
                          note={
                            d.period.savingsRate === null
                              ? undefined
                              : `${percent(d.period.savingsRate)} of take-home pay`
                          }
                          testId="money-date-saved"
                        />
                      </div>
                    </div>
                    {d.budget.hasBudget && (
                      <p
                        data-testid="money-date-budget"
                        className="break-words text-sm text-foreground"
                      >
                        {over.length === 0
                          ? "Within budget in every category."
                          : `Over budget: ${over
                              .map((o) => `${o.label} by ${money(o.over)}`)
                              .join(", ")}.`}
                      </p>
                    )}
                  </>
                )}
              </Step>

              <Step number={2} title="Where things stand" note="Today">
                <div className={TILES_CLASS}>
                  <div className={WIDE_TILE_CLASS}>
                    <Stat
                      label="Net worth"
                      value={money(d.netWorth.netWorth)}
                      note={
                        worthChange !== null && last
                          ? `${signedMoney(worthChange)} since the money date for ${monthName(last.month)}`
                          : d.netWorthChange !== null
                            ? `${signedMoney(d.netWorthChange)} in ${label}`
                            : undefined
                      }
                      testId="money-date-net-worth"
                    />
                  </div>
                  <Stat
                    label="Emergency fund"
                    value={
                      d.emergency.monthsCovered === null
                        ? money(d.emergency.quickCash)
                        : `${d.emergency.monthsCovered.toFixed(1)} months`
                    }
                    note={
                      d.emergency.monthsCovered === null
                        ? "Within quick reach"
                        : `${money(d.emergency.quickCash)} within quick reach`
                    }
                    testId="money-date-emergency"
                  />
                  <Stat
                    label="Debt"
                    value={money(d.netWorth.debts)}
                    testId="money-date-debt"
                  />
                </div>
              </Step>

              <Step number={3} title="Coming up" note="Big costs ahead">
                <div className={CARD_CLASS}>
                  {comingUp.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      No big costs planned or expected.
                    </p>
                  ) : (
                    <ul className="divide-y divide-border">
                      {comingUp.map((cost, i) => (
                        <li
                          key={`${cost.month}-${cost.label}-${i}`}
                          className={LINE_CLASS}
                        >
                          <span className="min-w-0 break-words text-foreground">
                            {cost.label}
                            <span className="block text-xs text-muted-foreground">
                              {cost.monthLabel}
                            </span>
                          </span>
                          <span className="shrink-0 tabular-nums text-foreground">
                            {money(cost.amount)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </Step>

              <Step number={4} title="Savings goals">
                <div className={CARD_CLASS}>
                  {d.activeGoals.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      No savings goals yet. Add one in Finance.
                    </p>
                  ) : (
                    <>
                      <ul className="space-y-3">
                        {d.activeGoals.map((g) => (
                          <li key={g.id} className="space-y-1">
                            <div className="flex items-baseline justify-between gap-3 text-sm">
                              <span className="min-w-0 break-words font-medium text-foreground">
                                {g.goal.name}
                              </span>
                              <span className="shrink-0 text-xs text-muted-foreground">
                                {STATUS_LABELS[g.status]}
                              </span>
                            </div>
                            <Progress
                              value={Math.round(g.progress * 100)}
                              aria-label={`${g.goal.name}: ${percent(g.progress)} of the way`}
                              className="h-2"
                            />
                            <p className={`${NOTE_CLASS} tabular-nums`}>
                              {money(g.amountNow)} of{" "}
                              {money(g.goal.targetAmount)}
                            </p>
                          </li>
                        ))}
                      </ul>
                      {d.funding.totalNeeded > 0 && (
                        <p
                          data-testid="money-date-funding"
                          className="break-words pt-3 text-sm text-foreground"
                        >
                          {d.funding.fits
                            ? `These goals need ${money(d.funding.totalNeeded)} a month. The monthly leftover covers it.`
                            : `These goals need ${money(d.funding.totalNeeded)} a month. The monthly leftover is short by ${money(d.funding.shortfall)}.`}
                        </p>
                      )}
                    </>
                  )}
                </div>
              </Step>

              <Step number={5} title="Worth a talk">
                <div className={CARD_CLASS}>
                  {d.flags.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      Nothing flagged this month.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {d.flags.map((flag) => (
                        <li key={flag.id} className="flex items-start gap-2">
                          {flag.level === "talk" ? (
                            <MessageCircleWarning
                              aria-hidden
                              className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
                            />
                          ) : (
                            <Info
                              aria-hidden
                              className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
                            />
                          )}
                          <span className="min-w-0 break-words text-sm text-foreground">
                            {flag.title}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </Step>

              <Step
                number={6}
                title="Family business, kept separate"
                note="Not counted in the household numbers above"
              >
                {d.business ? (
                  <div className={TILES_CLASS}>
                    <Stat
                      label={`Profit, ${label}`}
                      value={money(d.business.profit)}
                      tone={d.business.profit >= 0 ? "default" : "bad"}
                      testId="money-date-business-profit"
                    />
                    <Stat
                      label="Paid to the household"
                      value={money(d.business.paidToHousehold)}
                      testId="money-date-business-paid"
                    />
                    <div className={WIDE_TILE_CLASS}>
                      <Stat
                        label="Business cash on hand"
                        value={money(d.business.cashOnHand)}
                        testId="money-date-business-cash"
                      />
                    </div>
                  </div>
                ) : (
                  <EmptyNote>
                    No account is marked as family business. Mark one in Finance
                    to see it here.
                  </EmptyNote>
                )}
              </Step>

              <Step number={7} title="Wrap up">
                <div className={`${CARD_CLASS} space-y-3`}>
                  <div className="space-y-1.5">
                    <Label htmlFor="money-date-notes">
                      What you decided (optional)
                    </Label>
                    <Textarea
                      id="money-date-notes"
                      value={notes}
                      maxLength={1000}
                      rows={4}
                      placeholder="e.g. Move 500 a month to the house fund"
                      onChange={(e) => setDraft(e.target.value)}
                    />
                  </div>
                  <Button
                    className="min-h-11 w-full sm:w-auto"
                    disabled={save.isPending}
                    onClick={finish}
                  >
                    {thisMonth ? "Save notes" : "Mark this money date done"}
                  </Button>
                </div>
              </Step>

              <Link
                to="/money-year"
                data-testid="money-date-year"
                className="flex min-h-11 items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-3 hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-foreground">
                    Yearly money session
                  </span>
                  <span className="block break-words text-xs text-muted-foreground">
                    Once a year, the whole year at a glance
                  </span>
                </span>
                <span className="shrink-0 text-xs font-medium text-primary">
                  Open
                </span>
              </Link>
            </>
          )
        )}
      </div>
    </div>
  );
}
