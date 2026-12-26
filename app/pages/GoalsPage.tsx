import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { format } from "date-fns";
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Plus,
} from "lucide-react";

import { useFamilyStore } from "@/store/familyStore";
import GoalDialog from "@/components/goals/GoalDialog";
import GoalStatus from "@/components/goals/GoalStatus";
import PageHeader from "@/components/layout/PageHeader";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useGoalActions, useGoals } from "@/hooks/use-goals";
import { useToast } from "@/hooks/use-toast";
import { areasWithout, byArea, quarterMonths } from "@/lib/goals";
import { cn } from "@/lib/utils";
import type { Goal } from "@/types/goal";

const CARD_CLASS = "rounded-lg border border-border bg-card p-4";
const HEADING_CLASS = "text-base font-semibold text-foreground";
const NOTE_CLASS = "break-words text-xs text-muted-foreground";

export default function GoalsPage() {
  const { toast } = useToast();
  const { user } = useAuth();
  const familyId = useFamilyStore((s) => s.familyId);
  const members = useFamilyStore((s) => s.members);
  const currentUserId = useFamilyStore((s) => s.currentUserId);

  // A link can open a given year, for example next year from the review.
  const [params] = useSearchParams();
  const asked = Number(params.get("year"));
  const thisYear = Number(format(new Date(), "yyyy"));
  const [year, setYear] = useState(
    Number.isInteger(asked) && asked >= 2000 && asked <= 2100
      ? asked
      : thisYear,
  );

  // Goals live on the server so both adults see and change the same list.
  const isDemo = !user || user.id === "demo-user";
  const goalsFamilyId = !isDemo ? familyId || null : null;
  const { data, error } = useGoals(goalsFamilyId, year);
  const actions = useGoalActions(goalsFamilyId);

  // null: closed. Otherwise the area a new goal starts in ("" for none).
  const [adding, setAdding] = useState<string | null>(null);
  const [editing, setEditing] = useState<Goal | null>(null);
  const [removing, setRemoving] = useState<Goal | null>(null);

  const adults = members
    .filter((m) => m.role === "adult")
    .sort(
      (a, b) => Number(b.id === currentUserId) - Number(a.id === currentUserId),
    );
  const ownerOf = (goal: Goal) => {
    if (!goal.ownerId) return "Shared";
    if (goal.ownerId === currentUserId) return "You";
    const member = members.find((m) => m.id === goal.ownerId);
    return member ? member.name.trim().split(/\s+/)[0] : "Shared";
  };

  const goals = data?.goals ?? [];
  const groups = byArea(goals);
  const open = areasWithout(goals);

  const closeDialog = (isOpen: boolean) => {
    if (isOpen) return;
    setAdding(null);
    setEditing(null);
  };

  const askToDelete = (goal: Goal) => {
    setEditing(null);
    setRemoving(goal);
  };

  const remove = async () => {
    if (!removing) return;
    try {
      await actions.remove.mutateAsync(removing.id);
    } catch (e) {
      toast({
        variant: "destructive",
        title: "Not deleted",
        description: e instanceof Error ? e.message : "Please try again.",
      });
    }
    setRemoving(null);
  };

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Goals"
        subtitle="Carried through the year"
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
          The goals could not be loaded. Check your connection and reload.
        </div>
      )}
      <div className="max-w-4xl flex-1 space-y-4 overflow-y-auto p-4 md:p-6">
        {isDemo ? (
          <p className="text-sm text-muted-foreground">
            Sign in to keep goals for your family.
          </p>
        ) : (
          <>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center">
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-11 w-11"
                  aria-label="Previous year"
                  onClick={() => setYear(year - 1)}
                >
                  <ChevronLeft className="h-5 w-5 text-muted-foreground" />
                </Button>
                <span
                  data-testid="goals-year"
                  className="min-w-12 text-center text-base font-semibold text-foreground"
                >
                  {year}
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-11 w-11"
                  aria-label="Next year"
                  onClick={() => setYear(year + 1)}
                >
                  <ChevronRight className="h-5 w-5 text-muted-foreground" />
                </Button>
              </div>
              <Button
                size="sm"
                onClick={() => setAdding("")}
                className="min-h-11 shrink-0"
              >
                <Plus className="h-4 w-4" aria-hidden />
                Add a goal
              </Button>
            </div>

            <Link
              to="/review"
              data-testid="goals-review"
              className="flex min-h-11 items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-3 hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-foreground">
                  Quarterly review
                </span>
                <span className="block break-words text-xs text-muted-foreground">
                  About 90 minutes, once a quarter
                </span>
              </span>
              <span className="shrink-0 text-xs font-medium text-primary">
                Open
              </span>
            </Link>

            <Link
              to="/year"
              data-testid="goals-year-plan"
              className="flex min-h-11 items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-3 hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-foreground">
                  Yearly planning
                </span>
                <span className="block break-words text-xs text-muted-foreground">
                  Once a year, in late December
                </span>
              </span>
              <span className="shrink-0 text-xs font-medium text-primary">
                Open
              </span>
            </Link>

            {data && goals.length === 0 && (
              <p className="text-sm text-muted-foreground">
                No goals for {year} yet.
              </p>
            )}

            {groups.map((group) => (
              <section
                key={group.area}
                aria-label={group.area}
                className={CARD_CLASS}
              >
                <h2 className={HEADING_CLASS}>{group.area}</h2>
                <ul className="mt-1 divide-y divide-border">
                  {group.goals.map((goal) => {
                    const steps = goal.milestones
                      .map((step, i) => ({ ...step, quarter: i + 1 }))
                      .filter((step) => step.text);
                    return (
                      <li key={goal.id} className="space-y-2 py-3">
                        <div className="flex items-start gap-3">
                          <div className="min-w-0 flex-1 space-y-1">
                            <p
                              className={cn(
                                "break-words text-sm font-medium text-foreground",
                                goal.status === "dropped" &&
                                  "text-muted-foreground",
                              )}
                            >
                              {goal.title}
                            </p>
                            <GoalStatus status={goal.status} />
                            <p className={NOTE_CLASS}>Owner: {ownerOf(goal)}</p>
                            <p className={NOTE_CLASS}>
                              {goal.measure
                                ? `How you will know: ${goal.measure}`
                                : "No measure written yet"}
                            </p>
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
                        {steps.length === 0 ? (
                          <p className={NOTE_CLASS}>No steps written yet</p>
                        ) : (
                          <ul className="space-y-1">
                            {steps.map((step) => (
                              <li
                                key={step.quarter}
                                className="flex items-start gap-2 text-xs text-foreground"
                              >
                                <span className="w-20 shrink-0 text-muted-foreground">
                                  {quarterMonths(step.quarter)}
                                </span>
                                <span className="min-w-0 break-words">
                                  {step.text}{" "}
                                  {step.done && (
                                    <span className="whitespace-nowrap text-muted-foreground">
                                      <Check
                                        aria-hidden
                                        className="inline h-3.5 w-3.5 text-primary"
                                      />{" "}
                                      reached
                                    </span>
                                  )}
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}

            {data && open.length > 0 && (
              <section aria-label="Areas with no goal" className={CARD_CLASS}>
                <h2 className={HEADING_CLASS}>
                  {goals.length === 0
                    ? "Start with an area"
                    : "Areas with no goal yet"}
                </h2>
                <p className="pt-1 text-sm text-muted-foreground">
                  Tap one to add a goal there. Not every area needs one.
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {open.map((area) => (
                    <Button
                      key={area}
                      variant="outline"
                      size="sm"
                      className="min-h-11"
                      onClick={() => setAdding(area)}
                    >
                      {area}
                    </Button>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </div>

      <GoalDialog
        open={adding !== null || !!editing}
        onOpenChange={closeDialog}
        familyId={goalsFamilyId}
        adults={adults}
        readerId={currentUserId}
        year={year}
        goal={editing}
        startArea={adding ?? ""}
        onDelete={askToDelete}
      />

      <AlertDialog
        open={!!removing}
        onOpenChange={(isOpen) => !isOpen && setRemoving(null)}
      >
        <AlertDialogContent className="max-w-sm">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this goal?</AlertDialogTitle>
            <AlertDialogDescription className="break-words">
              {removing &&
                `${removing.title} and its steps will be deleted for everyone in the family. To keep it on the list, set its status to Let go instead.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              className={buttonVariants({ variant: "destructive" })}
              onClick={remove}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
