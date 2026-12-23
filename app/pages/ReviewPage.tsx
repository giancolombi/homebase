import { useState } from "react";
import { Link } from "react-router-dom";
import { format } from "date-fns";
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Pencil,
} from "lucide-react";

import { useFamilyStore } from "@/store/familyStore";
import GoalDialog from "@/components/goals/GoalDialog";
import PageHeader from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Toggle } from "@/components/ui/toggle";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useAuth } from "@/contexts/AuthContext";
import { useGoalActions, useGoals } from "@/hooks/use-goals";
import { useToast } from "@/hooks/use-toast";
import {
  byArea,
  quarterLabel,
  quarterMonths,
  quarterOf,
  reviewOf,
  STATUS_LABEL,
  STATUS_ORDER,
  stepQuarter,
} from "@/lib/goals";
import type { Goal, GoalStatus } from "@/types/goal";

const CARD_CLASS = "rounded-lg border border-border bg-card p-4";
const NOTE_CLASS = "break-words text-xs text-muted-foreground";
const ON_CLASS =
  "data-[state=on]:border-primary data-[state=on]:bg-primary/10 data-[state=on]:text-foreground";

export default function ReviewPage() {
  const { toast } = useToast();
  const { user } = useAuth();
  const familyId = useFamilyStore((s) => s.familyId);
  const members = useFamilyStore((s) => s.members);
  const currentUserId = useFamilyStore((s) => s.currentUserId);

  const today = format(new Date(), "yyyy-MM-dd");
  const [quarter, setQuarter] = useState(() => quarterOf(today));
  const key = quarterLabel(quarter);

  const isDemo = !user || user.id === "demo-user";
  const goalsFamilyId = !isDemo ? familyId || null : null;
  const { data, error } = useGoals(goalsFamilyId, quarter.year);
  const { update, saveReview } = useGoalActions(goalsFamilyId);

  const [editing, setEditing] = useState<Goal | null>(null);
  // What is being typed, and for which quarter: stepping to another quarter
  // shows that quarter's own notes.
  const [draft, setDraft] = useState<{ key: string; text: string } | null>(
    null,
  );

  const adults = members
    .filter((m) => m.role === "adult")
    .sort(
      (a, b) => Number(b.id === currentUserId) - Number(a.id === currentUserId),
    );
  const nameOf = (memberId: string | null, shared: string) => {
    if (!memberId) return shared;
    if (memberId === currentUserId) return "You";
    const member = members.find((m) => m.id === memberId);
    return member ? member.name.trim().split(/\s+/)[0] : shared;
  };

  const review = data ? reviewOf(data.reviews, quarter) : null;
  const before = stepQuarter(quarter, -1);
  const last = data ? reviewOf(data.reviews, before) : null;
  const next = stepQuarter(quarter, 1);
  const notes = draft?.key === key ? draft.text : (review?.notes ?? "");

  const notSaved = (e: unknown) =>
    toast({
      variant: "destructive",
      title: "Not saved",
      description: e instanceof Error ? e.message : "Please try again.",
    });

  const change = async (goal: Goal, changes: Partial<Goal>) => {
    const { id, ...rest } = goal;
    try {
      await update.mutateAsync({ id, goal: { ...rest, ...changes } });
    } catch (e) {
      notSaved(e);
    }
  };

  const setReached = (goal: Goal, done: boolean) =>
    change(goal, {
      milestones: goal.milestones.map((step, i) =>
        i === quarter.quarter - 1 ? { ...step, done } : step,
      ),
    });

  const finish = async () => {
    try {
      await saveReview.mutateAsync({ ...quarter, notes });
      setDraft(null);
      toast({ title: review ? "Notes saved" : "Review marked done" });
    } catch (e) {
      notSaved(e);
    }
  };

  const groups = byArea(data?.goals ?? []);

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Quarterly review"
        subtitle="About 90 minutes"
        leading={
          <Button
            asChild
            variant="ghost"
            size="icon"
            className="-ml-2 h-11 w-11"
          >
            <Link to="/goals" aria-label="Back to Goals">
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
          The goals could not be loaded. Check your connection and reload.
        </div>
      )}
      <div className="max-w-4xl flex-1 space-y-4 overflow-y-auto p-4 md:p-6">
        {isDemo ? (
          <p className="text-sm text-muted-foreground">
            Sign in to review goals for your family.
          </p>
        ) : (
          <>
            <div className="flex items-center gap-1">
              <Button
                variant="ghost"
                size="icon"
                className="h-11 w-11 shrink-0"
                aria-label="Previous quarter"
                onClick={() => setQuarter(before)}
              >
                <ChevronLeft className="h-5 w-5 text-muted-foreground" />
              </Button>
              <div data-testid="review-quarter" className="min-w-0 text-center">
                <span className="block text-base font-semibold text-foreground">
                  {key}
                </span>
                <span className="block text-xs text-muted-foreground">
                  {quarterMonths(quarter.quarter)}
                </span>
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="h-11 w-11 shrink-0"
                aria-label="Next quarter"
                onClick={() => setQuarter(next)}
              >
                <ChevronRight className="h-5 w-5 text-muted-foreground" />
              </Button>
            </div>

            {data && (
              <>
                <div data-testid="review-status" className="space-y-3">
                  <p className={NOTE_CLASS}>
                    {review
                      ? `Done on ${format(new Date(review.doneAt), "EEE, MMM d")}, by ${nameOf(review.doneBy, "someone").replace("You", "you")}.`
                      : "Not done yet for this quarter. For each goal: is this quarter's step reached, and is the goal still on track?"}
                  </p>
                  {last?.notes && (
                    <div className={CARD_CLASS}>
                      <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        From last time, {quarterLabel(before)}
                      </h2>
                      <p className="whitespace-pre-wrap break-words pt-1 text-sm text-foreground">
                        {last.notes}
                      </p>
                    </div>
                  )}
                </div>

                {groups.length === 0 && (
                  <div className={CARD_CLASS}>
                    <p className="text-sm text-muted-foreground">
                      No goals for {quarter.year} yet.
                    </p>
                    <Link
                      to={`/goals?year=${quarter.year}`}
                      className="flex min-h-11 items-center text-sm font-medium text-primary underline-offset-4 hover:underline"
                    >
                      Add goals for {quarter.year}
                    </Link>
                  </div>
                )}

                {groups.map((group) => (
                  <section
                    key={group.area}
                    aria-label={group.area}
                    className="space-y-2"
                  >
                    <h2 className="text-base font-semibold text-foreground">
                      {group.area}
                    </h2>
                    {group.goals.map((goal) => {
                      const step = goal.milestones[quarter.quarter - 1];
                      const nextStep =
                        next.year === quarter.year
                          ? goal.milestones[next.quarter - 1]
                          : null;
                      return (
                        <div
                          key={goal.id}
                          role="group"
                          aria-label={goal.title}
                          className={`${CARD_CLASS} space-y-3`}
                        >
                          <div className="flex items-start gap-3">
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <p className="break-words text-sm font-medium text-foreground">
                                {goal.title}
                              </p>
                              <p className={NOTE_CLASS}>
                                Owner: {nameOf(goal.ownerId, "Shared")}
                              </p>
                              {goal.measure && (
                                <p className={NOTE_CLASS}>
                                  How you will know: {goal.measure}
                                </p>
                              )}
                            </div>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-11 w-11 shrink-0"
                              aria-label={`Change ${goal.title}`}
                              onClick={() => setEditing(goal)}
                            >
                              <Pencil className="h-4 w-4 text-muted-foreground" />
                            </Button>
                          </div>

                          <div className="space-y-1.5">
                            <p className="text-xs font-semibold text-muted-foreground">
                              This quarter
                            </p>
                            {step.text ? (
                              <div className="flex items-start justify-between gap-3">
                                <p className="min-w-0 break-words pt-2.5 text-sm text-foreground">
                                  {step.text}
                                </p>
                                <Toggle
                                  variant="outline"
                                  pressed={step.done}
                                  disabled={update.isPending}
                                  onPressedChange={(on) => setReached(goal, on)}
                                  className={`min-h-11 shrink-0 ${ON_CLASS}`}
                                >
                                  {step.done && (
                                    <Check
                                      aria-hidden
                                      className="mr-1 h-4 w-4 shrink-0"
                                    />
                                  )}
                                  Reached
                                </Toggle>
                              </div>
                            ) : (
                              <p className="text-sm text-muted-foreground">
                                No step written for this quarter.
                              </p>
                            )}
                          </div>

                          <div className="space-y-1.5">
                            <p className="text-xs font-semibold text-muted-foreground">
                              Status
                            </p>
                            <ToggleGroup
                              type="single"
                              variant="outline"
                              value={goal.status}
                              aria-label={`Status of ${goal.title}`}
                              disabled={update.isPending}
                              onValueChange={(value) =>
                                value &&
                                change(goal, { status: value as GoalStatus })
                              }
                              className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:justify-start"
                            >
                              {STATUS_ORDER.map((value) => (
                                <ToggleGroupItem
                                  key={value}
                                  value={value}
                                  className={`min-h-11 ${ON_CLASS}`}
                                >
                                  {goal.status === value && (
                                    <Check
                                      aria-hidden
                                      className="mr-1 h-4 w-4 shrink-0"
                                    />
                                  )}
                                  {STATUS_LABEL[value]}
                                </ToggleGroupItem>
                              ))}
                            </ToggleGroup>
                          </div>

                          {nextStep && (
                            <div className="space-y-0.5">
                              <p className="text-xs font-semibold text-muted-foreground">
                                Next quarter
                              </p>
                              <p className="break-words text-sm text-foreground">
                                {nextStep.text || "No step written yet."}
                              </p>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </section>
                ))}

                {quarter.quarter === 4 && (
                  <Link
                    to={`/goals?year=${next.year}`}
                    data-testid="review-next-year"
                    className="flex min-h-11 items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-3 hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="min-w-0 break-words text-sm font-semibold text-foreground">
                      Plan {next.year}
                    </span>
                    <span className="shrink-0 text-xs font-medium text-primary">
                      Set goals
                    </span>
                  </Link>
                )}

                <section aria-label="Wrap up" className="space-y-2">
                  <h2 className="text-base font-semibold text-foreground">
                    Wrap up
                  </h2>
                  <div className={`${CARD_CLASS} space-y-3`}>
                    <div className="space-y-1.5">
                      <Label htmlFor="review-notes">
                        What you decided, and what to pick up next quarter
                        (optional)
                      </Label>
                      <Textarea
                        id="review-notes"
                        value={notes}
                        maxLength={1000}
                        rows={4}
                        placeholder="e.g. Move the savings step to spring"
                        onChange={(e) =>
                          setDraft({ key, text: e.target.value })
                        }
                      />
                    </div>
                    <Button
                      className="min-h-11 w-full sm:w-auto"
                      disabled={saveReview.isPending}
                      onClick={finish}
                    >
                      {review ? "Save notes" : "Mark this review done"}
                    </Button>
                  </div>
                </section>
              </>
            )}
          </>
        )}
      </div>

      <GoalDialog
        open={!!editing}
        onOpenChange={(isOpen) => !isOpen && setEditing(null)}
        familyId={goalsFamilyId}
        adults={adults}
        readerId={currentUserId}
        year={quarter.year}
        goal={editing}
      />
    </div>
  );
}
