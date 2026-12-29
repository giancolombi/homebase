import { format, parseISO } from "date-fns";

import type { Area, HelpAway } from "@/types/area";

// The days an area's usual help is away, so cover can be planned ahead.
// Days are written YYYY-MM-DD and compared as text.

const year = (day: string) => day.slice(0, 4);
const short = (day: string) => format(parseISO(day), "MMM d");
const long = (day: string) => format(parseISO(day), "MMM d, yyyy");

/**
 * "Mar 1 – Apr 30". The year is said when it is not `today`'s:
 * "Mar 1 – Apr 30, 2027", "Dec 20, 2026 – Jan 5, 2027". One day: "Mar 1".
 */
export function awayDays(away: HelpAway, today: string): string {
  const { startsOn, endsOn } = away;
  if (year(startsOn) !== year(endsOn))
    return `${long(startsOn)} – ${long(endsOn)}`;
  const end = year(endsOn) === year(today) ? short(endsOn) : long(endsOn);
  return startsOn === endsOn ? end : `${short(startsOn)} – ${end}`;
}

/** "Away now, until Apr 30" while it lasts, else "Away Mar 1 – Apr 30". */
export function awayText(away: HelpAway, today: string): string {
  if (away.startsOn <= today && today <= away.endsOn)
    return `Away now, until ${
      year(away.endsOn) === year(today) ? short(away.endsOn) : long(away.endsOn)
    }`;
  return `Away ${awayDays(away, today)}`;
}

const soonestFirst = (a: HelpAway, b: HelpAway) =>
  a.startsOn.localeCompare(b.startsOn) || a.endsOn.localeCompare(b.endsOn);

/** An area's time away that has not ended yet, soonest first. */
export function comingAway(area: Area, today: string): HelpAway[] {
  return (area.away ?? []).filter((a) => a.endsOn >= today).sort(soonestFirst);
}

export interface AwayLine {
  area: Area;
  away: HelpAway;
  /** Someone covers, or a cover plan is written. */
  covered: boolean;
}

/** Every stretch away that touches the days `from`..`to`, soonest first. */
export function awayBetween(
  areas: Area[],
  from: string,
  to: string,
): AwayLine[] {
  return areas
    .flatMap((area) =>
      (area.away ?? [])
        .filter((away) => away.endsOn >= from && away.startsOn <= to)
        .map((away) => ({
          area,
          away,
          covered: !!area.coverId || area.coverNote.trim() !== "",
        })),
    )
    .sort(
      (a, b) =>
        soonestFirst(a.away, b.away) || a.area.name.localeCompare(b.area.name),
    );
}
