import { useState } from "react";
import { useFamilyStore } from "@/store/familyStore";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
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
import { generateId } from "@/lib/memberColors";
import type { CalendarEvent, Recurrence } from "@/types/family";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultDate?: string;
  defaultTime?: string;
  /** When given, the dialog changes this event instead of adding one. */
  event?: CalendarEvent;
  /** Called after an edit (with the new event) or a delete (with null). */
  onChanged?: (id: string, next: CalendarEvent | null) => void;
}

function plusOneHour(time: string): string {
  const [hours, minutes] = time.split(":").map((n) => parseInt(n, 10));
  return `${String(Math.min((hours || 0) + 1, 23)).padStart(2, "0")}:${String(
    minutes || 0,
  ).padStart(2, "0")}`;
}

export default function AddEventDialog({
  open,
  onOpenChange,
  defaultDate,
  defaultTime,
  event,
  onChanged,
}: Props) {
  const { members, addEvent, updateEvent, deleteEvent } = useFamilyStore();
  const [title, setTitle] = useState(event?.title ?? "");
  const [description, setDescription] = useState(event?.description ?? "");
  const [date, setDate] = useState(
    event?.date.slice(0, 10) ||
      defaultDate ||
      new Date().toISOString().split("T")[0],
  );
  const [startTime, setStartTime] = useState(
    event?.startTime || defaultTime || "09:00",
  );
  const [endTime, setEndTime] = useState(
    event?.endTime || (defaultTime ? plusOneHour(defaultTime) : "10:00"),
  );
  // Derived fallback: members may load after mount, and the parent remounts
  // this dialog (via key) when the preselected slot changes.
  const [selectedMemberId, setSelectedMemberId] = useState(
    event?.memberId ?? "",
  );
  const memberId = selectedMemberId || members[0]?.id || "";
  const [recurrence, setRecurrence] = useState<Recurrence>(
    event?.recurrence ?? "none",
  );
  const [confirmDelete, setConfirmDelete] = useState(false);

  const handleSave = () => {
    if (!title.trim() || !memberId) return;
    const fields = {
      title: title.trim(),
      description: description.trim() || undefined,
      date,
      startTime,
      endTime,
      memberId,
      recurrence,
    };
    if (event) {
      updateEvent(event.id, fields);
      onChanged?.(event.id, { ...event, ...fields });
    } else {
      addEvent({ id: generateId(), ...fields });
    }
    resetAndClose();
  };

  const handleDelete = () => {
    if (!event) return;
    deleteEvent(event.id);
    onChanged?.(event.id, null);
    setConfirmDelete(false);
    onOpenChange(false);
  };

  const resetAndClose = () => {
    setTitle("");
    setDescription("");
    setRecurrence("none");
    onOpenChange(false);
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-sm mx-auto">
          <DialogHeader>
            <DialogTitle>{event ? "Edit Event" : "Add Event"}</DialogTitle>
            <DialogDescription className="sr-only">
              {event
                ? "Change or delete this calendar event"
                : "Add a new calendar event"}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>Title</Label>
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Event title"
                autoFocus
              />
            </div>
            <div className="space-y-1.5">
              <Label>Description</Label>
              <Textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Optional"
                rows={2}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Date</Label>
                <Input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Assign to</Label>
                <Select value={memberId} onValueChange={setSelectedMemberId}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {members.map((m) => (
                      <SelectItem key={m.id} value={m.id}>
                        {m.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Start</Label>
                <Input
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>End</Label>
                <Input
                  type="time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="event-repeats">Repeats</Label>
              <Select
                value={recurrence}
                onValueChange={(v) => setRecurrence(v as Recurrence)}
              >
                <SelectTrigger id="event-repeats">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Does not repeat</SelectItem>
                  <SelectItem value="daily">Every day</SelectItem>
                  <SelectItem value="weekly">Every week</SelectItem>
                  <SelectItem value="monthly">Every month</SelectItem>
                </SelectContent>
              </Select>
              {event && event.recurrence !== "none" && (
                <p className="text-xs text-muted-foreground">
                  This event repeats. Changes apply to every day it repeats.
                </p>
              )}
            </div>
            <Button
              onClick={handleSave}
              className="w-full"
              disabled={!title.trim()}
            >
              {event ? "Save Changes" : "Add Event"}
            </Button>
            {event && (
              <Button
                variant="ghost"
                className="w-full text-destructive hover:text-destructive"
                onClick={() => setConfirmDelete(true)}
              >
                Delete Event
              </Button>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {event && (
        <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
          <AlertDialogContent className="max-w-sm">
            <AlertDialogHeader>
              <AlertDialogTitle>Delete this event?</AlertDialogTitle>
              <AlertDialogDescription className="break-words">
                {event.recurrence !== "none"
                  ? `"${event.title}" repeats. Every day it repeats will be removed from the family calendar for everyone. This cannot be undone.`
                  : `"${event.title}" will be removed from the family calendar for everyone. This cannot be undone.`}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep Event</AlertDialogCancel>
              <AlertDialogAction
                className={buttonVariants({ variant: "destructive" })}
                onClick={handleDelete}
              >
                Delete Event
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </>
  );
}
