import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { moneyYears } from "@/lib/api";

const KEY = "money-years";

/** The years looked back on, newest first. Off when no one is signed in. */
export function useMoneyYears(familyId: string | null) {
  return useQuery({
    queryKey: [KEY, familyId],
    queryFn: async () => (await moneyYears.list(familyId!)).years,
    enabled: !!familyId,
  });
}

/** Saves to the server first and re-reads afterwards. */
export function useMoneyYearActions(familyId: string | null) {
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: (input: { year: number; notes: string }) =>
      moneyYears.save(familyId!, input.year, input.notes),
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: [KEY, familyId] }),
  });
  return { save };
}
