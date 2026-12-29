import { keepTicks } from "@/lib/shopping";
import type { ShoppingListItem } from "@/types/family";

const line = (
  name: string,
  amount: string,
  checked = false,
  unit = "g",
): ShoppingListItem => ({
  id: `${name}-${amount}-${checked}`,
  name,
  amount,
  unit,
  category: "Other",
  checked,
});

describe("keepTicks", () => {
  it("keeps a tick on a line that is on the new list unchanged", () => {
    const next = keepTicks(
      [line("ground beef", "500"), line("onion", "2")],
      [line("Ground Beef ", "500", true), line("onion", "2")],
    );
    expect(next.map((i) => [i.name, i.checked])).toEqual([
      ["ground beef", true],
      ["onion", false],
    ]);
  });

  it("unticks a line whose amount changed: there is more to buy", () => {
    const next = keepTicks(
      [line("ground beef", "500, 250")],
      [line("ground beef", "500", true)],
    );
    expect(next[0].checked).toBe(false);
  });

  it("unticks a line whose unit changed", () => {
    const next = keepTicks(
      [line("milk", "1", false, "l")],
      [line("milk", "1", true, "cup")],
    );
    expect(next[0].checked).toBe(false);
  });

  it("drops lines that are no longer needed and adds new ones unticked", () => {
    const next = keepTicks(
      [line("rice", "200")],
      [line("ground beef", "500", true)],
    );
    expect(next.map((i) => [i.name, i.checked])).toEqual([["rice", false]]);
  });

  it("keeps the new list's own ids and leaves both lists untouched", () => {
    const fresh = [line("ground beef", "500")];
    const old = [line("ground beef", "500", true)];
    const next = keepTicks(fresh, old);
    expect(next[0].id).toBe(fresh[0].id);
    expect(fresh[0].checked).toBe(false);
    expect(old[0].checked).toBe(true);
  });
});
