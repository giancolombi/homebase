import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { addDays, format, parseISO } from "date-fns";
import { ArrowLeft, Plus, Trash2 } from "lucide-react";

import { useFamilyStore } from "@/store/familyStore";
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
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import WorkExceptionDialog from "@/components/work/WorkExceptionDialog";
import { useAuth } from "@/contexts/AuthContext";
import {
  useWorkSchedule,
  useWorkScheduleActions,
} from "@/hooks/use-work-schedule";
import { useToast } from "@/hooks/use-toast";
import { isConfirmedFor, KIND_LABELS, WEEK } from "@/lib/workSchedule";
import type { FamilyMember } from "@/types/family";
import type { WorkConfirmation, WorkException, WorkHours } from "@/types/work";

type Actions = ReturnType<typeof useWorkScheduleActions>;

interface DayDraft {
  works: boolean;
  startTime: string;
  endTime: string;
}

const CARD_CLASS = "rounded-lg border border-border bg-card p-4";
const HEADING_CLASS = "text-base font-semibold text-foreground";

function draftFrom(hours: WorkHours[]): Record<number, DayDraft> {
  const draft: Record<number, DayDraft> = {};
  for (const { weekday } of WEEK) {
    const saved = hours.find((h) => h.weekday === weekday);
    draft[weekday] = {
      works: !!saved,
      startTime: saved?.startTime ?? "09:00",
      endTime: saved?.endTime ?? "17:00",
    };
  }
  return draft;
}

/** "Tue, Jan 5 · 17:00–20:00", or both ends when it runs over several days. */
function whenText(e: WorkException): string {
  const day = (d: string) => format(parseISO(d), "EEE, MMM d");
  return e.startDate === e.endDate
    ? `${day(e.startDate)} · ${e.startTime}–${e.endTime}`
    : `${day(e.startDate)} ${e.startTime} – ${day(e.endDate)} ${e.endTime}`;
}

function UsualWeek({
  member,
  isReader,
  hours,
  confirmation,
  today,
  actions,
}: {
  member: FamilyMember;
  isReader: boolean;
  hours: WorkHours[];
  confirmation?: WorkConfirmation;
  today: string;
  actions: Actions;
}) {
  const { toast } = useToast();
  const [draft, setDraft] = useState(() => draftFrom(hours));

  // Follow what is saved: after a save, or when the other adult changes it.
  const savedKey = JSON.stringify(hours);
  useEffect(() => {
    setDraft(draftFrom(JSON.parse(savedKey)));
  }, [savedKey]);

  const set = (weekday: number, change: Partial<DayDraft>) =>
    setDraft((d) => ({ ...d, [weekday]: { ...d[weekday], ...change } }));

  const wrongDay = WEEK.find(({ weekday }) => {
    const day = draft[weekday];
    return (
      day.works &&
      (!day.startTime || !day.endTime || day.endTime <= day.startTime)
    );
  });

  const notSaved = (error: unknown) =>
    toast({
      variant: "destructive",
      title: "Not saved",
      description: error instanceof Error ? error.message : "Please try again.",
    });

  const save = async () => {
    try {
      await actions.saveHours.mutateAsync({
        memberId: member.id,
        days: WEEK.filter(({ weekday }) => draft[weekday].works).map(
          ({ weekday }) => ({
            weekday,
            startTime: draft[weekday].startTime,
            endTime: draft[weekday].endTime,
          }),
        ),
      });
      toast({ title: "Work hours saved" });
    } catch (error) {
      notSaved(error);
    }
  };

  const confirmedThrough = format(addDays(parseISO(today), 13), "yyyy-MM-dd");
  const confirm = async () => {
    try {
      await actions.confirm.mutateAsync({
        memberId: member.id,
        through: confirmedThrough,
      });
    } catch (error) {
      notSaved(error);
    }
  };

  const name = member.name.trim();
  const title = isReader ? "Your usual week" : `${name}'s usual week`;

  return (
    <section aria-label={title} className={CARD_CLASS}>
      <h2 className={HEADING_CLASS}>{title}</h2>
      <ul className="mt-2 divide-y divide-border">
        {WEEK.map(({ weekday, name: dayName }) => {
          const day = draft[weekday];
          return (
            <li
              key={weekday}
              className="flex flex-wrap items-center gap-x-3 py-1"
            >
              <label className="flex min-h-11 w-32 cursor-pointer items-center gap-2 text-sm text-foreground">
                <Checkbox
                  checked={day.works}
                  onCheckedChange={(checked) =>
                    set(weekday, { works: checked === true })
                  }
                  aria-label={`${dayName}: works`}
                />
                {dayName}
              </label>
              {day.works ? (
                <span className="grid min-w-0 basis-full grid-cols-2 gap-2 pb-1.5 sm:flex-1 sm:basis-0 sm:pb-0">
                  <Input
                    type="time"
                    aria-label={`${dayName} start`}
                    value={day.startTime}
                    onChange={(e) =>
                      set(weekday, { startTime: e.target.value })
                    }
                    className="min-w-0 px-1 min-[360px]:px-2"
                  />
                  <Input
                    type="time"
                    aria-label={`${dayName} end`}
                    value={day.endTime}
                    onChange={(e) => set(weekday, { endTime: e.target.value })}
                    className="min-w-0 px-1 min-[360px]:px-2"
                  />
                </span>
              ) : (
                <span className="text-sm text-muted-foreground">
                  Not working
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {wrongDay && (
        <p role="alert" className="pt-2 text-xs text-destructive">
          {wrongDay.name} must end after it starts.
        </p>
      )}
      <Button
        onClick={save}
        disabled={!!wrongDay || actions.saveHours.isPending}
        className="mt-3 w-full sm:w-auto"
      >
        Save hours
      </Button>

      <div className="mt-4 border-t border-border pt-3">
        <h3 className="text-sm font-semibold text-foreground">
          The next two weeks
        </h3>
        <p className="pt-1 text-sm text-muted-foreground">
          {isConfirmedFor(confirmation, today)
            ? `Confirmed through ${format(parseISO(confirmation!.confirmedThrough), "EEE, MMM d")}.`
            : "Not confirmed yet."}
        </p>
        <Button
          variant="outline"
          onClick={confirm}
          disabled={actions.confirm.isPending}
          className="mt-2 w-full sm:w-auto"
        >
          Confirm the next two weeks
        </Button>
      </div>
    </section>
  );
}

export default function WorkPage() {
  const { toast } = useToast();
  const { user } = useAuth();
  const familyId = useFamilyStore((s) => s.familyId);
  const members = useFamilyStore((s) => s.members);
  const currentUserId = useFamilyStore((s) => s.currentUserId);

  // Work hours live on the server so both adults see the same schedule.
  const isDemo = !user || user.id === "demo-user";
  const scheduleFamilyId = !isDemo ? familyId || null : null;
  const { data: schedule, error } = useWorkSchedule(scheduleFamilyId);
  const actions = useWorkScheduleActions(scheduleFamilyId);

  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<WorkException | null>(null);

  const today = format(new Date(), "yyyy-MM-dd");
  // The reader first: it is their own hours they change most.
  const adults = members
    .filter((m) => m.role === "adult")
    .sort(
      (a, b) => Number(b.id === currentUserId) - Number(a.id === currentUserId),
    );
  const nameOf = (memberId: string) => {
    if (memberId === currentUserId) return "You";
    const member = members.find((m) => m.id === memberId);
    return member ? member.name.trim().split(/\s+/)[0] : "Someone";
  };

  const remove = async () => {
    if (!removing) return;
    try {
      await actions.removeException.mutateAsync(removing.id);
    } catch (e) {
      toast({
        variant: "destructive",
        title: "Not removed",
        description: e instanceof Error ? e.message : "Please try again.",
      });
    }
    setRemoving(null);
  };

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Work hours"
        subtitle="A usual week, plus one-off changes"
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
          Work hours could not be loaded. Check your connection and reload.
        </div>
      )}
      <div className="max-w-4xl flex-1 space-y-4 overflow-y-auto p-4 md:p-6">
        {isDemo ? (
          <p className="text-sm text-muted-foreground">
            Sign in to keep work hours for your family.
          </p>
        ) : (
          schedule && (
            <>
              <section aria-label="One-off changes" className={CARD_CLASS}>
                <div className="flex items-center justify-between gap-3">
                  <h2 className={HEADING_CLASS}>One-off changes</h2>
                  <Button
                    size="sm"
                    onClick={() => setAdding(true)}
                    className="min-h-11 shrink-0"
                  >
                    <Plus className="h-4 w-4" aria-hidden />
                    Add a change
                  </Button>
                </div>
                {schedule.exceptions.length === 0 ? (
                  <p className="pt-2 text-sm text-muted-foreground">
                    Nothing coming up. Add a late day, a trip, an on-call shift
                    or a busy stretch.
                  </p>
                ) : (
                  <ul className="mt-2 divide-y divide-border">
                    {schedule.exceptions.map((e) => (
                      <li key={e.id} className="flex items-center gap-3 py-1.5">
                        <span className="min-w-0 flex-1">
                          <span className="block break-words text-sm font-medium text-foreground">
                            {nameOf(e.memberId)} · {KIND_LABELS[e.kind]}
                          </span>
                          <span className="block break-words text-xs tabular-nums text-muted-foreground">
                            {whenText(e)}
                          </span>
                        </span>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-11 w-11 shrink-0"
                          aria-label={`Remove ${KIND_LABELS[e.kind]}, ${whenText(e)}`}
                          onClick={() => setRemoving(e)}
                        >
                          <Trash2 className="h-4 w-4 text-muted-foreground" />
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {adults.map((member) => (
                <UsualWeek
                  key={member.id}
                  member={member}
                  isReader={member.id === currentUserId}
                  hours={schedule.hours.filter((h) => h.memberId === member.id)}
                  confirmation={schedule.confirmations.find(
                    (c) => c.memberId === member.id,
                  )}
                  today={today}
                  actions={actions}
                />
              ))}
            </>
          )
        )}
      </div>

      <WorkExceptionDialog
        open={adding}
        onOpenChange={setAdding}
        familyId={scheduleFamilyId}
        adults={adults}
        defaultMemberId={currentUserId}
        today={today}
      />

      <AlertDialog
        open={!!removing}
        onOpenChange={(open) => !open && setRemoving(null)}
      >
        <AlertDialogContent className="max-w-sm">
          <AlertDialogHeader>
            <AlertDialogTitle>Remove this change?</AlertDialogTitle>
            <AlertDialogDescription className="break-words">
              {removing &&
                `${nameOf(removing.memberId)} · ${KIND_LABELS[removing.kind]}, ${whenText(removing)}. It will be removed for everyone in the family.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              className={buttonVariants({ variant: "destructive" })}
              onClick={remove}
            >
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
