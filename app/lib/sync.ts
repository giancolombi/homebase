// Backend sync layer. The Zustand store is the in-memory source of truth;
// these helpers hydrate the store from the backend on load and mirror local
// mutations to the backend as fire-and-forget side effects.

import { toast } from "@/hooks/use-toast";
import { calendar, tasks, meals, finance, family, food } from "./api";
import {
  dietaryToSend,
  dietaryToShow,
  ratingsToSend,
  ratingsToShow,
  withIds,
} from "./foodPrefs";
import type {
  TaskResponse,
  TaskCategoryResponse,
  RecipeResponse,
  MealPlanResponse,
  ShoppingItemResponse,
  BankAccountResponse,
  FoodRatingResponse,
} from "./api";
import type {
  FamilyData,
  FamilyMember,
  CalendarConnection,
  CalendarEvent,
  MemberRole,
  Task,
  Recipe,
  MealPlanEntry,
  ShoppingListItem,
  BankAccount,
  Transaction,
} from "@/types/family";
import type { DietaryRestrictions, FoodLabRating } from "@/types/foodlab";

// Homebase events are pulled for this window around "now". Wide enough that
// anything a family realistically plans is covered; synced external events
// have their own (server-side) window.
const EVENT_PULL_PAST_DAYS = 180;
const EVENT_PULL_FUTURE_DAYS = 400;

function isoDaysFromNow(days: number): string {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000)
    .toISOString()
    .split("T")[0];
}

type StorePatch = Partial<FamilyData>;
type ApplyFn = (patch: StorePatch) => void;

/**
 * Pull every backend-backed domain for this family and apply to the store.
 * Called once after auth resolves with a familyId. Errors are logged but
 * don't surface — if sync is down, users still see whatever is persisted in
 * localStorage.
 *
 * `currentUserEmail` is used to identify which DB family_member row is the
 * current user (their member.email matches the auth user's email). Without
 * it, currentUserId stays whatever localStorage had — empty on a fresh
 * browser, which makes Settings/Calendar look blank.
 */
export async function pullAllData(
  familyId: string,
  apply: ApplyFn,
  currentUserEmail?: string | null,
): Promise<void> {
  // Per-domain failures degrade gracefully (that domain keeps its local
  // state) but must not be silent — an invisible pull failure looks exactly
  // like "my data vanished" to whoever debugs it later.
  const logged = (label: string) => (err: unknown) => {
    console.warn(`Sync pull ${label} failed:`, err);
    return null;
  };

  try {
    const [
      memberList,
      taskList,
      categoryList,
      recipeList,
      planList,
      shoppingList,
      accountList,
      transactionList,
      eventList,
    ] = await Promise.all([
      family.getMembers(familyId).catch(logged("members")),
      tasks.list(familyId).catch(logged("tasks")),
      tasks.listCategories(familyId).catch(logged("taskCategories")),
      meals.listRecipes(familyId).catch(logged("recipes")),
      meals.listPlan(familyId).catch(logged("mealPlan")),
      meals.listShopping(familyId).catch(logged("shoppingList")),
      finance.listAccounts(familyId).catch(logged("bankAccounts")),
      finance.listTransactions(familyId).catch(logged("transactions")),
      calendar
        .getEvents(
          familyId,
          isoDaysFromNow(-EVENT_PULL_PAST_DAYS),
          isoDaysFromNow(EVENT_PULL_FUTURE_DAYS),
        )
        .catch(logged("events")),
    ]);

    const patch: StorePatch = {};

    if (memberList) {
      const members: FamilyMember[] = memberList.map((m) => ({
        id: m.id,
        name: m.name,
        role: (m.role as MemberRole) ?? "adult",
        email: m.email ?? undefined,
        colorIndex: m.colorIndex ?? 0,
        isCurrentUser: false,
        inviteStatus:
          (m.inviteStatus as "pending" | "accepted" | undefined) ?? undefined,
      }));

      // Find current user by email match (the only stable cross-device key).
      let currentUserId: string | null = null;
      if (currentUserEmail) {
        const me = members.find(
          (m) => m.email?.toLowerCase() === currentUserEmail.toLowerCase(),
        );
        if (me) {
          me.isCurrentUser = true;
          currentUserId = me.id;
        }
      }

      // Children get a Homebase-managed pseudo-connection (matches
      // familyStore.addMember). Without this, the calendar UI's "Children's
      // calendars" section won't render the green Homebase badge.
      const calendarConnections: CalendarConnection[] = members
        .filter((m) => m.role === "child")
        .map((m) => ({
          id: `hb-${m.id}`,
          provider: "homebase",
          email: "",
          connected: true,
          memberId: m.id,
        }));

      patch.members = members;
      if (currentUserId) patch.currentUserId = currentUserId;
      patch.calendarConnections = calendarConnections;
    }
    if (taskList) {
      patch.tasks = taskList.map((t) => ({
        id: t.id,
        title: t.title,
        description: t.description ?? undefined,
        categoryId: t.categoryId ?? "",
        assignedTo: t.assignedTo,
        deadline: t.deadline ?? undefined,
        deadlineTime: t.deadlineTime ?? undefined,
        recurrence: t.recurrence,
        status: t.status,
        createdAt: t.createdAt,
        completedAt: t.completedAt ?? undefined,
        completedBy: t.completedBy ?? undefined,
      }));
    }
    if (categoryList) {
      patch.taskCategories = categoryList.map((c) => ({
        id: c.id,
        name: c.name,
        icon: c.icon ?? undefined,
      }));
    }
    if (recipeList) {
      patch.recipes = recipeList.map((r) => ({
        id: r.id,
        title: r.title,
        description: r.description ?? undefined,
        prepTime: r.prepTime ?? undefined,
        cookTime: r.cookTime ?? undefined,
        servings: r.servings ?? undefined,
        ingredients: (r.ingredients ?? []) as Recipe["ingredients"],
        steps: r.steps ?? [],
        imageUrl: r.imageUrl ?? undefined,
        tags: r.tags ?? [],
        sourceUrl: r.sourceUrl ?? undefined,
      }));
    }
    if (planList) {
      patch.mealPlan = planList.map((p) => ({
        id: p.id,
        date: p.date,
        mealType: p.mealType,
        recipeId: p.recipeId,
      }));
    }
    if (shoppingList) {
      patch.shoppingList = shoppingList.map((i) => ({
        id: i.id,
        name: i.name,
        amount: i.amount,
        unit: i.unit,
        category: i.category,
        checked: i.checked,
      }));
    }
    if (accountList) {
      patch.bankAccounts = accountList.map((a) => ({
        id: a.id,
        name: a.name,
        institution: a.institution,
        balance: a.balance,
        isFeatured: a.isFeatured,
        savingsGoal: a.savingsGoal,
        monthlyBalances: a.monthlyBalances ?? [],
        accountType: a.accountType,
        accountSubtype: a.accountSubtype,
        mask: a.mask,
        plaidLinked: a.plaidLinked,
        interestRate: a.interestRate,
        minimumPayment: a.minimumPayment,
      }));
    }
    if (transactionList) {
      patch.transactions = transactionList.map((t) => ({
        id: t.id,
        accountId: t.accountId,
        description: t.description,
        amount: t.amount,
        date: t.date,
        category: t.category,
        categoryDetailed: t.categoryDetailed,
        merchantName: t.merchantName,
        pending: t.pending,
      }));
    }
    if (eventList) {
      // Only Homebase-authored events live in the store — synced external
      // events are fetched per-view by useCalendarEvents.
      patch.events = eventList
        .filter((e) => e.source === "homebase")
        .map((e) => ({
          id: e.id,
          title: e.title,
          description: e.description ?? undefined,
          date: e.date,
          startTime: e.startTime,
          endTime: e.endTime,
          memberId: e.memberId,
          recurrence: (e.recurrence ?? "none") as CalendarEvent["recurrence"],
          source: "homebase" as const,
        }));
    }

    apply(patch);
  } catch (err) {
    console.warn("Initial sync failed; continuing with local state:", err);
  }
}

function toRating(r: FoodRatingResponse): FoodLabRating {
  return {
    id: r.id,
    dish: r.dish,
    rating: r.rating,
    version: r.version,
    memberId: r.memberId ?? undefined,
    notes: r.notes,
    date: r.date,
  };
}

/**
 * Food restrictions and recipe ratings used to live in one browser each. This
 * sends what this browser holds that the family's copy does not, then shows
 * the family's copy. Nothing this browser held is dropped: a restriction set
 * on either phone stays on, and every rating is kept.
 *
 * If any step fails the browser keeps what it had and tries again next time.
 */
export async function shareFoodPrefs(
  familyId: string,
  read: () => Pick<
    FamilyData,
    "memberDietary" | "foodlabRatings" | "foodPrefsShared"
  >,
  apply: ApplyFn,
): Promise<void> {
  try {
    const family = await food.get(familyId);

    // Ids first and kept, so a send that is cut off can be repeated safely.
    const mine = withIds(read().foodlabRatings);
    apply({ foodlabRatings: mine });
    const unsent = ratingsToSend(mine, family.ratings.map(toRating));
    const ratings = unsent.length
      ? (await food.addRatings(familyId, unsent)).ratings
      : family.ratings;

    const here = read();
    const send = dietaryToSend(
      here.memberDietary,
      family.dietary,
      here.foodPrefsShared,
    );
    const dietary = Object.keys(send).length
      ? (await food.saveDietary(familyId, send)).dietary
      : family.dietary;

    apply({
      foodlabRatings: ratingsToShow(
        read().foodlabRatings,
        ratings.map(toRating),
      ),
      memberDietary: dietaryToShow(read().memberDietary, dietary),
      foodPrefsShared: true,
    });
  } catch (err) {
    console.warn("Sync food settings failed; keeping what is here:", err);
  }
}

// ---- Fire-and-forget push helpers ----
//
// The store has already updated the UI optimistically. A failed save does not
// break the interaction, but it is never silent: the screen shows a change the
// server does not have, so we say so. Mutations against a null familyId
// (pre-onboarding) are skipped.
//
// Create helpers resolve with the server's response (or null on skip/error)
// so the store can adopt the server-assigned id — without that, every
// follow-up update/delete in the same session targets the local id and 404s.

function shouldSync(familyId: string | null | undefined): familyId is string {
  return !!familyId;
}

function notSaved(err: unknown, label: string): null {
  console.warn(`Sync ${label} failed:`, err);
  toast({
    variant: "destructive",
    title: "Not saved",
    description:
      "Homebase could not save that change, so it will be gone after a reload. Check your connection and try again.",
  });
  return null;
}

export const push = {
  event: {
    create: (
      familyId: string | null,
      event: CalendarEvent,
    ): Promise<{ id: string } | null> => {
      if (!shouldSync(familyId)) return Promise.resolve(null);
      return calendar
        .createEvent(familyId, {
          memberId: event.memberId,
          title: event.title,
          description: event.description ?? null,
          date: event.date,
          startTime: event.startTime,
          endTime: event.endTime,
          recurrence: event.recurrence ?? "none",
        })
        .catch((e) => notSaved(e, "event.create"));
    },
    update: (
      familyId: string | null,
      id: string,
      updates: Partial<CalendarEvent>,
    ) => {
      if (!shouldSync(familyId)) return;
      calendar
        .updateEvent(familyId, id, {
          title: updates.title,
          // Present but empty means it was cleared on purpose: send null,
          // because JSON drops undefined and the server would keep the text.
          description:
            "description" in updates
              ? (updates.description ?? null)
              : undefined,
          date: updates.date,
          startTime: updates.startTime,
          endTime: updates.endTime,
          recurrence: updates.recurrence,
          memberId: updates.memberId,
        })
        .catch((e) => notSaved(e, "event.update"));
    },
    remove: (familyId: string | null, id: string) => {
      if (!shouldSync(familyId)) return;
      calendar
        .deleteEvent(familyId, id)
        .catch((e) => notSaved(e, "event.remove"));
    },
  },
  member: {
    update: (
      familyId: string | null,
      id: string,
      updates: Partial<FamilyMember>,
    ) => {
      if (!shouldSync(familyId)) return;
      // Only profile fields the backend accepts; email/role are identity
      // keys and are not editable through this path.
      const payload: {
        name?: string;
        colorIndex?: number;
        avatarUrl?: string | null;
      } = {};
      if (updates.name !== undefined) payload.name = updates.name;
      if (updates.colorIndex !== undefined)
        payload.colorIndex = updates.colorIndex;
      if (updates.avatar !== undefined) payload.avatarUrl = updates.avatar;
      if (Object.keys(payload).length === 0) return;
      family
        .updateMember(id, payload)
        .catch((e) => notSaved(e, "member.update"));
    },
    remove: (familyId: string | null, id: string) => {
      if (!shouldSync(familyId)) return;
      family.removeMember(id).catch((e) => notSaved(e, "member.remove"));
    },
  },
  task: {
    create: (
      familyId: string | null,
      task: Task,
    ): Promise<TaskResponse | null> => {
      if (!shouldSync(familyId)) return Promise.resolve(null);
      return tasks
        .create(familyId, {
          title: task.title,
          description: task.description ?? null,
          categoryId: task.categoryId || null,
          deadline: task.deadline ?? null,
          deadlineTime: task.deadlineTime ?? null,
          recurrence: task.recurrence ?? "none",
          status: task.status ?? "todo",
          assignedTo: task.assignedTo ?? [],
        })
        .catch((e) => notSaved(e, "task.create"));
    },
    update: (familyId: string | null, id: string, updates: Partial<Task>) => {
      if (!shouldSync(familyId)) return;
      // A field that is present but empty was cleared on purpose. JSON drops
      // undefined, so send null or the server keeps the old value.
      const cleared = (key: "description" | "deadline" | "deadlineTime") =>
        key in updates ? (updates[key] ?? null) : undefined;
      // Who finished it and when are the server's to keep, not ours to send.
      const {
        completedAt: _completedAt,
        completedBy: _completedBy,
        ...fields
      } = updates;
      tasks
        .update(familyId, id, {
          ...fields,
          categoryId: updates.categoryId ?? undefined,
          description: cleared("description"),
          deadline: cleared("deadline"),
          deadlineTime: cleared("deadlineTime"),
        })
        .catch((e) => notSaved(e, "task.update"));
    },
    remove: (familyId: string | null, id: string) => {
      if (!shouldSync(familyId)) return;
      tasks.remove(familyId, id).catch((e) => notSaved(e, "task.remove"));
    },
    createCategory: (
      familyId: string | null,
      name: string,
      icon?: string,
    ): Promise<TaskCategoryResponse | null> => {
      if (!shouldSync(familyId)) return Promise.resolve(null);
      return tasks
        .createCategory(familyId, name, icon)
        .catch((e) => notSaved(e, "task.createCategory"));
    },
  },
  recipe: {
    create: (
      familyId: string | null,
      r: Recipe,
    ): Promise<RecipeResponse | null> => {
      if (!shouldSync(familyId)) return Promise.resolve(null);
      return meals
        .createRecipe(familyId, {
          title: r.title,
          description: r.description ?? null,
          prepTime: r.prepTime ?? null,
          cookTime: r.cookTime ?? null,
          servings: r.servings ?? null,
          imageUrl: r.imageUrl ?? null,
          sourceUrl: r.sourceUrl ?? null,
          tags: r.tags ?? [],
          ingredients: r.ingredients ?? [],
          steps: r.steps ?? [],
        })
        .catch((e) => notSaved(e, "recipe.create"));
    },
    update: (familyId: string | null, id: string, updates: Partial<Recipe>) => {
      if (!shouldSync(familyId)) return;
      meals
        .updateRecipe(familyId, id, updates)
        .catch((e) => notSaved(e, "recipe.update"));
    },
    remove: (familyId: string | null, id: string) => {
      if (!shouldSync(familyId)) return;
      meals
        .removeRecipe(familyId, id)
        .catch((e) => notSaved(e, "recipe.remove"));
    },
  },
  mealPlan: {
    add: (
      familyId: string | null,
      entry: MealPlanEntry,
    ): Promise<MealPlanResponse | null> => {
      if (!shouldSync(familyId)) return Promise.resolve(null);
      return meals
        .addPlanEntry(familyId, {
          recipeId: entry.recipeId,
          date: entry.date,
          mealType: entry.mealType,
        })
        .catch((e) => notSaved(e, "mealPlan.add"));
    },
    remove: (familyId: string | null, id: string) => {
      if (!shouldSync(familyId)) return;
      meals
        .removePlanEntry(familyId, id)
        .catch((e) => notSaved(e, "mealPlan.remove"));
    },
  },
  shopping: {
    replace: (
      familyId: string | null,
      items: ShoppingListItem[],
    ): Promise<ShoppingItemResponse[] | null> => {
      if (!shouldSync(familyId)) return Promise.resolve(null);
      return meals
        .replaceShopping(
          familyId,
          items.map((i) => ({
            name: i.name,
            amount: i.amount,
            unit: i.unit,
            category: i.category,
            checked: i.checked,
          })),
        )
        .then((r) => r.items)
        .catch((e) => notSaved(e, "shopping.replace"));
    },
    toggle: (familyId: string | null, id: string, checked: boolean) => {
      if (!shouldSync(familyId)) return;
      meals
        .toggleShopping(familyId, id, checked)
        .catch((e) => notSaved(e, "shopping.toggle"));
    },
  },
  food: {
    saveDietary: (
      familyId: string | null,
      memberId: string,
      restrictions: DietaryRestrictions,
    ) => {
      if (!shouldSync(familyId)) return;
      food
        .saveDietary(familyId, { [memberId]: restrictions })
        .catch((e) => notSaved(e, "food.saveDietary"));
    },
    addRating: (familyId: string | null, rating: FoodLabRating) => {
      if (!shouldSync(familyId)) return;
      food
        .addRatings(familyId, [rating])
        .catch((e) => notSaved(e, "food.addRating"));
    },
  },
  bankAccount: {
    create: (
      familyId: string | null,
      a: BankAccount,
    ): Promise<BankAccountResponse | null> => {
      if (!shouldSync(familyId)) return Promise.resolve(null);
      return finance
        .createAccount(familyId, {
          name: a.name,
          institution: a.institution,
          balance: a.balance ?? 0,
          isFeatured: a.isFeatured ?? false,
          savingsGoal: a.savingsGoal,
          monthlyBalances: a.monthlyBalances ?? [],
        })
        .catch((e) => notSaved(e, "account.create"));
    },
    update: (
      familyId: string | null,
      id: string,
      updates: Partial<BankAccount>,
    ) => {
      if (!shouldSync(familyId)) return;
      finance
        .updateAccount(familyId, id, updates)
        .catch((e) => notSaved(e, "account.update"));
    },
    remove: (familyId: string | null, id: string) => {
      if (!shouldSync(familyId)) return;
      finance
        .removeAccount(familyId, id)
        .catch((e) => notSaved(e, "account.remove"));
    },
  },
  transaction: {
    update: (
      familyId: string | null,
      id: string,
      updates: Partial<Transaction>,
    ) => {
      if (!shouldSync(familyId)) return;
      finance
        .updateTransaction(familyId, id, updates)
        .catch((e) => notSaved(e, "transaction.update"));
    },
  },
};
