import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { goals } from "@/lib/api";
import type { GoalDraft, Quarter } from "@/types/goal";

const KEY = "goals";

/** A year's goals and reviews. Off when no one is signed in. */
export function useGoals(familyId: string | null, year: number) {
  return useQuery({
    queryKey: [KEY, familyId, year],
    queryFn: () => goals.list(familyId!, year),
    enabled: !!familyId,
  });
}

/**
 * Saves to the server first and re-reads afterwards, so the screen never
 * shows a goal that was not kept. Callers say so when a save fails.
 */
export function useGoalActions(familyId: string | null) {
  const queryClient = useQueryClient();
  // Every year on screen: a review shows up in two of them.
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: [KEY, familyId] });

  const add = useMutation({
    mutationFn: (goal: GoalDraft) => goals.add(familyId!, goal),
    onSettled: refresh,
  });
  const update = useMutation({
    mutationFn: (input: { id: string; goal: GoalDraft }) =>
      goals.update(familyId!, input.id, input.goal),
    onSettled: refresh,
  });
  const remove = useMutation({
    mutationFn: (id: string) => goals.remove(familyId!, id),
    onSettled: refresh,
  });
  const saveReview = useMutation({
    mutationFn: (input: Quarter & { notes: string }) =>
      goals.saveReview(familyId!, input, input.notes),
    onSettled: refresh,
  });

  return { add, update, remove, saveReview };
}
