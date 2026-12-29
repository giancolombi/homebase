import {
  bothDietary,
  dietaryToSend,
  dietaryToShow,
  ratingsToSend,
  ratingsToShow,
  sameDietary,
  withIds,
} from "@/lib/foodPrefs";
import { DEFAULT_DIETARY_RESTRICTIONS } from "@/types/foodlab";
import type { FoodLabRating } from "@/types/foodlab";

const ALEX = "11111111-1111-4111-8111-111111111111";
const SAM = "22222222-2222-4222-8222-222222222222";
const ID_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ID_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

const none = DEFAULT_DIETARY_RESTRICTIONS;

const rating = (over: Partial<FoodLabRating> = {}): FoodLabRating => ({
  dish: "made-up-stew",
  rating: 4,
  version: "veg",
  notes: "",
  date: "2026-11-02",
  ...over,
});

describe("bothDietary", () => {
  it("keeps a restriction that either phone has", () => {
    const both = bothDietary(
      { ...none, noSoy: true },
      { ...none, noDairy: true },
    );
    expect(both.noSoy).toBe(true);
    expect(both.noDairy).toBe(true);
    expect(both.noMeat).toBe(false);
  });

  it("keeps every written restriction once", () => {
    const both = bothDietary(
      { ...none, custom: ["no cilantro", " No shellfish "] },
      { ...none, custom: ["No Cilantro", "no okra"] },
    );
    expect(both.custom).toEqual(["no cilantro", "No shellfish", "no okra"]);
  });

  it("copes with a phone that holds only part of the settings", () => {
    expect(bothDietary({ noSoy: true }, undefined)).toEqual({
      ...none,
      noSoy: true,
    });
  });
});

describe("sameDietary", () => {
  it("treats a missing toggle as off", () => {
    expect(sameDietary({ noSoy: true }, { ...none, noSoy: true })).toBe(true);
    expect(sameDietary({ noSoy: true }, none)).toBe(false);
  });
});

describe("dietaryToSend", () => {
  it("sends a person the family's copy has nothing for", () => {
    const send = dietaryToSend({ [ALEX]: { ...none, noSoy: true } }, {}, false);
    expect(send).toEqual({ [ALEX]: { ...none, noSoy: true } });
  });

  it("the first time, puts both phones' restrictions together", () => {
    const send = dietaryToSend(
      { [ALEX]: { ...none, noSoy: true } },
      { [ALEX]: { ...none, noDairy: true } },
      false,
    );
    expect(send[ALEX]).toEqual({ ...none, noSoy: true, noDairy: true });
  });

  it("the first time, sends nothing when this phone adds nothing", () => {
    const send = dietaryToSend(
      { [ALEX]: none },
      { [ALEX]: { ...none, noDairy: true } },
      false,
    );
    expect(send).toEqual({});
  });

  it("after that, leaves the family's copy as it is", () => {
    // Soy was turned off on the other phone: this phone must not turn it
    // back on from what it still holds.
    const send = dietaryToSend(
      { [ALEX]: { ...none, noSoy: true } },
      { [ALEX]: none },
      true,
    );
    expect(send).toEqual({});
  });

  it("after that, still sends a person the family's copy lacks", () => {
    const send = dietaryToSend(
      { [SAM]: { ...none, noNuts: true } },
      { [ALEX]: none },
      true,
    );
    expect(Object.keys(send)).toEqual([SAM]);
  });

  it("does not send someone the server could not know", () => {
    expect(dietaryToSend({ "member-1": none }, {}, false)).toEqual({});
  });
});

describe("dietaryToShow", () => {
  it("shows the family's copy and keeps anyone only this phone holds", () => {
    const show = dietaryToShow(
      { "member-1": { ...none, noEggs: true }, [ALEX]: none },
      { [ALEX]: { ...none, noDairy: true } },
    );
    expect(show[ALEX].noDairy).toBe(true);
    expect(show["member-1"].noEggs).toBe(true);
  });
});

describe("ratings", () => {
  it("gives a rating an id once and keeps the one it has", () => {
    const first = withIds([rating(), rating({ id: ID_A })], () => ID_B);
    expect(first.map((r) => r.id)).toEqual([ID_B, ID_A]);
    expect(withIds(first, () => "other")).toEqual(first);
  });

  it("sends only what the family's copy does not have", () => {
    const here = [rating({ id: ID_A }), rating({ id: ID_B, rating: 2 })];
    expect(ratingsToSend(here, [rating({ id: ID_A })])).toEqual([here[1]]);
  });

  it("does not send a rating the family's copy could not take", () => {
    const odd = { recipeId: "r1", rating: 4, id: ID_A } as never;
    expect(ratingsToSend([odd, rating({ id: ID_B, rating: 9 })], [])).toEqual(
      [],
    );
  });

  it("shows the family's ratings and keeps what only this phone holds", () => {
    const odd = { recipeId: "r1", rating: 4, id: ID_B } as never;
    const family = [rating({ id: ID_A })];
    const show = ratingsToShow([rating({ id: ID_A }), odd], family);
    expect(show).toEqual([family[0], odd]);
  });
});
