import { Check } from "lucide-react";

import { useFamilyStore } from "@/store/familyStore";
import { Toggle } from "@/components/ui/toggle";
import { useAreas } from "@/hooks/use-areas";
import {
  useContributionActions,
  useWhoDidWhat,
} from "@/hooks/use-contributions";
import { useToast } from "@/hooks/use-toast";
import {
  chipsFor,
  isLogging,
  lastSevenDays,
  loggedFor,
  trialState,
} from "@/lib/contributions";
import type { Chip } from "@/lib/contributions";

interface Props {
  familyId: string | null;
  /** YYYY-MM-DD */
  today: string;
}

/**
 * One tap says "I did this today"; a second tap takes it back. Shown only
 * while the family is logging. It shows no counts: looking back happens once
 * a week, in the weekly sync.
 */
export default function TodayLog({ familyId, today }: Props) {
  const { toast } = useToast();
  const currentUserId = useFamilyStore((s) => s.currentUserId);
  const { data: areas } = useAreas(familyId);
  const { data } = useWhoDidWhat(familyId, lastSevenDays(today)[0]);
  const { add, remove } = useContributionActions(familyId);

  if (!data || !areas || !isLogging(trialState(data.trial, today).phase))
    return null;

  const busy = add.isPending || remove.isPending;

  const toggle = async (chip: Chip, on: boolean) => {
    const logged = loggedFor(data.contributions, currentUserId, today, chip);
    try {
      if (on && !logged) await add.mutateAsync({ day: today, ...chip });
      if (!on && logged) await remove.mutateAsync(logged.id);
    } catch (e) {
      toast({
        variant: "destructive",
        title: "Not saved",
        description: e instanceof Error ? e.message : "Please try again.",
      });
    }
  };

  return (
    <section
      aria-labelledby="home-log"
      data-testid="home-log"
      className="rounded-lg border border-border bg-card p-4"
    >
      <h2 id="home-log" className="text-sm font-semibold text-foreground">
        What did you do today?
      </h2>
      <p className="text-xs text-muted-foreground">
        One tap each. Planning counts too.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {chipsFor(areas).map((chip) => {
          const done = !!loggedFor(
            data.contributions,
            currentUserId,
            today,
            chip,
          );
          return (
            <Toggle
              key={chip.label}
              variant="outline"
              disabled={busy}
              pressed={done}
              onPressedChange={(on) => toggle(chip, on)}
              className="h-auto min-h-11 max-w-full whitespace-normal break-words py-2 text-left data-[state=on]:border-primary data-[state=on]:bg-primary/10 data-[state=on]:text-foreground"
            >
              {done && <Check aria-hidden className="mr-1 h-4 w-4 shrink-0" />}
              {chip.label}
            </Toggle>
          );
        })}
      </div>
    </section>
  );
}
