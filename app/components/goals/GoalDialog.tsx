import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useGoalActions } from "@/hooks/use-goals";
import { useToast } from "@/hooks/use-toast";
import {
  emptyMilestones,
  GOAL_AREAS,
  quarterMonths,
  STATUS_LABEL,
  STATUS_ORDER,
} from "@/lib/goals";
import type { FamilyMember } from "@/types/family";
import type { Goal, GoalStatus } from "@/types/goal";

/** The owner picker's value for "shared": an empty value is not allowed. */
const SHARED = "shared";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  familyId: string | null;
  adults: FamilyMember[];
  readerId: string | null;
  /** The year a new goal is for. */
  year: number;
  /** The goal being changed. Left out to add a new one. */
  goal?: Goal | null;
  /** The area a new goal starts in. */
  startArea?: string;
  /** Asked for from here; the page confirms before anything is removed. */
  onDelete?: (goal: Goal) => void;
}

/** Add or change a goal: its area, owner, measure, steps and status. */
export default function GoalDialog({
  open,
  onOpenChange,
  familyId,
  adults,
  readerId,
  year,
  goal,
  startArea,
  onDelete,
}: Props) {
  const { toast } = useToast();
  const { add, update } = useGoalActions(familyId);

  const [area, setArea] = useState("");
  const [title, setTitle] = useState("");
  const [ownerId, setOwnerId] = useState(SHARED);
  const [measure, setMeasure] = useState("");
  const [steps, setSteps] = useState(emptyMilestones);
  const [status, setStatus] = useState<GoalStatus>("on_track");

  // Start from the goal, or clean, each time it opens.
  useEffect(() => {
    if (!open) return;
    setArea(goal?.area ?? startArea ?? "");
    setTitle(goal?.title ?? "");
    setOwnerId(goal?.ownerId ?? SHARED);
    setMeasure(goal?.measure ?? "");
    setSteps(goal?.milestones ?? emptyMilestones());
    setStatus(goal?.status ?? "on_track");
    // Only when it opens: typing must not be reset by a background refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const labelOf = (member: FamilyMember) =>
    member.id === readerId ? "You" : member.name.trim().split(/\s+/)[0];

  const changeStep = (index: number, text: string) =>
    setSteps((current) =>
      current.map((step, i) => (i === index ? { ...step, text } : step)),
    );

  const isSaving = add.isPending || update.isPending;

  const handleSave = async () => {
    const draft = {
      year: goal?.year ?? year,
      area,
      title: title.trim(),
      ownerId: ownerId === SHARED ? null : ownerId,
      measure: measure.trim(),
      status,
      milestones: steps.map((step) => ({
        text: step.text.trim(),
        done: step.done,
      })),
    };
    try {
      if (goal) await update.mutateAsync({ id: goal.id, goal: draft });
      else await add.mutateAsync(draft);
      onOpenChange(false);
    } catch (error) {
      toast({
        variant: "destructive",
        title: "Not saved",
        description:
          error instanceof Error ? error.message : "Please try again.",
      });
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="mx-auto max-h-[90dvh] max-w-sm overflow-y-auto p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle>
            {goal ? "Change this goal" : `Add a goal for ${year}`}
          </DialogTitle>
          <DialogDescription>
            One goal, how you will know, and a step for each quarter.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="goal-area">Area</Label>
            <Select value={area} onValueChange={setArea}>
              <SelectTrigger id="goal-area">
                <SelectValue placeholder="Choose an area" />
              </SelectTrigger>
              <SelectContent>
                {GOAL_AREAS.map((name) => (
                  <SelectItem key={name} value={name}>
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="goal-title">Goal</Label>
            <Input
              id="goal-title"
              value={title}
              maxLength={100}
              placeholder="Save six months of costs"
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="goal-owner">Owner</Label>
            <Select value={ownerId} onValueChange={setOwnerId}>
              <SelectTrigger id="goal-owner">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={SHARED}>Shared</SelectItem>
                {adults.map((m) => (
                  <SelectItem key={m.id} value={m.id}>
                    {labelOf(m)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="goal-measure">How you will know</Label>
            <Input
              id="goal-measure"
              value={measure}
              maxLength={200}
              placeholder="Six months of costs in savings"
              onChange={(e) => setMeasure(e.target.value)}
            />
          </div>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-foreground">
              A step for each quarter (optional)
            </legend>
            {steps.map((step, i) => (
              <div key={i} className="space-y-1">
                <Label
                  htmlFor={`goal-step-${i + 1}`}
                  className="text-xs text-muted-foreground"
                >
                  {quarterMonths(i + 1)}
                </Label>
                <Input
                  id={`goal-step-${i + 1}`}
                  value={step.text}
                  maxLength={120}
                  onChange={(e) => changeStep(i, e.target.value)}
                />
              </div>
            ))}
          </fieldset>
          {goal && (
            <div className="space-y-1.5">
              <Label htmlFor="goal-status">Status</Label>
              <Select
                value={status}
                onValueChange={(value) => setStatus(value as GoalStatus)}
              >
                <SelectTrigger id="goal-status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STATUS_ORDER.map((value) => (
                    <SelectItem key={value} value={value}>
                      {STATUS_LABEL[value]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="flex items-center justify-between gap-2">
            {goal && onDelete ? (
              <Button
                type="button"
                variant="ghost"
                className="min-h-11 text-destructive hover:text-destructive"
                onClick={() => onDelete(goal)}
              >
                Delete
              </Button>
            ) : (
              <span />
            )}
            <Button
              className="min-h-11"
              disabled={!area || !title.trim() || isSaving}
              onClick={handleSave}
            >
              {goal ? "Save goal" : "Add goal"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
