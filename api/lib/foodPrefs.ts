import { isDay, isId } from "./workSchedule.js";

/** The yes/no food restrictions a person can have. */
export const TOGGLES = [
  "noSoy",
  "noDairy",
  "noGluten",
  "noNuts",
  "noEggs",
  "noMeat",
  "noFish",
  "noPork",
] as const;

type Toggle = (typeof TOGGLES)[number];

export type Dietary = Record<Toggle, boolean> & { custom: string[] };

export interface Rating {
  id: string;
  dish: string;
  rating: number;
  version: "veg" | "meat";
  memberId: string | null;
  notes: string;
  date: string;
}

/** The most written restrictions one person keeps, and how long each may be. */
export const MAX_CUSTOM = 30;
export const MAX_CUSTOM_LENGTH = 80;
/** The most ratings taken in one request. */
export const MAX_RATINGS = 500;

/**
 * One person's restrictions as they are stored: every toggle present, written
 * ones trimmed with repeats dropped. Null when what was sent is not a set of
 * restrictions at all.
 */
export function cleanDietary(input: unknown): Dietary | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const sent = input as Record<string, unknown>;
  const custom: string[] = [];
  if (Array.isArray(sent.custom)) {
    for (const item of sent.custom) {
      if (typeof item !== "string") continue;
      const text = item.trim().slice(0, MAX_CUSTOM_LENGTH);
      const repeated = custom.some(
        (c) => c.toLowerCase() === text.toLowerCase(),
      );
      if (text && !repeated && custom.length < MAX_CUSTOM) custom.push(text);
    }
  }
  const out = { custom } as Dietary;
  for (const key of TOGGLES) out[key] = sent[key] === true;
  return out;
}

/** One rating as it is stored, or null when it cannot be kept. */
export function cleanRating(input: unknown): Rating | null {
  if (!input || typeof input !== "object") return null;
  const sent = input as Record<string, unknown>;
  if (!isId(sent.id)) return null;
  if (typeof sent.dish !== "string") return null;
  const dish = sent.dish.trim();
  if (!dish || dish.length > 200) return null;
  if (!Number.isInteger(sent.rating)) return null;
  const rating = sent.rating as number;
  if (rating < 1 || rating > 5) return null;
  if (!isDay(sent.date)) return null;
  return {
    id: sent.id.toLowerCase(),
    dish,
    rating,
    version: sent.version === "meat" ? "meat" : "veg",
    memberId: isId(sent.memberId) ? sent.memberId : null,
    notes: typeof sent.notes === "string" ? sent.notes.slice(0, 1000) : "",
    date: sent.date,
  };
}
