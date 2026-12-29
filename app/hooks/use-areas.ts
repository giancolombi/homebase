import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { areas } from "@/lib/api";
import type { AreaDraft } from "@/types/area";

const KEY = "areas";

/** The family's areas. Off (and empty) when no one is signed in. */
export function useAreas(familyId: string | null) {
  return useQuery({
    queryKey: [KEY, familyId],
    queryFn: async () => (await areas.list(familyId!)).areas,
    enabled: !!familyId,
  });
}

/**
 * Saves to the server first and re-reads afterwards, so the screen never
 * shows an area that was not kept. Callers say so when a save fails.
 */
export function useAreaActions(familyId: string | null) {
  const queryClient = useQueryClient();
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: [KEY, familyId] });

  const add = useMutation({
    mutationFn: (area: AreaDraft) => areas.add(familyId!, area),
    onSuccess: refresh,
  });
  const update = useMutation({
    mutationFn: (input: { id: string; area: AreaDraft }) =>
      areas.update(familyId!, input.id, input.area),
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: (id: string) => areas.remove(familyId!, id),
    onSuccess: refresh,
  });

  const addAway = useMutation({
    mutationFn: (input: { areaId: string; startsOn: string; endsOn: string }) =>
      areas.addAway(familyId!, input.areaId, input.startsOn, input.endsOn),
    onSuccess: refresh,
  });
  const removeAway = useMutation({
    mutationFn: (input: { areaId: string; awayId: string }) =>
      areas.removeAway(familyId!, input.areaId, input.awayId),
    onSuccess: refresh,
  });

  return { add, update, remove, addAway, removeAway };
}
