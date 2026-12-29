import type { Area, AreaDraft, HelpAway } from "@/types/area";
import type { Capture, CaptureKind } from "@/types/capture";
import type {
  Contribution,
  ContributionTrial,
  TrialAction,
  WhoDidWhat,
} from "@/types/contribution";
import type {
  Goal,
  GoalDraft,
  GoalsForYear,
  Quarter,
  QuarterlyReview,
} from "@/types/goal";
import type { MoneyDate, MoneyNumbers } from "@/types/moneyDate";
import type { AnnualPlan } from "@/types/annualPlan";
import type { MoneyYear } from "@/types/moneyYear";
import type { MyReminders, ReminderSettings } from "@/types/reminder";
import type { ServerCopy } from "@/lib/exportFile";
import type { WeeklySync } from "@/types/weeklySync";
import type { WorkException, WorkHours, WorkSchedule } from "@/types/work";

// API client — replaces Supabase client
// All requests go to /api/* which Vite proxies to the Express server in dev

const TOKEN_KEY = "homebase-auth-token";

// Base URL for /api/* requests.
//
// Web (production + dev): relative paths resolve against the current origin
// (gethomebase.dev in prod, localhost:8080 in dev with the Vite proxy).
//
// iOS Capacitor: the WebView origin is `capacitor://localhost`, so relative
// `/api/...` URLs would 404. setApiBaseUrl() is called from capacitorBoot
// at app start to point fetch() at https://gethomebase.dev. Pulled out into
// a setter rather than a build-time env var so the same dist/ bundle works
// both as the live web app and as the iOS WebView payload.
let apiBaseUrl = "";

export function setApiBaseUrl(url: string) {
  apiBaseUrl = url.replace(/\/$/, "");
}

export function getApiBaseUrl(): string {
  return apiBaseUrl;
}

export interface AuthUser {
  id: string;
  email: string;
  full_name: string | null;
  familyId?: string | null;
  familyName?: string | null;
  onboardingComplete?: boolean;
}

// Pluggable token storage. The web build reads/writes localStorage; the iOS
// (Capacitor) build can swap in a Keychain-backed adapter at boot time so
// the JWT lands in Secure Enclave-backed storage instead of the WebView.
export interface TokenStorage {
  get(): string | null;
  set(token: string): void;
  clear(): void;
}

const localStorageTokenStorage: TokenStorage = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (token) => localStorage.setItem(TOKEN_KEY, token),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

let tokenStorage: TokenStorage = localStorageTokenStorage;

export function setTokenStorage(impl: TokenStorage) {
  tokenStorage = impl;
}

function getToken(): string | null {
  return tokenStorage.get();
}

function setToken(token: string) {
  tokenStorage.set(token);
}

function clearToken() {
  tokenStorage.clear();
}

// Thrown for non-2xx responses. Carries the HTTP status so callers can tell
// "session is dead" (401) apart from "server hiccup / offline" (5xx, network
// errors) — only the former should ever clear the stored token.
export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

// Registered by AuthContext: called when an authenticated request comes back
// 401 mid-session (expired/revoked token) so the app can route to sign-in
// instead of silently failing every call until the next reload.
let onUnauthorized: (() => void) | null = null;

export function setOnUnauthorized(handler: (() => void) | null) {
  onUnauthorized = handler;
}

// Build an encoded query string; skips undefined/null values.
function qs(params: Record<string, string | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value != null) search.set(key, value);
  }
  return search.toString();
}

const REQUEST_TIMEOUT_MS = 15_000;

async function request<T = unknown>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string>),
  };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  // Prefix the absolute base URL when one is configured (Capacitor iOS).
  // On web, apiBaseUrl is "" so the path stays relative.
  const url = path.startsWith("http") ? path : `${apiBaseUrl}${path}`;
  const res = await fetch(url, {
    ...options,
    headers,
    // Don't let requests hang forever on flaky mobile networks — a stuck
    // fetch leaves spinners spinning with no way to recover.
    signal: options.signal ?? AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  const data = await res.json().catch(() => null);

  if (!res.ok) {
    // A 401 on an authenticated, non-auth-flow request means the session is
    // dead. Auth-flow endpoints are excluded: a wrong password on signin
    // must not sign out the current user.
    if (res.status === 401 && token && !path.startsWith("/api/auth/")) {
      clearToken();
      onUnauthorized?.();
    }
    const message = data?.error || res.statusText || "Request failed";
    throw new ApiError(message, res.status);
  }

  return data as T;
}

// ---- Auth API ----

export const auth = {
  async signUp(email: string, password: string, fullName?: string) {
    const data = await request<{ user: AuthUser; token: string }>(
      "/api/auth/signup",
      {
        method: "POST",
        body: JSON.stringify({ email, password, full_name: fullName }),
      },
    );
    setToken(data.token);
    return data;
  },

  async signIn(email: string, password: string) {
    const data = await request<{ user: AuthUser; token: string }>(
      "/api/auth/signin",
      {
        method: "POST",
        body: JSON.stringify({ email, password }),
      },
    );
    setToken(data.token);
    return data;
  },

  async getSession(): Promise<{ user: AuthUser } | null> {
    const token = getToken();
    if (!token) return null;
    try {
      return await request<{ user: AuthUser }>("/api/auth/me");
    } catch (err) {
      // Only discard the token when the server explicitly rejected it.
      // Network failures and 5xx are transient — wiping the token here
      // would permanently sign the user out (including the iOS Keychain)
      // just because the app launched offline.
      if (
        err instanceof ApiError &&
        (err.status === 401 || err.status === 403)
      ) {
        clearToken();
      }
      return null;
    }
  },

  async signOut() {
    clearToken();
  },

  async requestPasswordReset(email: string) {
    return request<{ message: string; resetToken?: string }>(
      "/api/auth/request-reset",
      {
        method: "POST",
        body: JSON.stringify({ email }),
      },
    );
  },

  async resetPassword(token: string, password: string) {
    return request<{ message: string }>("/api/auth/reset-password", {
      method: "POST",
      body: JSON.stringify({ token, password }),
    });
  },

  async updatePassword(currentPassword: string, password: string) {
    return request<{ message: string }>("/api/auth/update-password", {
      method: "POST",
      body: JSON.stringify({ currentPassword, password }),
    });
  },

  /** Check if a token is stored */
  hasToken(): boolean {
    return !!getToken();
  },
};

// ---- Onboarding API ----

export interface OnboardingPayload {
  profile: {
    display_name: string;
    color_index: number;
  };
  familyName: string;
  members: Array<{
    local_id: string;
    name: string;
    role: string;
    email?: string;
    color_index: number;
    is_owner: boolean;
  }>;
  calendarConnections: Array<{
    member_id: string;
    provider: string;
    email?: string;
    connected: boolean;
  }>;
}

export const onboarding = {
  async complete(payload: OnboardingPayload) {
    return request<{
      familyId: string;
      ownerMemberId: string;
      memberIdMap: Record<string, string>;
    }>("/api/onboarding/complete", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  async finish() {
    return request<{ ok: true }>("/api/onboarding/finish", {
      method: "POST",
    });
  },
};

// ---- Calendar API ----

export interface CalendarConnectionResponse {
  id: string;
  memberId: string;
  provider: string;
  email: string;
  externalEmail: string | null;
  connected: boolean;
  lastSyncedAt: string | null;
  syncError: string | null;
  // Set when the iOS EventKit sync has auto-paused this connection because
  // its calendar is already covered by the device-wide EventKit feed.
  // null = not paused. Distinguishes "auto-paused by EventKit" from
  // "user explicitly disconnected" so the API can restore on EventKit
  // disconnect.
  pausedAt: string | null;
}

export interface CalendarEventResponse {
  id: string;
  memberId: string;
  title: string;
  description: string | null;
  date: string;
  startTime: string;
  endTime: string;
  recurrence: string;
  source: "homebase" | "google" | "outlook";
  allDay?: boolean;
  location?: string;
}

export const calendar = {
  // Mint a short-lived single-purpose token for the OAuth popup, then build
  // the redirect URL around it. The session JWT itself never goes into a URL
  // (URLs land in browser history and server access logs).
  async getAuthUrl(
    provider: string,
    familyId: string,
    returnTo?: string,
  ): Promise<string> {
    const { token } = await request<{ token: string }>(
      "/api/calendar/oauth-token",
      { method: "POST" },
    );
    const params = new URLSearchParams({ familyId, token });
    if (returnTo) params.set("returnTo", returnTo);
    // Same base-URL logic as request() — Capacitor needs an absolute URL
    // so SafariViewController can navigate to the OAuth provider.
    return `${apiBaseUrl}/api/calendar/auth/${provider}?${params.toString()}`;
  },

  async getConnections(
    familyId: string,
  ): Promise<CalendarConnectionResponse[]> {
    return request<CalendarConnectionResponse[]>(
      `/api/calendar/connections?${qs({ familyId })}`,
    );
  },

  async syncConnection(connectionId: string): Promise<{ syncedCount: number }> {
    return request<{ syncedCount: number }>(
      `/api/calendar/sync/${connectionId}`,
      {
        method: "POST",
        // This device's time zone, so each event is stored at the hour its
        // owner sees in their own calendar.
        body: JSON.stringify({
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        }),
      },
    );
  },

  async getEvents(
    familyId: string,
    startDate: string,
    endDate: string,
  ): Promise<CalendarEventResponse[]> {
    return request<CalendarEventResponse[]>(
      `/api/calendar/events?${qs({ familyId, startDate, endDate })}`,
    );
  },

  async createEvent(
    familyId: string,
    event: {
      memberId: string;
      title: string;
      description?: string | null;
      date: string;
      startTime: string;
      endTime: string;
      recurrence?: string;
    },
  ): Promise<{ id: string }> {
    return request<{ id: string }>("/api/calendar/events", {
      method: "POST",
      body: JSON.stringify({ ...event, familyId }),
    });
  },

  async updateEvent(
    familyId: string,
    id: string,
    updates: {
      title?: string;
      description?: string | null;
      date?: string;
      startTime?: string;
      endTime?: string;
      recurrence?: string;
      memberId?: string;
    },
  ): Promise<{ ok: true }> {
    return request<{ ok: true }>(`/api/calendar/events/${id}`, {
      method: "PUT",
      body: JSON.stringify({ ...updates, familyId }),
    });
  },

  async deleteEvent(familyId: string, id: string): Promise<{ ok: true }> {
    return request<{ ok: true }>(
      `/api/calendar/events/${id}?${qs({ familyId })}`,
      { method: "DELETE" },
    );
  },

  async deleteConnection(connectionId: string): Promise<void> {
    await request(`/api/calendar/connections/${connectionId}`, {
      method: "DELETE",
    });
  },

  async connectApple(
    familyId: string,
    appleId: string,
    appPassword: string,
  ): Promise<{ ok: true; externalEmail: string }> {
    return request<{ ok: true; externalEmail: string }>(
      "/api/calendar/apple/connect",
      {
        method: "POST",
        body: JSON.stringify({ familyId, appleId, appPassword }),
      },
    );
  },
  async syncEventKit(
    familyId: string,
    events: Array<{
      externalId: string;
      title: string;
      description?: string | null;
      date: string;
      startTime?: string | null;
      endTime?: string | null;
      allDay?: boolean;
      location?: string | null;
      sourceTitle?: string | null;
    }>,
  ): Promise<{ ok: true; count: number; connectionId: string }> {
    return request<{ ok: true; count: number; connectionId: string }>(
      "/api/calendar/eventkit/sync",
      {
        method: "POST",
        body: JSON.stringify({ familyId, events }),
      },
    );
  },
};

// ---- Devices API (push tokens) ----

export const devices = {
  async register(
    token: string,
    platform: "ios" | "android",
    appVersion?: string,
  ): Promise<{ ok: true }> {
    return request<{ ok: true }>("/api/devices/register", {
      method: "POST",
      body: JSON.stringify({ token, platform, appVersion }),
    });
  },
  async unregister(token: string): Promise<{ ok: true }> {
    return request<{ ok: true }>(`/api/devices/${encodeURIComponent(token)}`, {
      method: "DELETE",
    });
  },
};

// ---- Invite API ----

/** `sent` is false when the email did not go out; the link still works. */
export interface InviteSendResult {
  message: string;
  email: string;
  sent: boolean;
  inviteUrl: string;
}

export const invite = {
  async send(email: string, familyId: string): Promise<InviteSendResult> {
    return request<InviteSendResult>("/api/invite/send", {
      method: "POST",
      body: JSON.stringify({ email, familyId }),
    });
  },

  async verify(token: string): Promise<{
    email: string;
    familyName: string;
    memberName: string;
    hasExistingAccount?: boolean;
    currentFamily?: string | null;
    isOwnerOfCurrentFamily?: boolean;
    leaveBlocked?: string | null;
  }> {
    return request(`/api/invite/verify?${qs({ token })}`);
  },

  // The account being linked is always the authenticated caller's own —
  // signIn/signUp must have stored a token before this is called.
  async accept(token: string): Promise<{ familyId: string; memberId: string }> {
    return request<{ familyId: string; memberId: string }>(
      "/api/invite/accept",
      {
        method: "POST",
        body: JSON.stringify({ token }),
      },
    );
  },
};

// ---- Family API ----

export interface FamilyMemberResponse {
  id: string;
  name: string;
  role: string;
  email: string | null;
  colorIndex: number;
  isOwner: boolean;
  isAdmin: boolean;
  inviteStatus: string | null;
  inviteSentAt: string | null;
  hasAccount: boolean;
}

export const family = {
  async addMember(data: {
    familyId: string;
    name: string;
    role: string;
    email?: string;
    colorIndex: number;
  }): Promise<{ id: string }> {
    return request<{ id: string }>("/api/family/members", {
      method: "POST",
      body: JSON.stringify(data),
    });
  },

  async getMembers(familyId: string): Promise<FamilyMemberResponse[]> {
    return request<FamilyMemberResponse[]>(
      `/api/family/members?${qs({ familyId })}`,
    );
  },

  async updateMember(
    memberId: string,
    updates: { name?: string; colorIndex?: number; avatarUrl?: string | null },
  ): Promise<{ ok: true }> {
    return request<{ ok: true }>(`/api/family/members/${memberId}`, {
      method: "PATCH",
      body: JSON.stringify(updates),
    });
  },

  /** Set the address an adult is invited at. Only until they join. */
  async setMemberEmail(
    memberId: string,
    email: string,
  ): Promise<{ id: string; email: string }> {
    return request<{ id: string; email: string }>(
      `/api/family/members/${memberId}/email`,
      { method: "PUT", body: JSON.stringify({ email }) },
    );
  },

  async removeMember(memberId: string): Promise<{ ok: true }> {
    return request<{ ok: true }>(`/api/family/members/${memberId}`, {
      method: "DELETE",
    });
  },

  async toggleAdmin(memberId: string): Promise<{ isAdmin: boolean }> {
    return request<{ isAdmin: boolean }>(
      `/api/family/members/${memberId}/toggle-admin`,
      { method: "POST" },
    );
  },
};

// ---- Tasks API ----

export interface TaskCategoryResponse {
  id: string;
  name: string;
  icon: string | null;
}

export interface TaskResponse {
  id: string;
  title: string;
  description: string | null;
  categoryId: string | null;
  deadline: string | null;
  deadlineTime: string | null;
  recurrence: "none" | "daily" | "weekly" | "monthly";
  status: "todo" | "in-progress" | "done";
  assignedTo: string[];
  createdAt: string;
  /** Kept by the server as a task is marked done; never sent to it. */
  completedAt: string | null;
  completedBy: string | null;
}

/** What the family can set on a task. */
type TaskFields = Omit<
  TaskResponse,
  "id" | "createdAt" | "completedAt" | "completedBy"
>;

export const tasks = {
  list(familyId: string): Promise<TaskResponse[]> {
    return request<TaskResponse[]>(`/api/tasks?${qs({ familyId })}`);
  },
  create(familyId: string, task: TaskFields): Promise<TaskResponse> {
    return request<TaskResponse>(`/api/tasks`, {
      method: "POST",
      body: JSON.stringify({ ...task, familyId }),
    });
  },
  update(
    familyId: string,
    id: string,
    updates: Partial<TaskFields>,
  ): Promise<TaskResponse> {
    return request<TaskResponse>(`/api/tasks/${id}`, {
      method: "PUT",
      body: JSON.stringify({ ...updates, familyId }),
    });
  },
  remove(familyId: string, id: string): Promise<void> {
    return request(`/api/tasks/${id}?${qs({ familyId })}`, {
      method: "DELETE",
    });
  },

  listCategories(familyId: string): Promise<TaskCategoryResponse[]> {
    return request<TaskCategoryResponse[]>(
      `/api/tasks/categories?${qs({ familyId })}`,
    );
  },
  createCategory(
    familyId: string,
    name: string,
    icon?: string,
  ): Promise<TaskCategoryResponse> {
    return request<TaskCategoryResponse>(`/api/tasks/categories`, {
      method: "POST",
      body: JSON.stringify({ familyId, name, icon }),
    });
  },
};

// ---- Meals API ----

export interface RecipeResponse {
  id: string;
  title: string;
  description: string | null;
  prepTime: number | null;
  cookTime: number | null;
  servings: number | null;
  imageUrl: string | null;
  sourceUrl: string | null;
  tags: string[];
  ingredients: unknown[];
  steps: string[];
}

export interface MealPlanResponse {
  id: string;
  recipeId: string;
  date: string;
  mealType: "breakfast" | "lunch" | "dinner";
}

export interface ShoppingItemResponse {
  id: string;
  name: string;
  amount: string;
  unit: string;
  category: string;
  checked: boolean;
}

export const meals = {
  listRecipes(familyId: string): Promise<RecipeResponse[]> {
    return request<RecipeResponse[]>(`/api/meals/recipes?${qs({ familyId })}`);
  },
  createRecipe(
    familyId: string,
    r: Omit<RecipeResponse, "id">,
  ): Promise<RecipeResponse> {
    return request<RecipeResponse>(`/api/meals/recipes`, {
      method: "POST",
      body: JSON.stringify({ ...r, familyId }),
    });
  },
  updateRecipe(
    familyId: string,
    id: string,
    updates: Partial<RecipeResponse>,
  ): Promise<RecipeResponse> {
    return request<RecipeResponse>(`/api/meals/recipes/${id}`, {
      method: "PUT",
      body: JSON.stringify({ ...updates, familyId }),
    });
  },
  removeRecipe(familyId: string, id: string): Promise<void> {
    return request(`/api/meals/recipes/${id}?${qs({ familyId })}`, {
      method: "DELETE",
    });
  },

  listPlan(familyId: string): Promise<MealPlanResponse[]> {
    return request<MealPlanResponse[]>(`/api/meals/plan?${qs({ familyId })}`);
  },
  addPlanEntry(
    familyId: string,
    entry: Omit<MealPlanResponse, "id">,
  ): Promise<MealPlanResponse> {
    return request<MealPlanResponse>(`/api/meals/plan`, {
      method: "POST",
      body: JSON.stringify({ ...entry, familyId }),
    });
  },
  removePlanEntry(familyId: string, id: string): Promise<void> {
    return request(`/api/meals/plan/${id}?${qs({ familyId })}`, {
      method: "DELETE",
    });
  },

  listShopping(familyId: string): Promise<ShoppingItemResponse[]> {
    return request<ShoppingItemResponse[]>(
      `/api/meals/shopping?${qs({ familyId })}`,
    );
  },
  replaceShopping(
    familyId: string,
    items: Array<Omit<ShoppingItemResponse, "id">>,
  ): Promise<{ ok: true; items: ShoppingItemResponse[] }> {
    return request<{ ok: true; items: ShoppingItemResponse[] }>(
      `/api/meals/shopping`,
      {
        method: "PUT",
        body: JSON.stringify({ familyId, items }),
      },
    );
  },
  toggleShopping(
    familyId: string,
    id: string,
    checked: boolean,
  ): Promise<void> {
    return request(`/api/meals/shopping/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ familyId, checked }),
    });
  },
};

// ---- Finance API ----

export interface BankAccountResponse {
  id: string;
  name: string;
  institution: string;
  balance: number;
  isFeatured: boolean;
  savingsGoal?: number;
  monthlyBalances: { month: string; balance: number }[];
  accountType?: string;
  accountSubtype?: string;
  mask?: string;
  plaidLinked?: boolean;
  interestRate?: number;
  minimumPayment?: number;
}

export interface TransactionResponse {
  id: string;
  accountId: string;
  description: string;
  amount: number;
  date: string;
  category: string;
  categoryDetailed?: string;
  merchantName?: string;
  pending?: boolean;
}

export interface FoodRatingResponse {
  id: string;
  dish: string;
  rating: number;
  version: "veg" | "meat";
  memberId: string | null;
  notes: string;
  date: string;
}

type DietaryMap = Record<string, import("@/types/foodlab").DietaryRestrictions>;

/** Each person's food restrictions and the family's recipe ratings. */
export const food = {
  get(
    familyId: string,
  ): Promise<{ dietary: DietaryMap; ratings: FoodRatingResponse[] }> {
    return request(`/api/food?${qs({ familyId })}`);
  },
  saveDietary(
    familyId: string,
    dietary: DietaryMap,
  ): Promise<{ dietary: DietaryMap }> {
    return request(`/api/food/dietary`, {
      method: "PUT",
      body: JSON.stringify({ familyId, dietary }),
    });
  },
  addRatings(
    familyId: string,
    ratings: import("@/types/foodlab").FoodLabRating[],
  ): Promise<{ ratings: FoodRatingResponse[] }> {
    return request(`/api/food/ratings`, {
      method: "POST",
      body: JSON.stringify({ familyId, ratings }),
    });
  },
};

export const finance = {
  listAccounts(familyId: string): Promise<BankAccountResponse[]> {
    return request<BankAccountResponse[]>(
      `/api/finance/accounts?${qs({ familyId })}`,
    );
  },
  createAccount(
    familyId: string,
    a: Omit<BankAccountResponse, "id">,
  ): Promise<BankAccountResponse> {
    return request<BankAccountResponse>(`/api/finance/accounts`, {
      method: "POST",
      body: JSON.stringify({ ...a, familyId }),
    });
  },
  updateAccount(
    familyId: string,
    id: string,
    updates: Partial<BankAccountResponse>,
  ): Promise<BankAccountResponse> {
    return request<BankAccountResponse>(`/api/finance/accounts/${id}`, {
      method: "PUT",
      body: JSON.stringify({ ...updates, familyId }),
    });
  },
  removeAccount(familyId: string, id: string): Promise<void> {
    return request(`/api/finance/accounts/${id}?${qs({ familyId })}`, {
      method: "DELETE",
    });
  },

  listTransactions(familyId: string): Promise<TransactionResponse[]> {
    return request<TransactionResponse[]>(
      `/api/finance/transactions?${qs({ familyId })}`,
    );
  },
  createTransaction(
    familyId: string,
    t: Omit<TransactionResponse, "id">,
  ): Promise<TransactionResponse> {
    return request<TransactionResponse>(`/api/finance/transactions`, {
      method: "POST",
      body: JSON.stringify({ ...t, familyId }),
    });
  },
  updateTransaction(
    familyId: string,
    id: string,
    updates: Partial<TransactionResponse>,
  ): Promise<TransactionResponse> {
    return request<TransactionResponse>(`/api/finance/transactions/${id}`, {
      method: "PUT",
      body: JSON.stringify({ ...updates, familyId }),
    });
  },
  removeTransaction(familyId: string, id: string): Promise<void> {
    return request(`/api/finance/transactions/${id}?${qs({ familyId })}`, {
      method: "DELETE",
    });
  },
};

// ---- Plaid (bank linking) API ----

export interface PlaidItemResponse {
  id: string;
  institutionId: string | null;
  institutionName: string | null;
  lastSyncedAt: string | null;
  syncError: string | null;
  createdAt: string;
}

/** What a Plaid connection is for; each asks the bank for different data. */
/** `added` is 0 when every account was already connected. */
export interface PlaidExchangeResult {
  itemId: string;
  added?: number;
  alreadyConnected?: number;
}

export type PlaidLinkKind = "bank" | "investments" | "loans";

export const plaid = {
  async createLinkToken(
    familyId: string,
    kind: PlaidLinkKind = "bank",
  ): Promise<{ linkToken: string; expiration?: string }> {
    return request<{ linkToken: string; expiration?: string }>(
      `/api/plaid/link-token`,
      {
        method: "POST",
        body: JSON.stringify({ familyId, kind }),
      },
    );
  },
  async exchange(
    familyId: string,
    publicToken: string,
    institution?: { institution_id?: string; name?: string },
  ): Promise<PlaidExchangeResult> {
    return request<PlaidExchangeResult>(`/api/plaid/exchange`, {
      method: "POST",
      body: JSON.stringify({ familyId, publicToken, institution }),
    });
  },
  async sync(
    familyId: string,
    itemId: string,
  ): Promise<{ added: number; modified: number; removed: number }> {
    return request<{ added: number; modified: number; removed: number }>(
      `/api/plaid/sync/${itemId}`,
      {
        method: "POST",
        body: JSON.stringify({ familyId }),
      },
    );
  },
  async listItems(familyId: string): Promise<PlaidItemResponse[]> {
    return request<PlaidItemResponse[]>(`/api/plaid/items?${qs({ familyId })}`);
  },
  async removeItem(familyId: string, itemId: string): Promise<void> {
    return request(`/api/plaid/items/${itemId}?${qs({ familyId })}`, {
      method: "DELETE",
    });
  },
};

// ---- Planning API (saved money-dashboard records) ----

export interface PlanItemResponse {
  id: string;
  kind: string;
  data: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export const planning = {
  async list(familyId: string): Promise<PlanItemResponse[]> {
    return request<PlanItemResponse[]>(
      `/api/planning/items?${qs({ familyId })}`,
    );
  },
  async create(
    familyId: string,
    kind: string,
    data: object,
  ): Promise<PlanItemResponse> {
    return request<PlanItemResponse>(`/api/planning/items`, {
      method: "POST",
      body: JSON.stringify({ familyId, kind, data }),
    });
  },
  async update(
    familyId: string,
    id: string,
    data: object,
  ): Promise<PlanItemResponse> {
    return request<PlanItemResponse>(`/api/planning/items/${id}`, {
      method: "PUT",
      body: JSON.stringify({ familyId, data }),
    });
  },
  async remove(familyId: string, id: string): Promise<void> {
    return request(`/api/planning/items/${id}?${qs({ familyId })}`, {
      method: "DELETE",
    });
  },
};

// ---- Work schedule API (usual week, one-off exceptions, confirmations) ----

export const work = {
  get(familyId: string): Promise<WorkSchedule> {
    return request<WorkSchedule>(`/api/work?${qs({ familyId })}`);
  },
  saveHours(
    familyId: string,
    memberId: string,
    days: Omit<WorkHours, "memberId">[],
  ): Promise<void> {
    return request(`/api/work/hours/${memberId}`, {
      method: "PUT",
      body: JSON.stringify({ familyId, days }),
    });
  },
  addException(
    familyId: string,
    exception: Omit<WorkException, "id">,
  ): Promise<WorkException> {
    return request<WorkException>(`/api/work/exceptions`, {
      method: "POST",
      body: JSON.stringify({ ...exception, familyId }),
    });
  },
  removeException(familyId: string, id: string): Promise<void> {
    return request(`/api/work/exceptions/${id}?${qs({ familyId })}`, {
      method: "DELETE",
    });
  },
  confirm(familyId: string, memberId: string, through: string): Promise<void> {
    return request(`/api/work/confirm`, {
      method: "POST",
      body: JSON.stringify({ familyId, memberId, through }),
    });
  },
};

export const areas = {
  list(familyId: string): Promise<{ areas: Area[] }> {
    return request<{ areas: Area[] }>(`/api/areas?${qs({ familyId })}`);
  },
  add(familyId: string, area: AreaDraft): Promise<Area> {
    return request<Area>(`/api/areas`, {
      method: "POST",
      body: JSON.stringify({ ...area, familyId }),
    });
  },
  update(familyId: string, id: string, area: AreaDraft): Promise<Area> {
    return request<Area>(`/api/areas/${id}`, {
      method: "PUT",
      body: JSON.stringify({ ...area, familyId }),
    });
  },
  remove(familyId: string, id: string): Promise<void> {
    return request(`/api/areas/${id}?${qs({ familyId })}`, {
      method: "DELETE",
    });
  },
  /** Days the area's usual help is away. */
  addAway(
    familyId: string,
    areaId: string,
    startsOn: string,
    endsOn: string,
  ): Promise<HelpAway> {
    return request<HelpAway>(`/api/areas/${areaId}/away`, {
      method: "POST",
      body: JSON.stringify({ familyId, startsOn, endsOn }),
    });
  },
  removeAway(familyId: string, areaId: string, awayId: string): Promise<void> {
    return request(`/api/areas/${areaId}/away/${awayId}?${qs({ familyId })}`, {
      method: "DELETE",
    });
  },
};

export const captures = {
  list(familyId: string): Promise<{ captures: Capture[] }> {
    return request<{ captures: Capture[] }>(
      `/api/captures?${qs({ familyId })}`,
    );
  },
  add(familyId: string, text: string): Promise<Capture> {
    return request<Capture>(`/api/captures`, {
      method: "POST",
      body: JSON.stringify({ familyId, text }),
    });
  },
  /** Approve (saying what it became) or dismiss an open capture. */
  close(
    familyId: string,
    id: string,
    outcome: "approved" | "dismissed",
    became?: CaptureKind,
  ): Promise<void> {
    return request(`/api/captures/${id}/close`, {
      method: "POST",
      body: JSON.stringify({ familyId, outcome, became }),
    });
  },
};

export const weeklySync = {
  list(familyId: string): Promise<{ syncs: WeeklySync[] }> {
    return request<{ syncs: WeeklySync[] }>(
      `/api/weekly-sync?${qs({ familyId })}`,
    );
  },
  /** Mark a week's sync done, or change its notes. */
  save(
    familyId: string,
    weekStart: string,
    notes: string,
  ): Promise<WeeklySync> {
    return request<WeeklySync>(`/api/weekly-sync/${weekStart}`, {
      method: "PUT",
      body: JSON.stringify({ familyId, notes }),
    });
  },
};

export const contributions = {
  /** The family's trial, and what was logged from a day on. */
  list(familyId: string, from: string): Promise<WhoDidWhat> {
    return request<WhoDidWhat>(`/api/contributions?${qs({ familyId, from })}`);
  },
  /** Log something the signed-in adult did that day. */
  add(
    familyId: string,
    day: string,
    label: string,
    areaId: string | null,
  ): Promise<Contribution> {
    return request<Contribution>(`/api/contributions`, {
      method: "POST",
      body: JSON.stringify({ familyId, day, label, areaId }),
    });
  },
  remove(familyId: string, id: string): Promise<void> {
    return request(`/api/contributions/${id}?${qs({ familyId })}`, {
      method: "DELETE",
    });
  },
  /** Start a trial, keep logging after it, or stop. */
  trial(
    familyId: string,
    action: TrialAction,
    day: string,
  ): Promise<ContributionTrial> {
    return request<ContributionTrial>(`/api/contributions/trial`, {
      method: "POST",
      body: JSON.stringify({ familyId, action, day }),
    });
  },
};

export const goals = {
  /** A year's goals, and the reviews of that year and the one before. */
  list(familyId: string, year: number): Promise<GoalsForYear> {
    return request<GoalsForYear>(
      `/api/goals?${qs({ familyId, year: String(year) })}`,
    );
  },
  add(familyId: string, goal: GoalDraft): Promise<Goal> {
    return request<Goal>(`/api/goals`, {
      method: "POST",
      body: JSON.stringify({ ...goal, familyId }),
    });
  },
  update(familyId: string, id: string, goal: GoalDraft): Promise<Goal> {
    return request<Goal>(`/api/goals/${id}`, {
      method: "PUT",
      body: JSON.stringify({ ...goal, familyId }),
    });
  },
  remove(familyId: string, id: string): Promise<void> {
    return request(`/api/goals/${id}?${qs({ familyId })}`, {
      method: "DELETE",
    });
  },
  /** Mark a quarter's review done, or change its notes. */
  saveReview(
    familyId: string,
    quarter: Quarter,
    notes: string,
  ): Promise<QuarterlyReview> {
    return request<QuarterlyReview>(
      `/api/goals/reviews/${quarter.year}/${quarter.quarter}`,
      { method: "PUT", body: JSON.stringify({ familyId, notes }) },
    );
  },
};

export const moneyDates = {
  list(familyId: string): Promise<{ dates: MoneyDate[] }> {
    return request<{ dates: MoneyDate[] }>(
      `/api/money-dates?${qs({ familyId })}`,
    );
  },
  /** One year's money dates, and the one for the December before. */
  listYear(familyId: string, year: number): Promise<{ dates: MoneyDate[] }> {
    return request<{ dates: MoneyDate[] }>(
      `/api/money-dates?${qs({ familyId, year: String(year) })}`,
    );
  },
  /** Mark a month's money date done, or change its notes. */
  save(
    familyId: string,
    month: string,
    notes: string,
    numbers: MoneyNumbers,
  ): Promise<MoneyDate> {
    return request<MoneyDate>(`/api/money-dates/${month}`, {
      method: "PUT",
      body: JSON.stringify({ familyId, notes, numbers }),
    });
  },
};

export const moneyYears = {
  list(familyId: string): Promise<{ years: MoneyYear[] }> {
    return request<{ years: MoneyYear[] }>(
      `/api/money-years?${qs({ familyId })}`,
    );
  },
  /** Mark a year's money session done, or change its notes. */
  save(familyId: string, year: number, notes: string): Promise<MoneyYear> {
    return request<MoneyYear>(`/api/money-years/${year}`, {
      method: "PUT",
      body: JSON.stringify({ familyId, notes }),
    });
  },
};

export const annualPlans = {
  list(familyId: string): Promise<{ plans: AnnualPlan[] }> {
    return request<{ plans: AnnualPlan[] }>(
      `/api/annual-plans?${qs({ familyId })}`,
    );
  },
  /** Mark a year planned, or change its notes. */
  save(familyId: string, year: number, notes: string): Promise<AnnualPlan> {
    return request<AnnualPlan>(`/api/annual-plans/${year}`, {
      method: "PUT",
      body: JSON.stringify({ familyId, notes }),
    });
  },
};

export const exportData = {
  /** Everything the family keeps on the server. Reading only. */
  get(familyId: string): Promise<ServerCopy> {
    return request<ServerCopy>(`/api/export?${qs({ familyId })}`, {
      // A whole family's records can take longer than an ordinary request.
      signal: AbortSignal.timeout(60_000),
    });
  },
};

export const reminders = {
  /** The signed-in adult's own reminders. */
  mine(familyId: string): Promise<MyReminders> {
    return request<MyReminders>(`/api/reminders?${qs({ familyId })}`);
  },
  save(
    familyId: string,
    timeZone: string,
    settings: ReminderSettings,
  ): Promise<MyReminders> {
    return request<MyReminders>("/api/reminders", {
      method: "PUT",
      body: JSON.stringify({ familyId, timeZone, settings }),
    });
  },
  /** Send one test email to the signed-in adult. */
  test(familyId: string): Promise<{ sent: boolean; to: string }> {
    return request<{ sent: boolean; to: string }>("/api/reminders/test", {
      method: "POST",
      body: JSON.stringify({ familyId }),
    });
  },
};
