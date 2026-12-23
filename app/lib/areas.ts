import { exceptionsOn } from "@/lib/workSchedule";
import type { Area } from "@/types/area";
import type { WorkException } from "@/types/work";

/** Names to start from, so nobody has to think of the whole list alone. */
export const STARTER_AREAS = [
  "Meals",
  "Laundry",
  "Cleaning",
  "Bills and paperwork",
  "Childcare",
  "Health appointments",
  "Home repairs",
  "Family business",
];

/** Starter names the family has not used yet. */
export function unusedStarters(areas: Area[]): string[] {
  const taken = new Set(areas.map((a) => a.name.trim().toLowerCase()));
  return STARTER_AREAS.filter((name) => !taken.has(name.toLowerCase()));
}

export interface OwnerGroup {
  /** null: areas nobody owns yet. */
  ownerId: string | null;
  areas: Area[];
}

/**
 * Areas under their owner: every adult in the order given, even one who owns
 * nothing, so an uneven split can be seen. Then whatever nobody owns.
 */
export function byOwner(areas: Area[], adultIds: string[]): OwnerGroup[] {
  const groups: OwnerGroup[] = adultIds.map((ownerId) => ({
    ownerId,
    areas: areas.filter((a) => a.ownerId === ownerId),
  }));
  const unowned = areas.filter(
    (a) => !a.ownerId || !adultIds.includes(a.ownerId),
  );
  if (unowned.length > 0) groups.push({ ownerId: null, areas: unowned });
  return groups;
}

export interface CoverLine {
  /** The owner who is away. */
  ownerId: string;
  /** Who covers. null: nobody is set, or the cover is away as well. */
  coverId: string | null;
  areaNames: string[];
}

/** Who covers which areas on a day an owner is travelling for work. */
export function coverOn(
  day: string,
  areas: Area[],
  exceptions: WorkException[],
): CoverLine[] {
  const away = new Set(
    exceptionsOn(day, exceptions)
      .filter((span) => span.exception.kind === "travel")
      .map((span) => span.exception.memberId),
  );
  const lines: CoverLine[] = [];
  for (const area of areas) {
    if (!area.ownerId || !away.has(area.ownerId)) continue;
    const coverId =
      area.coverId && !away.has(area.coverId) ? area.coverId : null;
    const line = lines.find(
      (l) => l.ownerId === area.ownerId && l.coverId === coverId,
    );
    if (line) line.areaNames.push(area.name);
    else lines.push({ ownerId: area.ownerId, coverId, areaNames: [area.name] });
  }
  return lines;
}

/** A cover line in words, said to the reader: "You cover Meals, Laundry". */
export function describeCover(
  line: CoverLine,
  nameOf: (memberId: string) => string,
  readerId: string | null,
): { title: string; detail: string; warning?: string } {
  const list = line.areaNames.join(", ");
  const detail =
    line.ownerId === readerId
      ? "You are away"
      : `${nameOf(line.ownerId)} is away`;
  if (!line.coverId)
    return { title: list, detail, warning: "No one covers this" };
  const title =
    line.coverId === readerId
      ? `You cover ${list}`
      : `${nameOf(line.coverId)} covers ${list}`;
  return { title, detail };
}
