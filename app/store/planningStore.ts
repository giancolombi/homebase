// Saved planning records for the money dashboard (goals, budgets, planned
// costs, protection checklist, account settings, snapshots).
//
// Kept in its own persisted store so the dashboard also works in demo mode
// (no backend): with a family id every change is saved to the API; without
// one it stays in this browser.

import { create } from "zustand";
import { persist } from "zustand/middleware";

import { planning } from "@/lib/api";
import { generateId } from "@/lib/memberColors";
import { useFamilyStore } from "@/store/familyStore";
import type { PlanItem, PlanItemKind } from "@/types/planning";

interface PlanningState {
  /** The family these items belong to (null in demo mode). */
  familyId: string | null;
  items: PlanItem[];
  loading: boolean;
  /** Pull the family's saved records from the backend. */
  load: (familyId: string | null) => Promise<void>;
  add: <T extends object>(kind: PlanItemKind, data: T) => Promise<PlanItem<T>>;
  update: <T extends object>(id: string, data: T) => Promise<void>;
  remove: (id: string) => Promise<void>;
  /**
   * Save the one record of `kind` whose `data[keyField]` equals `keyValue`,
   * creating it if needed. Used for per-account and per-category records.
   */
  upsert: <T extends object>(
    kind: PlanItemKind,
    keyField: keyof T & string,
    data: T,
  ) => Promise<void>;
}

function currentFamilyId(): string | null {
  return useFamilyStore.getState().familyId;
}

export const usePlanningStore = create<PlanningState>()(
  persist(
    (set, get) => ({
      familyId: null,
      items: [],
      loading: false,

      load: async (familyId) => {
        // Never show one family's plan to another on a shared browser.
        if (get().familyId !== familyId) set({ familyId, items: [] });
        if (!familyId) return;
        set({ loading: true });
        try {
          const rows = await planning.list(familyId);
          set({
            items: rows.map((r) => ({
              id: r.id,
              kind: r.kind as PlanItemKind,
              data: r.data,
              createdAt: r.createdAt,
              updatedAt: r.updatedAt,
            })),
          });
        } finally {
          set({ loading: false });
        }
      },

      add: async (kind, data) => {
        const familyId = currentFamilyId();
        let item: PlanItem<typeof data>;
        if (familyId) {
          const created = await planning.create(familyId, kind, data);
          item = { id: created.id, kind, data, createdAt: created.createdAt };
        } else {
          item = { id: generateId(), kind, data };
        }
        set((s) => ({ items: [...s.items, item as PlanItem] }));
        return item;
      },

      update: async (id, data) => {
        const previous = get().items;
        set((s) => ({
          items: s.items.map((i) =>
            i.id === id ? { ...i, data: data as Record<string, unknown> } : i,
          ),
        }));
        const familyId = currentFamilyId();
        if (!familyId) return;
        try {
          await planning.update(familyId, id, data);
        } catch (err) {
          set({ items: previous });
          throw err;
        }
      },

      remove: async (id) => {
        const previous = get().items;
        set((s) => ({ items: s.items.filter((i) => i.id !== id) }));
        const familyId = currentFamilyId();
        if (!familyId) return;
        try {
          await planning.remove(familyId, id);
        } catch (err) {
          set({ items: previous });
          throw err;
        }
      },

      upsert: async (kind, keyField, data) => {
        const existing = get().items.find(
          (i) =>
            i.kind === kind &&
            (i.data as Record<string, unknown>)[keyField] ===
              (data as Record<string, unknown>)[keyField],
        );
        if (existing) await get().update(existing.id, data);
        else await get().add(kind, data);
      },
    }),
    {
      name: "homebase-planning-data",
      version: 1,
      partialize: (s) => ({ familyId: s.familyId, items: s.items }),
    },
  ),
);

/** The saved records of one kind, typed. */
export function itemsOfKind<T>(
  items: PlanItem[],
  kind: PlanItemKind,
): PlanItem<T>[] {
  return items.filter((i) => i.kind === kind) as unknown as PlanItem<T>[];
}
