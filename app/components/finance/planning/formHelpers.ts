import { toast } from "@/hooks/use-toast";
import { itemsOfKind, usePlanningStore } from "@/store/planningStore";
import type { PlanSettings } from "@/types/planning";

/** Runs a save and tells the user if it failed. */
export async function saving(action: () => Promise<unknown>): Promise<boolean> {
  try {
    await action();
    return true;
  } catch (err) {
    toast({
      title: "Couldn't save",
      description: (err as Error).message,
      variant: "destructive",
    });
    return false;
  }
}

/** Saves a change to the family's one planning-settings record. */
export function useSaveSettings() {
  const items = usePlanningStore((s) => s.items);
  const add = usePlanningStore((s) => s.add);
  const update = usePlanningStore((s) => s.update);
  return (change: (current: PlanSettings) => Partial<PlanSettings>) => {
    const settings = itemsOfKind<PlanSettings>(items, "setting")[0];
    const next = { ...settings?.data, ...change(settings?.data ?? {}) };
    return saving(() =>
      settings
        ? update<PlanSettings>(settings.id, next)
        : add<PlanSettings>("setting", next),
    );
  };
}

/** Parses a typed amount; empty or invalid text gives undefined. */
export function parseAmount(text: string): number | undefined {
  const value = Number.parseFloat(text.replace(/[$,\s]/g, ""));
  return Number.isFinite(value) ? value : undefined;
}
