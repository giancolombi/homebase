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
import { Textarea } from "@/components/ui/textarea";
import { useAreaActions } from "@/hooks/use-areas";
import { useToast } from "@/hooks/use-toast";
import type { Area } from "@/types/area";
import type { FamilyMember } from "@/types/family";

/** The pickers' value for "nobody": an empty value is not allowed there. */
const NOBODY = "nobody";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  familyId: string | null;
  adults: FamilyMember[];
  readerId: string | null;
  /** The area being changed. Left out to add a new one. */
  area?: Area | null;
  /** A name to start a new area from. */
  startName?: string;
  /** Asked for from here; the page confirms before anything is removed. */
  onDelete?: (area: Area) => void;
}

/** Add or change an area: its owner, its standard, its help and its cover. */
export default function AreaDialog({
  open,
  onOpenChange,
  familyId,
  adults,
  readerId,
  area,
  startName,
  onDelete,
}: Props) {
  const { toast } = useToast();
  const { add, update } = useAreaActions(familyId);

  const [name, setName] = useState("");
  const [ownerId, setOwnerId] = useState(NOBODY);
  const [standard, setStandard] = useState("");
  const [helper, setHelper] = useState("");
  const [coverId, setCoverId] = useState(NOBODY);
  const [coverNote, setCoverNote] = useState("");

  // Start from the area, or clean, each time it opens.
  useEffect(() => {
    if (!open) return;
    setName(area?.name ?? startName ?? "");
    setOwnerId(area?.ownerId ?? NOBODY);
    setStandard(area?.standard ?? "");
    setHelper(area?.helper ?? "");
    setCoverId(area?.coverId ?? NOBODY);
    setCoverNote(area?.coverNote ?? "");
    // Only when it opens: typing must not be reset by a background refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const labelOf = (member: FamilyMember) =>
    member.id === readerId ? "You" : member.name.trim().split(/\s+/)[0];

  const changeOwner = (value: string) => {
    setOwnerId(value);
    // Nobody covers for themselves.
    if (value === coverId) setCoverId(NOBODY);
  };

  const isSaving = add.isPending || update.isPending;

  const handleSave = async () => {
    const draft = {
      name: name.trim(),
      ownerId: ownerId === NOBODY ? null : ownerId,
      standard: standard.trim(),
      helper: helper.trim(),
      coverId: coverId === NOBODY ? null : coverId,
      coverNote: coverNote.trim(),
    };
    try {
      if (area) await update.mutateAsync({ id: area.id, area: draft });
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
          <DialogTitle>{area ? "Change this area" : "Add an area"}</DialogTitle>
          <DialogDescription>
            The owner makes sure it happens. Others can still help.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="area-name">Area</Label>
            <Input
              id="area-name"
              value={name}
              maxLength={60}
              placeholder="Laundry"
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="area-owner">Owner</Label>
            <Select value={ownerId} onValueChange={changeOwner}>
              <SelectTrigger id="area-owner">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NOBODY}>No one yet</SelectItem>
                {adults.map((m) => (
                  <SelectItem key={m.id} value={m.id}>
                    {labelOf(m)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="area-standard">Good enough looks like</Label>
            <Textarea
              id="area-standard"
              value={standard}
              maxLength={500}
              rows={3}
              placeholder="Clean clothes put away by Sunday night"
              onChange={(e) => setStandard(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="area-helper">Who else helps (optional)</Label>
            <Input
              id="area-helper"
              value={helper}
              maxLength={120}
              placeholder="Cleaner, every Thursday"
              onChange={(e) => setHelper(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="area-cover">Covers when the owner is away</Label>
            <Select value={coverId} onValueChange={setCoverId}>
              <SelectTrigger id="area-cover">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NOBODY}>No one yet</SelectItem>
                {adults
                  .filter((m) => m.id !== ownerId)
                  .map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      {labelOf(m)}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="area-cover-note">Cover plan (optional)</Label>
            <Textarea
              id="area-cover-note"
              value={coverNote}
              maxLength={500}
              rows={2}
              placeholder="What happens when the usual help is away"
              onChange={(e) => setCoverNote(e.target.value)}
            />
          </div>
          <div className="flex items-center justify-between gap-2">
            {area && onDelete ? (
              <Button
                type="button"
                variant="ghost"
                className="min-h-11 text-destructive hover:text-destructive"
                onClick={() => onDelete(area)}
              >
                Delete
              </Button>
            ) : (
              <span />
            )}
            <Button
              className="min-h-11"
              disabled={!name.trim() || isSaving}
              onClick={handleSave}
            >
              {area ? "Save area" : "Add area"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
