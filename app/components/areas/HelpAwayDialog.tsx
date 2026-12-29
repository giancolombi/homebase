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
import { useAreaActions } from "@/hooks/use-areas";
import { useToast } from "@/hooks/use-toast";
import type { Area } from "@/types/area";

interface Props {
  /** The area whose help is away. null: closed. */
  area: Area | null;
  onOpenChange: (open: boolean) => void;
  familyId: string | null;
  /** YYYY-MM-DD */
  today: string;
}

/**
 * The days an area's usual help is away: a first day and a last day, and
 * nothing else. Cover itself is planned on the area.
 */
export default function HelpAwayDialog({
  area,
  onOpenChange,
  familyId,
  today,
}: Props) {
  const { toast } = useToast();
  const { addAway } = useAreaActions(familyId);

  const [startsOn, setStartsOn] = useState(today);
  const [endsOn, setEndsOn] = useState(today);

  // Start clean each time it opens.
  useEffect(() => {
    if (!area) return;
    setStartsOn(today);
    setEndsOn(today);
    // Only when it opens: typing must not be reset by a background refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [area?.id]);

  const changeStart = (value: string) => {
    setStartsOn(value);
    // Time away that starts after it ends is never meant.
    if (value > endsOn) setEndsOn(value);
  };

  const isComplete = !!(startsOn && endsOn);
  const endsAfterStart = endsOn >= startsOn;

  const handleSave = async () => {
    if (!area) return;
    try {
      await addAway.mutateAsync({ areaId: area.id, startsOn, endsOn });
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
    <Dialog open={!!area} onOpenChange={onOpenChange}>
      <DialogContent className="mx-auto max-w-sm p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle>When is the help away?</DialogTitle>
          <DialogDescription className="break-words">
            {area && `${area.name}: ${area.helper}`}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2">
            <div className="min-w-0 space-y-1.5">
              <Label htmlFor="help-away-first">First day away</Label>
              <Input
                id="help-away-first"
                type="date"
                className="min-w-0 px-2"
                value={startsOn}
                onChange={(e) => changeStart(e.target.value)}
              />
            </div>
            <div className="min-w-0 space-y-1.5">
              <Label htmlFor="help-away-last">Last day away</Label>
              <Input
                id="help-away-last"
                type="date"
                className="min-w-0 px-2"
                value={endsOn}
                min={startsOn}
                onChange={(e) => setEndsOn(e.target.value)}
              />
            </div>
          </div>
          {isComplete && !endsAfterStart && (
            <p role="alert" className="text-xs text-destructive">
              The last day away cannot be before the first.
            </p>
          )}
          <Button
            className="min-h-11 w-full"
            disabled={!isComplete || !endsAfterStart || addAway.isPending}
            onClick={handleSave}
          >
            Save time away
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
