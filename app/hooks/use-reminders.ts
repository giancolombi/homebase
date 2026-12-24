import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { reminders } from "@/lib/api";
import type { ReminderSettings } from "@/types/reminder";

const KEY = "reminders";

/** The signed-in adult's own reminders. Off when no one is signed in. */
export function useReminders(familyId: string | null) {
  return useQuery({
    queryKey: [KEY, familyId],
    queryFn: () => reminders.mine(familyId!),
    enabled: !!familyId,
  });
}

/** Saves to the server first and re-reads afterwards. */
export function useReminderActions(familyId: string | null) {
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: (input: { timeZone: string; settings: ReminderSettings }) =>
      reminders.save(familyId!, input.timeZone, input.settings),
    // The server answers with what it kept: show that straight away.
    onSuccess: (kept) => queryClient.setQueryData([KEY, familyId], kept),
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: [KEY, familyId] }),
  });
  const test = useMutation({
    mutationFn: () => reminders.test(familyId!),
  });
  return { save, test };
}
