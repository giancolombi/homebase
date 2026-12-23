import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { weeklySync } from "@/lib/api";

const KEY = "weekly-sync";

/** Recent weekly syncs, newest first. Off when no one is signed in. */
export function useWeeklySyncs(familyId: string | null) {
  return useQuery({
    queryKey: [KEY, familyId],
    queryFn: async () => (await weeklySync.list(familyId!)).syncs,
    enabled: !!familyId,
  });
}

/** Saves to the server first and re-reads afterwards. */
export function useWeeklySyncActions(familyId: string | null) {
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: (input: { weekStart: string; notes: string }) =>
      weeklySync.save(familyId!, input.weekStart, input.notes),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: [KEY, familyId] }),
  });
  return { save };
}
