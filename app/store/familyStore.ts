import { create } from "zustand";
import { persist } from "zustand/middleware";
import type {
  FamilyData,
  FamilyMember,
  CalendarConnection,
  CalendarEvent,
  Task,
  TaskCategory,
  Recipe,
  MealPlanEntry,
  ShoppingListItem,
  BankAccount,
  Transaction,
} from "@/types/family";
import type {
  FoodLabRecipe,
  FoodLabRating,
  DietaryRestrictions,
  MemberDietaryMap,
} from "@/types/foodlab";
import { DEFAULT_DIETARY_RESTRICTIONS } from "@/types/foodlab";
import { foodlabToHomebaseRecipe } from "@/lib/foodlabParser";
import { push } from "@/lib/sync";
import { stampDone } from "@/lib/tasksDone";
import { withIds } from "@/lib/foodPrefs";

const initialState: FamilyData = {
  familyId: null,
  familyName: "",
  members: [],
  currentUserId: null,
  calendarConnections: [],
  events: [],
  taskCategories: [],
  tasks: [],
  recipes: [],
  mealPlan: [],
  shoppingList: [],
  bankAccounts: [],
  transactions: [],
  onboardingComplete: false,
  onboardingStep: 0,
  // FoodLab state
  foodlabRecipes: [] as FoodLabRecipe[],
  foodlabRatings: [] as FoodLabRating[],
  memberDietary: {} as MemberDietaryMap,
  foodlabLastSynced: null as string | null,
  foodPrefsShared: false,
};

interface FamilyStore extends FamilyData {
  setFamilyId: (id: string) => void;
  setFamilyName: (name: string) => void;
  setCurrentUserId: (id: string) => void;
  addMember: (member: FamilyMember) => void;
  removeMember: (id: string) => void;
  updateMember: (id: string, updates: Partial<FamilyMember>) => void;
  addCalendarConnection: (conn: CalendarConnection) => void;
  toggleCalendarConnection: (id: string) => void;
  completeOnboarding: () => void;
  resetOnboarding: () => void;
  setOnboardingStep: (step: number) => void;

  addEvent: (event: CalendarEvent) => void;
  updateEvent: (id: string, updates: Partial<CalendarEvent>) => void;
  deleteEvent: (id: string) => void;

  addTaskCategory: (cat: TaskCategory) => void;
  addTask: (task: Task) => void;
  updateTask: (id: string, updates: Partial<Task>) => void;
  deleteTask: (id: string) => void;

  addRecipe: (recipe: Recipe) => void;
  updateRecipe: (id: string, updates: Partial<Recipe>) => void;
  deleteRecipe: (id: string) => void;

  addMealPlanEntry: (entry: MealPlanEntry) => void;
  removeMealPlanEntry: (id: string) => void;

  updateShoppingList: (items: ShoppingListItem[]) => void;
  toggleShoppingItem: (id: string) => void;

  updateBankAccount: (id: string, updates: Partial<BankAccount>) => void;
  addBankAccount: (account: BankAccount) => void;
  removeBankAccount: (id: string) => void;
  updateTransaction: (id: string, updates: Partial<Transaction>) => void;

  // FoodLab
  setFoodlabRecipes: (recipes: FoodLabRecipe[]) => void;
  addFoodlabRating: (rating: FoodLabRating) => void;
  setMemberDietary: (
    memberId: string,
    restrictions: DietaryRestrictions,
  ) => void;
  setFoodlabLastSynced: (date: string) => void;
  importFoodlabToMeals: (recipe: FoodLabRecipe, memberId: string) => void;
  getRecipeVersionForMember: (
    recipe: FoodLabRecipe,
    memberId: string,
  ) => "veg" | "meat";

  // Helpers
  getCurrentUser: () => FamilyMember | undefined;
  getChildMembers: () => FamilyMember[];
}

export const useFamilyStore = create<FamilyStore>()(
  persist(
    (set, get) => ({
      ...initialState,

      setFamilyId: (id) => set({ familyId: id }),
      setFamilyName: (name) => set({ familyName: name }),
      setCurrentUserId: (id) => set({ currentUserId: id }),

      addMember: (member) =>
        set((s) => {
          const newMembers = [...s.members, member];
          // Auto-create a Homebase-managed calendar for children
          if (member.role === "child") {
            const homebaseCal: CalendarConnection = {
              id: `hb-${member.id}`,
              provider: "homebase",
              email: "",
              connected: true,
              memberId: member.id,
            };
            return {
              members: newMembers,
              calendarConnections: [...s.calendarConnections, homebaseCal],
            };
          }
          return { members: newMembers };
        }),

      removeMember: (id) => {
        set((s) => ({ members: s.members.filter((m) => m.id !== id) }));
        // Mirror to the backend — otherwise the next pull resurrects the
        // member from the server copy.
        push.member.remove(get().familyId, id);
      },

      updateMember: (id, updates) => {
        set((s) => ({
          members: s.members.map((m) =>
            m.id === id ? { ...m, ...updates } : m,
          ),
        }));
        push.member.update(get().familyId, id, updates);
      },

      addCalendarConnection: (conn) =>
        set((s) => ({ calendarConnections: [...s.calendarConnections, conn] })),

      toggleCalendarConnection: (id) =>
        set((s) => ({
          calendarConnections: s.calendarConnections.map((c) =>
            c.id === id ? { ...c, connected: !c.connected } : c,
          ),
        })),

      completeOnboarding: () => set({ onboardingComplete: true }),
      resetOnboarding: () =>
        set({ ...initialState, onboardingComplete: false }),
      setOnboardingStep: (step) => set({ onboardingStep: step }),

      addEvent: (event) => {
        set((s) => ({ events: [...s.events, event] }));
        push.event.create(get().familyId, event).then((created) => {
          if (!created || created.id === event.id) return;
          set((s) => ({
            events: s.events.map((e) =>
              e.id === event.id ? { ...e, id: created.id } : e,
            ),
          }));
        });
      },

      updateEvent: (id, updates) => {
        set((s) => ({
          events: s.events.map((e) => (e.id === id ? { ...e, ...updates } : e)),
        }));
        push.event.update(get().familyId, id, updates);
      },

      deleteEvent: (id) => {
        set((s) => ({ events: s.events.filter((e) => e.id !== id) }));
        push.event.remove(get().familyId, id);
      },

      // Create actions adopt the server-assigned id once the push resolves.
      // Without the remap, every follow-up update/delete in this session
      // targets the optimistic local id and silently 404s on the server.
      addTaskCategory: (cat) => {
        set((s) => ({ taskCategories: [...s.taskCategories, cat] }));
        push.task
          .createCategory(get().familyId, cat.name, cat.icon)
          .then((created) => {
            if (!created || created.id === cat.id) return;
            set((s) => ({
              taskCategories: s.taskCategories.map((c) =>
                c.id === cat.id ? { ...c, id: created.id } : c,
              ),
              tasks: s.tasks.map((t) =>
                t.categoryId === cat.id ? { ...t, categoryId: created.id } : t,
              ),
            }));
          });
      },

      addTask: (task) => {
        set((s) => ({ tasks: [...s.tasks, task] }));
        push.task.create(get().familyId, task).then((created) => {
          if (!created || created.id === task.id) return;
          set((s) => ({
            tasks: s.tasks.map((t) =>
              t.id === task.id ? { ...t, id: created.id } : t,
            ),
          }));
        });
      },

      updateTask: (id, updates) => {
        // Marking done shows who and when at once; the server keeps its own.
        const shown = stampDone(
          get().tasks.find((t) => t.id === id),
          updates,
          get().currentUserId,
          new Date().toISOString(),
        );
        set((s) => ({
          tasks: s.tasks.map((t) => (t.id === id ? { ...t, ...shown } : t)),
        }));
        push.task.update(get().familyId, id, updates);
      },

      deleteTask: (id) => {
        set((s) => ({ tasks: s.tasks.filter((t) => t.id !== id) }));
        push.task.remove(get().familyId, id);
      },

      addRecipe: (recipe) => {
        set((s) => ({ recipes: [...s.recipes, recipe] }));
        push.recipe.create(get().familyId, recipe).then((created) => {
          if (!created || created.id === recipe.id) return;
          set((s) => ({
            recipes: s.recipes.map((r) =>
              r.id === recipe.id ? { ...r, id: created.id } : r,
            ),
            mealPlan: s.mealPlan.map((e) =>
              e.recipeId === recipe.id ? { ...e, recipeId: created.id } : e,
            ),
          }));
        });
      },

      updateRecipe: (id, updates) => {
        set((s) => ({
          recipes: s.recipes.map((r) =>
            r.id === id ? { ...r, ...updates } : r,
          ),
        }));
        push.recipe.update(get().familyId, id, updates);
      },

      deleteRecipe: (id) => {
        set((s) => ({ recipes: s.recipes.filter((r) => r.id !== id) }));
        push.recipe.remove(get().familyId, id);
      },

      addMealPlanEntry: (entry) => {
        set((s) => ({ mealPlan: [...s.mealPlan, entry] }));
        push.mealPlan.add(get().familyId, entry).then((created) => {
          if (!created || created.id === entry.id) return;
          set((s) => ({
            mealPlan: s.mealPlan.map((e) =>
              e.id === entry.id ? { ...e, id: created.id } : e,
            ),
          }));
        });
      },

      removeMealPlanEntry: (id) => {
        set((s) => ({ mealPlan: s.mealPlan.filter((e) => e.id !== id) }));
        push.mealPlan.remove(get().familyId, id);
      },

      updateShoppingList: (items) => {
        set({ shoppingList: items });
        push.shopping.replace(get().familyId, items).then((serverItems) => {
          // Replace re-inserts every row, so all ids change. Adopt them
          // positionally (the server inserts in request order).
          if (!serverItems || serverItems.length !== items.length) return;
          const idMap = new Map(
            items.map((item, i) => [item.id, serverItems[i].id]),
          );
          set((s) => ({
            shoppingList: s.shoppingList.map((item) =>
              idMap.has(item.id) ? { ...item, id: idMap.get(item.id)! } : item,
            ),
          }));
        });
      },

      toggleShoppingItem: (id) => {
        const next = get().shoppingList.map((i) =>
          i.id === id ? { ...i, checked: !i.checked } : i,
        );
        set({ shoppingList: next });
        const updated = next.find((i) => i.id === id);
        if (updated) push.shopping.toggle(get().familyId, id, updated.checked);
      },

      updateBankAccount: (id, updates) => {
        set((s) => ({
          bankAccounts: s.bankAccounts.map((a) =>
            a.id === id ? { ...a, ...updates } : a,
          ),
        }));
        push.bankAccount.update(get().familyId, id, updates);
      },

      addBankAccount: (account) => {
        set((s) => ({ bankAccounts: [...s.bankAccounts, account] }));
        push.bankAccount.create(get().familyId, account).then((created) => {
          if (!created || created.id === account.id) return;
          set((s) => ({
            bankAccounts: s.bankAccounts.map((a) =>
              a.id === account.id ? { ...a, id: created.id } : a,
            ),
            transactions: s.transactions.map((t) =>
              t.accountId === account.id ? { ...t, accountId: created.id } : t,
            ),
          }));
        });
      },

      removeBankAccount: (id) => {
        set((s) => ({
          bankAccounts: s.bankAccounts.filter((a) => a.id !== id),
        }));
        push.bankAccount.remove(get().familyId, id);
      },

      updateTransaction: (id, updates) => {
        set((s) => ({
          transactions: s.transactions.map((t) =>
            t.id === id ? { ...t, ...updates } : t,
          ),
        }));
        push.transaction.update(get().familyId, id, updates);
      },

      // FoodLab actions
      setFoodlabRecipes: (recipes) => set({ foodlabRecipes: recipes }),

      addFoodlabRating: (rating) => {
        const [kept] = withIds([rating]);
        set((s) => ({ foodlabRatings: [...s.foodlabRatings, kept] }));
        push.food.addRating(get().familyId, kept);
      },

      setMemberDietary: (memberId, restrictions) => {
        set((s) => ({
          memberDietary: { ...s.memberDietary, [memberId]: restrictions },
        }));
        push.food.saveDietary(get().familyId, memberId, restrictions);
      },

      setFoodlabLastSynced: (date) => set({ foodlabLastSynced: date }),

      importFoodlabToMeals: (recipe, memberId) => {
        const state = get();
        const version = state.getRecipeVersionForMember(recipe, memberId);
        const homebaseRecipe = foodlabToHomebaseRecipe(recipe, version);
        // Only add if not already imported. Match on title as well as id —
        // after a server sync the imported copy carries a server id, not the
        // deterministic foodlab one.
        const exists = state.recipes.some(
          (r) => r.id === homebaseRecipe.id || r.title === homebaseRecipe.title,
        );
        if (!exists) {
          // Route through addRecipe so the import is pushed to the backend
          // like any other recipe instead of living only in this browser.
          get().addRecipe(homebaseRecipe);
        }
      },

      getRecipeVersionForMember: (recipe, memberId) => {
        const state = get();
        const restrictions =
          state.memberDietary[memberId] || DEFAULT_DIETARY_RESTRICTIONS;
        // If member is vegetarian (noMeat), use veg version
        if (restrictions.noMeat) return "veg";
        // Otherwise use meat version
        return "meat";
      },

      getCurrentUser: () => {
        const state = get();
        return state.members.find((m) => m.id === state.currentUserId);
      },

      getChildMembers: () => {
        return get().members.filter((m) => m.role === "child");
      },
    }),
    {
      name: "homebase-family-data",
      // Bump `version` whenever the persisted shape changes and translate
      // the old shape here — otherwise users carry stale localStorage
      // structures across deploys indefinitely.
      version: 1,
      migrate: (persistedState) => {
        const state = persistedState as FamilyStore;
        // v0 → v1: FoodLab recipes used to persist their full source
        // markdown in a `raw` field — drop it to free localStorage quota.
        if (Array.isArray(state.foodlabRecipes)) {
          state.foodlabRecipes = state.foodlabRecipes.map((recipe) => {
            const { raw: _raw, ...rest } = recipe as FoodLabRecipe & {
              raw?: string;
            };
            return rest;
          });
        }
        return state;
      },
    },
  ),
);
