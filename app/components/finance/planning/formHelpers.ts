import { toast } from "@/hooks/use-toast";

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

/** Parses a typed amount; empty or invalid text gives undefined. */
export function parseAmount(text: string): number | undefined {
  const value = Number.parseFloat(text.replace(/[$,\s]/g, ""));
  return Number.isFinite(value) ? value : undefined;
}
