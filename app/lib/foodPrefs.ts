import type {
  DietaryRestrictions,
  FoodLabRating,
  MemberDietaryMap,
} from "@/types/foodlab";

// Food restrictions and recipe ratings used to live in one browser each. These
// decide what a phone sends and what it shows once the family shares them, so
// that nothing either phone already held is dropped.

const TOGGLES = [
  "noSoy",
  "noDairy",
  "noGluten",
  "noNuts",
  "noEggs",
  "noMeat",
  "noFish",
  "noPork",
] as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function written(list: unknown): string[] {
  return Array.isArray(list)
    ? list.filter((c): c is string => typeof c === "string" && !!c.trim())
    : [];
}

/**
 * One person's restrictions from two places put together: a restriction that
 * either has stays on, and every written one is kept once.
 */
export function bothDietary(
  a?: Partial<DietaryRestrictions> | null,
  b?: Partial<DietaryRestrictions> | null,
): DietaryRestrictions {
  const custom: string[] = [];
  for (const item of [...written(a?.custom), ...written(b?.custom)]) {
    const text = item.trim();
    if (!custom.some((c) => c.toLowerCase() === text.toLowerCase()))
      custom.push(text);
  }
  const out = { custom } as DietaryRestrictions;
  for (const key of TOGGLES) out[key] = a?.[key] === true || b?.[key] === true;
  return out;
}

/** Whether two sets of restrictions say the same thing. */
export function sameDietary(
  a?: Partial<DietaryRestrictions> | null,
  b?: Partial<DietaryRestrictions> | null,
): boolean {
  const x = bothDietary(a);
  const y = bothDietary(b);
  return (
    TOGGLES.every((key) => x[key] === y[key]) &&
    x.custom.length === y.custom.length &&
    x.custom.every((c, i) => c === y.custom[i])
  );
}

/**
 * What this phone still has to send.
 *
 * The first time (`shared` false) this phone's restrictions are put together
 * with the family's, so a restriction set on either phone stays on. After
 * that the family's copy is the one that counts, and only a person it has
 * nothing for yet is sent.
 */
export function dietaryToSend(
  here: MemberDietaryMap,
  family: MemberDietaryMap,
  shared: boolean,
): MemberDietaryMap {
  const send: MemberDietaryMap = {};
  for (const [memberId, mine] of Object.entries(here ?? {})) {
    if (!UUID.test(memberId) || !mine) continue;
    const theirs = family[memberId];
    if (!theirs) {
      send[memberId] = bothDietary(mine);
    } else if (!shared) {
      const both = bothDietary(mine, theirs);
      if (!sameDietary(both, theirs)) send[memberId] = both;
    }
  }
  return send;
}

/**
 * What this phone shows: the family's copy, plus anyone only this phone
 * holds (a person the family's copy would not take), so nothing is dropped.
 */
export function dietaryToShow(
  here: MemberDietaryMap,
  family: MemberDietaryMap,
): MemberDietaryMap {
  return { ...(here ?? {}), ...family };
}

/** Give each rating an id, so sending it twice adds it once. */
export function withIds(
  ratings: FoodLabRating[],
  makeId: () => string = () => crypto.randomUUID(),
): FoodLabRating[] {
  return (ratings ?? []).map((r) =>
    r && typeof r === "object" && !r.id ? { ...r, id: makeId() } : r,
  );
}

/** Whether the family's copy can take this rating. */
function canBeSent(r: FoodLabRating): boolean {
  return (
    !!r &&
    typeof r.id === "string" &&
    typeof r.dish === "string" &&
    !!r.dish.trim() &&
    Number.isInteger(r.rating) &&
    r.rating >= 1 &&
    r.rating <= 5
  );
}

/** The ratings on this phone that the family's copy does not have yet. */
export function ratingsToSend(
  here: FoodLabRating[],
  family: FoodLabRating[],
): FoodLabRating[] {
  const have = new Set(family.map((r) => r.id));
  return (here ?? []).filter((r) => canBeSent(r) && !have.has(r.id));
}

/** The family's ratings, plus any only this phone holds. */
export function ratingsToShow(
  here: FoodLabRating[],
  family: FoodLabRating[],
): FoodLabRating[] {
  const have = new Set(family.map((r) => r.id));
  return [...family, ...(here ?? []).filter((r) => !r?.id || !have.has(r.id))];
}
