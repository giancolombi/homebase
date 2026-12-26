import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { annualPlans } from "@/lib/api";

const KEY = "annual-plans";

/** The years that were planned, newest first. Off when no one is signed in. */
export function useAnnualPlans(familyId: string | null) {
  return useQuery({
    queryKey: [KEY, familyId],
    queryFn: async () => (await annualPlans.list(familyId!)).plans,
    enabled: !!familyId,
  });
}

/** Saves to the server first and re-reads afterwards. */
export function useAnnualPlanActions(familyId: string | null) {
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: (input: { year: number; notes: string }) =>
      annualPlans.save(familyId!, input.year, input.notes),
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: [KEY, familyId] }),
  });
  return { save };
}
