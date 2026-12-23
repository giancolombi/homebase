import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { captures } from "@/lib/api";
import type { CaptureKind } from "@/types/capture";

const KEY = "captures";

/** Lines waiting for a yes. Off (and empty) when no one is signed in. */
export function useCaptures(familyId: string | null) {
  return useQuery({
    queryKey: [KEY, familyId],
    queryFn: async () => (await captures.list(familyId!)).captures,
    enabled: !!familyId,
  });
}

/**
 * Saves to the server first and re-reads afterwards, so the list never shows
 * a line that was not kept. Callers say so when a save fails.
 */
export function useCaptureActions(familyId: string | null) {
  const queryClient = useQueryClient();
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: [KEY, familyId] });

  const add = useMutation({
    mutationFn: (text: string) => captures.add(familyId!, text),
    onSuccess: refresh,
  });
  const close = useMutation({
    mutationFn: (input: {
      id: string;
      outcome: "approved" | "dismissed";
      became?: CaptureKind;
    }) => captures.close(familyId!, input.id, input.outcome, input.became),
    // Refresh on failure too: "already dealt with" means the list is stale.
    onSettled: refresh,
  });

  return { add, close };
}
