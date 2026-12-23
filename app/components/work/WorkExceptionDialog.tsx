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
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useWorkScheduleActions } from "@/hooks/use-work-schedule";
import { useToast } from "@/hooks/use-toast";
import { KIND_LABELS, KINDS } from "@/lib/workSchedule";
import type { FamilyMember } from "@/types/family";
import type { WorkExceptionKind } from "@/types/work";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  familyId: string | null;
  adults: FamilyMember[];
  /** Who the change is for when the dialog opens. */
  defaultMemberId?: string | null;
  /** YYYY-MM-DD */
  today: string;
}

/**
 * Quick-add for a one-off change to someone's work: who, a type, a start
 * and an end. Nothing else is asked for or kept.
 */
export default function WorkExceptionDialog({
  open,
  onOpenChange,
  familyId,
  adults,
  defaultMemberId,
  today,
}: Props) {
  const { toast } = useToast();
  const { addException } = useWorkScheduleActions(familyId);

  const [memberId, setMemberId] = useState("");
  const [kind, setKind] = useState<WorkExceptionKind>("busy");
  const [startDate, setStartDate] = useState(today);
  const [startTime, setStartTime] = useState("09:00");
  const [endDate, setEndDate] = useState(today);
  const [endTime, setEndTime] = useState("17:00");

  // Start clean each time it opens.
  useEffect(() => {
    if (!open) return;
    const reader = adults.find((m) => m.id === defaultMemberId);
    setMemberId((reader ?? adults[0])?.id ?? "");
    setKind("busy");
    setStartDate(today);
    setStartTime("09:00");
    setEndDate(today);
    setEndTime("17:00");
    // Only when it opens: typing must not be reset by a background refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const changeStartDate = (value: string) => {
    setStartDate(value);
    // A change that starts later than it ends is never meant.
    if (value > endDate) setEndDate(value);
  };

  const isComplete = !!(
    memberId &&
    startDate &&
    startTime &&
    endDate &&
    endTime
  );
  const endsAfterStart = `${endDate}T${endTime}` > `${startDate}T${startTime}`;

  const handleSave = async () => {
    try {
      await addException.mutateAsync({
        memberId,
        kind,
        startDate,
        startTime,
        endDate,
        endTime,
      });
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
      <DialogContent className="mx-auto max-w-sm p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle>Add a work change</DialogTitle>
          <DialogDescription>
            Only the type and the times are kept. No meeting details.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="work-change-who">Who</Label>
            <Select value={memberId} onValueChange={setMemberId}>
              <SelectTrigger id="work-change-who">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {adults.map((m) => (
                  <SelectItem key={m.id} value={m.id}>
                    {m.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label id="work-change-type">Type</Label>
            <ToggleGroup
              type="single"
              variant="outline"
              value={kind}
              onValueChange={(value) =>
                value && setKind(value as WorkExceptionKind)
              }
              aria-labelledby="work-change-type"
              className="grid grid-cols-2 gap-2"
            >
              {KINDS.map((k) => (
                <ToggleGroupItem key={k} value={k} className="min-h-11">
                  {KIND_LABELS[k]}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
          <div className="space-y-1.5">
            <Label>Starts</Label>
            <div className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
              <Input
                type="date"
                aria-label="Start day"
                className="min-w-0 px-2"
                value={startDate}
                onChange={(e) => changeStartDate(e.target.value)}
              />
              <Input
                type="time"
                aria-label="Start time"
                className="min-w-0 px-2"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Ends</Label>
            <div className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
              <Input
                type="date"
                aria-label="End day"
                className="min-w-0 px-2"
                value={endDate}
                min={startDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
              <Input
                type="time"
                aria-label="End time"
                className="min-w-0 px-2"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
              />
            </div>
            {isComplete && !endsAfterStart && (
              <p role="alert" className="text-xs text-destructive">
                The end must be after the start.
              </p>
            )}
          </div>
          <Button
            onClick={handleSave}
            className="w-full"
            disabled={!isComplete || !endsAfterStart || addException.isPending}
          >
            Add change
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
