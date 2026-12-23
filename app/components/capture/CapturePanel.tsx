import { useState } from "react";
import type { FormEvent } from "react";
import { format } from "date-fns";

import { useFamilyStore } from "@/store/familyStore";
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
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useCaptureActions, useCaptures } from "@/hooks/use-captures";
import { useToast } from "@/hooks/use-toast";
import { describeProposal, propose } from "@/lib/capture";
import type { Proposal } from "@/lib/capture";
import { generateId } from "@/lib/memberColors";
import type { Capture, CaptureKind } from "@/types/capture";

interface Props {
  familyId: string | null;
  /** YYYY-MM-DD */
  today: string;
}

const KIND_NAMES: Record<CaptureKind, string> = {
  event: "Event",
  task: "Task",
};

/**
 * One box to type anything into, and the list of lines waiting for a yes.
 * A line is only ever a proposal: it reaches the calendar or the task list
 * when an adult approves it, and either adult can.
 */
export default function CapturePanel({ familyId, today }: Props) {
  const { toast } = useToast();
  const members = useFamilyStore((s) => s.members);
  const currentUserId = useFamilyStore((s) => s.currentUserId);
  const taskCategories = useFamilyStore((s) => s.taskCategories);
  const addEvent = useFamilyStore((s) => s.addEvent);
  const addTask = useFamilyStore((s) => s.addTask);

  const { data: captures } = useCaptures(familyId);
  const { add, close } = useCaptureActions(familyId);

  const [text, setText] = useState("");
  // A kind chosen by hand for a line, when the proposal guessed wrong.
  const [chosen, setChosen] = useState<Record<string, CaptureKind>>({});
  const [dismissing, setDismissing] = useState<Capture | null>(null);

  const preview = text.trim() ? propose(text, today, members) : null;

  const nameOf = (memberId: string | null) => {
    if (!memberId) return null;
    if (memberId === currentUserId) return "You";
    const member = members.find((m) => m.id === memberId);
    return member ? member.name.trim().split(/\s+/)[0] : null;
  };

  const capture = async (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim() || add.isPending) return;
    try {
      await add.mutateAsync(text.trim());
      setText("");
    } catch (error) {
      toast({
        variant: "destructive",
        title: "Not saved",
        description:
          error instanceof Error ? error.message : "Please try again.",
      });
    }
  };

  const approve = async (
    line: Capture,
    proposal: Proposal,
    kind: CaptureKind,
  ) => {
    const categoryId = taskCategories[0]?.id;
    if (kind === "task" && !categoryId) {
      toast({
        variant: "destructive",
        title: "Not added",
        description: "Add a task category on the Tasks page first.",
      });
      return;
    }
    // The server records the yes first, so a line is added once only.
    try {
      await close.mutateAsync({
        id: line.id,
        outcome: "approved",
        became: kind,
      });
    } catch (error) {
      toast({
        variant: "destructive",
        title: "Not added",
        description:
          error instanceof Error ? error.message : "Please try again.",
      });
      return;
    }
    if (kind === "event" && proposal.date && proposal.startTime) {
      const writer = members.find((m) => m.id === line.createdBy)?.id;
      addEvent({
        id: generateId(),
        title: proposal.title,
        date: proposal.date,
        startTime: proposal.startTime,
        endTime: proposal.endTime ?? proposal.startTime,
        memberId:
          proposal.memberId ?? writer ?? currentUserId ?? members[0]?.id,
        recurrence: "none",
      });
      toast({ title: "Added to the calendar" });
    } else {
      addTask({
        id: generateId(),
        title: proposal.title,
        categoryId,
        assignedTo: proposal.memberId ? [proposal.memberId] : [],
        deadline: proposal.date ?? undefined,
        recurrence: "none",
        status: "todo",
        createdAt: new Date().toISOString(),
      });
      toast({ title: "Added to tasks" });
    }
  };

  const dismiss = async () => {
    if (!dismissing) return;
    try {
      await close.mutateAsync({ id: dismissing.id, outcome: "dismissed" });
    } catch (error) {
      toast({
        variant: "destructive",
        title: "Not dismissed",
        description:
          error instanceof Error ? error.message : "Please try again.",
      });
    }
    setDismissing(null);
  };

  return (
    <section
      aria-label="Capture"
      data-testid="home-capture"
      className="rounded-lg border border-border bg-card p-4"
    >
      <form onSubmit={capture} className="flex items-center gap-2">
        <Input
          aria-label="Capture anything"
          value={text}
          maxLength={200}
          placeholder="Dentist Thu 3pm"
          className="h-11 min-w-0 flex-1"
          onChange={(e) => setText(e.target.value)}
        />
        <Button
          type="submit"
          className="min-h-11 shrink-0"
          disabled={!text.trim() || add.isPending}
        >
          Capture
        </Button>
      </form>
      <p
        aria-live="polite"
        className="break-words pt-2 text-xs text-muted-foreground"
      >
        {preview
          ? `Looks like ${preview.kind === "event" ? "an event" : "a task"}: ${describeProposal(preview, preview.kind, today)}`
          : "One line is enough. Nothing is added until one of you says yes."}
      </p>

      {captures && captures.length > 0 && (
        <div className="mt-3 border-t border-border pt-3">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Waiting for a yes
          </h2>
          <ul className="divide-y divide-border">
            {captures.map((line) => {
              // Read from the day it was typed, so "Thursday" stays put.
              const typedOn = format(new Date(line.createdAt), "yyyy-MM-dd");
              const proposal = propose(line.text, typedOn, members);
              const canBeEvent = !!proposal.startTime;
              const kind =
                chosen[line.id] === "event" && !canBeEvent
                  ? "task"
                  : (chosen[line.id] ?? proposal.kind);
              const named = nameOf(proposal.memberId);
              const hasPassed = !!proposal.date && proposal.date < today;
              return (
                <li key={line.id} className="space-y-2 py-3">
                  <div className="space-y-0.5">
                    <p className="break-words text-sm font-medium text-foreground">
                      {proposal.title}
                    </p>
                    <p className="break-words text-xs text-muted-foreground">
                      {KIND_NAMES[kind]} ·{" "}
                      {describeProposal(proposal, kind, today)}
                      {named && ` · ${named}`}
                    </p>
                    {hasPassed && (
                      <p className="text-xs text-destructive">
                        That day has passed.
                      </p>
                    )}
                    <p className="break-words text-xs text-muted-foreground">
                      {nameOf(line.createdBy) ?? "Someone"} wrote: “{line.text}”
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <ToggleGroup
                      type="single"
                      variant="outline"
                      value={kind}
                      onValueChange={(value) =>
                        value &&
                        setChosen((c) => ({
                          ...c,
                          [line.id]: value as CaptureKind,
                        }))
                      }
                      aria-label={`What "${proposal.title}" is`}
                    >
                      <ToggleGroupItem
                        value="event"
                        className="min-h-11"
                        disabled={!canBeEvent}
                      >
                        Event
                      </ToggleGroupItem>
                      <ToggleGroupItem value="task" className="min-h-11">
                        Task
                      </ToggleGroupItem>
                    </ToggleGroup>
                    <Button
                      size="sm"
                      className="min-h-11"
                      disabled={close.isPending}
                      onClick={() => approve(line, proposal, kind)}
                    >
                      {kind === "event" ? "Add to calendar" : "Add to tasks"}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="min-h-11"
                      disabled={close.isPending}
                      aria-label={`Dismiss "${proposal.title}"`}
                      onClick={() => setDismissing(line)}
                    >
                      Dismiss
                    </Button>
                  </div>
                  {!canBeEvent && (
                    <p className="text-xs text-muted-foreground">
                      With no time in the words, it can only be a task.
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <AlertDialog
        open={!!dismissing}
        onOpenChange={(open) => !open && setDismissing(null)}
      >
        <AlertDialogContent className="max-w-sm">
          <AlertDialogHeader>
            <AlertDialogTitle>Dismiss this line?</AlertDialogTitle>
            <AlertDialogDescription className="break-words">
              {dismissing &&
                `“${dismissing.text}” will leave the list for everyone in the family. Nothing is added.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              className={buttonVariants({ variant: "destructive" })}
              onClick={dismiss}
            >
              Dismiss
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
