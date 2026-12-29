import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { moneyDates } from "@/lib/api";
import type { MoneyNumbers } from "@/types/moneyDate";

const KEY = "money-dates";

/** Recent money dates, newest first. Off when no one is signed in. */
export function useMoneyDates(familyId: string | null) {
  return useQuery({
    queryKey: [KEY, familyId],
    queryFn: async () => (await moneyDates.list(familyId!)).dates,
    enabled: !!familyId,
  });
}

/** One year's money dates, and the one for the December before. */
export function useMoneyDatesOf(familyId: string | null, year: number) {
  return useQuery({
    queryKey: [KEY, familyId, year],
    queryFn: async () => (await moneyDates.listYear(familyId!, year)).dates,
    enabled: !!familyId,
  });
}

/** Saves to the server first and re-reads afterwards. */
export function useMoneyDateActions(familyId: string | null) {
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: (input: {
      month: string;
      notes: string;
      numbers: MoneyNumbers;
    }) => moneyDates.save(familyId!, input.month, input.notes, input.numbers),
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: [KEY, familyId] }),
  });
  return { save };
}
