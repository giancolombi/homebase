import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { contributions } from "@/lib/api";
import type { TrialAction } from "@/types/contribution";

const KEY = "contributions";

/** The family's trial and what was logged from a day on. Off when no one is
 *  signed in. */
export function useWhoDidWhat(familyId: string | null, from: string) {
  return useQuery({
    queryKey: [KEY, familyId, from],
    queryFn: () => contributions.list(familyId!, from),
    enabled: !!familyId,
  });
}

/** Saves to the server first and re-reads afterwards. */
export function useContributionActions(familyId: string | null) {
  const queryClient = useQueryClient();
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: [KEY, familyId] });

  const add = useMutation({
    mutationFn: (input: {
      day: string;
      label: string;
      areaId: string | null;
    }) => contributions.add(familyId!, input.day, input.label, input.areaId),
    onSettled: refresh,
  });
  const remove = useMutation({
    mutationFn: (id: string) => contributions.remove(familyId!, id),
    onSettled: refresh,
  });
  const trial = useMutation({
    mutationFn: (input: { action: TrialAction; day: string }) =>
      contributions.trial(familyId!, input.action, input.day),
    onSettled: refresh,
  });
  return { add, remove, trial };
}
