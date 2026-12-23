import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { work } from "@/lib/api";
import type { WorkException, WorkHours } from "@/types/work";

const KEY = "work-schedule";

/** The family's work schedule. Off (and empty) when no one is signed in. */
export function useWorkSchedule(familyId: string | null) {
  return useQuery({
    queryKey: [KEY, familyId],
    queryFn: () => work.get(familyId!),
    enabled: !!familyId,
  });
}

/**
 * Saves to the server first and re-reads afterwards, so the screen never
 * shows a schedule that was not kept. Callers say so when a save fails.
 */
export function useWorkScheduleActions(familyId: string | null) {
  const queryClient = useQueryClient();
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: [KEY, familyId] });

  const saveHours = useMutation({
    mutationFn: (input: {
      memberId: string;
      days: Omit<WorkHours, "memberId">[];
    }) => work.saveHours(familyId!, input.memberId, input.days),
    onSuccess: refresh,
  });
  const addException = useMutation({
    mutationFn: (exception: Omit<WorkException, "id">) =>
      work.addException(familyId!, exception),
    onSuccess: refresh,
  });
  const removeException = useMutation({
    mutationFn: (id: string) => work.removeException(familyId!, id),
    onSuccess: refresh,
  });
  const confirm = useMutation({
    mutationFn: (input: { memberId: string; through: string }) =>
      work.confirm(familyId!, input.memberId, input.through),
    onSuccess: refresh,
  });

  return { saveHours, addException, removeException, confirm };
}
