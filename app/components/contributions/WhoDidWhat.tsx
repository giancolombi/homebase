import { Button } from "@/components/ui/button";
import {
  useContributionActions,
  useWhoDidWhat,
} from "@/hooks/use-contributions";
import { useToast } from "@/hooks/use-toast";
import {
  describeDays,
  lastSevenDays,
  othersFirst,
  summarise,
  TRIAL_WEEKS,
  trialState,
} from "@/lib/contributions";
import type { TrialAction } from "@/types/contribution";

interface Props {
  familyId: string | null;
  /** YYYY-MM-DD */
  today: string;
  /** The family's adults. */
  adultIds: string[];
  readerId: string | null;
  /** A first name. */
  nameOf: (memberId: string) => string;
}

const NOTE_CLASS = "break-words text-sm text-muted-foreground";

/**
 * The look back, once a week: what each adult logged over the last seven
 * days, the other adult first. Words and weekdays only: no totals and no
 * score. Also where the family starts, keeps or stops logging.
 */
export default function WhoDidWhat({
  familyId,
  today,
  adultIds,
  readerId,
  nameOf,
}: Props) {
  const { toast } = useToast();
  const days = lastSevenDays(today);
  const { data } = useWhoDidWhat(familyId, days[0]);
  const { trial } = useContributionActions(familyId);

  if (!data) return null;
  const { phase, week } = trialState(data.trial, today);

  const change = async (action: TrialAction, said: string, more?: string) => {
    try {
      await trial.mutateAsync({ action, day: today });
      toast({ title: said, description: more });
    } catch (e) {
      toast({
        variant: "destructive",
        title: "Not saved",
        description: e instanceof Error ? e.message : "Please try again.",
      });
    }
  };
  const start = () =>
    change("start", "Trial started", "Log what you do from Home.");
  const stop = () => change("stop", "Logging stopped", "Nothing was deleted.");

  if (phase === "none" || phase === "stopped")
    return (
      <div className="space-y-3">
        <p className={NOTE_CLASS}>
          {phase === "none"
            ? `Log what you each do with one tap on Home, and look back at it here once a week. No points and no scores. Try it for ${TRIAL_WEEKS} weeks, then decide together.`
            : "Logging is off. Nothing was deleted."}
        </p>
        <Button
          className="min-h-11 w-full sm:w-auto"
          disabled={trial.isPending}
          onClick={start}
        >
          {phase === "none"
            ? `Start a ${TRIAL_WEEKS}-week trial`
            : `Start a new ${TRIAL_WEEKS}-week trial`}
        </Button>
      </div>
    );

  const people = summarise(
    data.contributions,
    days,
    othersFirst(adultIds, readerId),
  );

  return (
    <div className="space-y-3">
      <p className={NOTE_CLASS}>
        The last 7 days.
        {phase === "running" &&
          ` Week ${week} of ${TRIAL_WEEKS} of your trial.`}
      </p>
      <div className="divide-y divide-border">
        {people.map(({ memberId, lines }) => {
          const isReader = memberId === readerId;
          return (
            <div
              key={memberId}
              role="group"
              aria-label={
                isReader ? "What you did" : `What ${nameOf(memberId)} did`
              }
              className="py-2 first:pt-0 last:pb-0"
            >
              <h3 className="text-sm font-semibold text-foreground">
                {isReader ? "You" : nameOf(memberId)}
              </h3>
              {lines.length === 0 ? (
                <p className={NOTE_CLASS}>Nothing logged.</p>
              ) : (
                <ul>
                  {lines.map((line) => (
                    <li
                      key={line.label}
                      className="break-words text-sm text-foreground"
                    >
                      {line.label}{" "}
                      <span className="text-muted-foreground">
                        · {describeDays(line.days, days)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
      {phase === "ended" && (
        <p className="break-words text-sm font-medium text-foreground">
          The {TRIAL_WEEKS} weeks are up. Keep it, or stop?
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {phase === "ended" && (
          <Button
            className="min-h-11"
            disabled={trial.isPending}
            onClick={() => change("keep", "Kept")}
          >
            Keep it
          </Button>
        )}
        <Button
          variant={phase === "ended" ? "outline" : "ghost"}
          className="min-h-11"
          disabled={trial.isPending}
          onClick={stop}
        >
          Stop logging
        </Button>
      </div>
    </div>
  );
}
