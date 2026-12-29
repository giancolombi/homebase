import type { ShoppingListItem } from "@/types/family";

/** What makes two lines the same thing to buy: name, amount and unit. */
const sameLine = (item: ShoppingListItem) =>
  [item.name, item.amount, item.unit]
    .map((part) => part.trim().toLowerCase())
    .join("|");

/**
 * A freshly made list, with the ticks already made carried over: a line that
 * was ticked and is on the new list with the same amount stays ticked. A
 * changed amount means there is more to buy, so it comes back unticked.
 */
export function keepTicks(
  next: ShoppingListItem[],
  current: ShoppingListItem[],
): ShoppingListItem[] {
  const ticked = new Set(current.filter((i) => i.checked).map(sameLine));
  return next.map((item) =>
    ticked.has(sameLine(item)) ? { ...item, checked: true } : item,
  );
}
